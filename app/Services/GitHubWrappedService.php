<?php

namespace App\Services;

use DateTimeImmutable;
use Illuminate\Http\Client\Pool;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

class GitHubWrappedService
{
    /**
     * Authentic GitHub Linguist colors for popular languages.
     *
     * @var array<string, string>
     */
    private const LANGUAGE_COLORS = [
        'TypeScript' => '#3178c6',
        'JavaScript' => '#f1e05a',
        'PHP' => '#4F5D95',
        'Blade' => '#f7523f',
        'Python' => '#3572A5',
        'Rust' => '#dea584',
        'Go' => '#00ADD8',
        'Vue' => '#41b883',
        'Svelte' => '#ff3e00',
        'CSS' => '#663399',
        'HTML' => '#e34c26',
        'Java' => '#b07219',
        'Kotlin' => '#A97BFF',
        'Swift' => '#F05138',
        'C' => '#555555',
        'C++' => '#f34b7d',
        'C#' => '#178600',
        'Ruby' => '#701516',
        'Shell' => '#89e051',
        'Dart' => '#00B4AB',
        'Zig' => '#ec915c',
        'Elixir' => '#6e4a7e',
        'Lua' => '#000080',
        'Astro' => '#ff5a03',
    ];

    public function __construct(
        private readonly GitHubHeatmapService $heatmapService,
    ) {}

    public function normalizeUsername(string $raw): ?string
    {
        return $this->heatmapService->normalizeUsername($raw);
    }

    /**
     * Build a complete zero-auth GitHub Wrapped payload for a public developer profile.
     *
     * @return array<string, mixed>|null
     */
    public function fetchWrapped(string $username, ?int $year = null): ?array
    {
        $safeUser = $this->normalizeUsername($username);
        if ($safeUser === null) {
            return null;
        }

        $currentYear = (int) gmdate('Y');
        $targetYear = ($year !== null && $year >= 2008 && $year <= $currentYear) ? $year : $currentYear;
        $cacheKey = 'gitvillage_gh_wrapped_v2_'.strtolower($safeUser).'_'.$targetYear;

        return Cache::remember($cacheKey, now()->addMinutes(30), function () use ($safeUser, $targetYear): ?array {
            $heatmap = $this->heatmapService->fetchHeatmap($safeUser, $targetYear);
            if ($heatmap === null) {
                return null;
            }

            $enrichment = $this->fetchPublicGitHubEnrichment($safeUser, $targetYear);
            $calendarInsights = $this->computeCalendarInsights($heatmap['weeks'] ?? [], $targetYear);

            $login = $enrichment['login'] ?: ($heatmap['username'] ?? $safeUser);
            $displayName = $enrichment['name'] ?: ($heatmap['displayName'] ?? $login);
            $avatarUrl = $enrichment['avatarUrl'] ?: ($heatmap['avatarUrl'] ?? "https://github.com/{$login}.png?size=160");

            $heatmap['username'] = $login;
            $heatmap['displayName'] = $displayName;
            $heatmap['avatarUrl'] = $avatarUrl;

            $totalContributions = (int) ($heatmap['totalContributions'] ?? 0);
            $longestStreak = (int) ($heatmap['longestStreak'] ?? 0);
            $maxDaily = (int) ($heatmap['maxDailyCount'] ?? 0);
            $totalStars = (int) $enrichment['totalStars'];
            $topLanguages = $enrichment['topLanguages'];
            $weekendShare = (int) $calendarInsights['weekendSharePct'];
            $consistencyPct = (int) $calendarInsights['consistencyPct'];

            $persona = $this->computeBuilderPersona(
                totalContributions: $totalContributions,
                longestStreak: $longestStreak,
                maxDaily: $maxDaily,
                totalStars: $totalStars,
                languageCount: count($topLanguages),
                weekendShare: $weekendShare,
                consistencyPct: $consistencyPct,
            );

            $chronotype = $this->resolveChronotype(
                nightSharePct: $enrichment['nightEventSharePct'],
                weekendSharePct: $weekendShare,
                consistencyPct: $consistencyPct,
            );

            return [
                'username' => $login,
                'displayName' => $displayName,
                'avatarUrl' => $avatarUrl,
                'bio' => $enrichment['bio'],
                'followers' => $enrichment['followers'],
                'publicRepos' => $enrichment['publicRepos'],
                'yearsOnGitHub' => $enrichment['yearsOnGitHub'],
                'joinedYear' => $enrichment['joinedYear'],
                'year' => $targetYear,
                'totalStars' => $totalStars,
                'topLanguages' => $topLanguages,
                'topRepos' => $enrichment['topRepos'],
                'busiestMonth' => $calendarInsights['busiestMonth'],
                'busiestWeekday' => $calendarInsights['busiestWeekday'],
                'weekendSharePct' => $weekendShare,
                'consistencyPct' => $consistencyPct,
                'elapsedDays' => $calendarInsights['elapsedDays'],
                'quarters' => $calendarInsights['quarters'],
                'chronotype' => $chronotype,
                'persona' => $persona,
                'heatmap' => $heatmap,
            ];
        });
    }

    /**
     * Fetch profile, public repos, and recent public events concurrently with graceful fallback on rate-limit.
     *
     * @return array{
     *   login: string,
     *   name: string,
     *   avatarUrl: string,
     *   bio: string,
     *   followers: int,
     *   publicRepos: int,
     *   joinedYear: int|null,
     *   yearsOnGitHub: int|null,
     *   totalStars: int,
     *   topLanguages: array<int, array{name: string, count: int, sharePct: int, color: string}>,
     *   topRepos: array<int, array{name: string, fullName: string, description: string, language: string|null, languageColor: string, stars: int}>,
     *   nightEventSharePct: int|null
     * }
     */
    private function fetchPublicGitHubEnrichment(string $username, int $targetYear): array
    {
        $fallback = [
            'login' => $username,
            'name' => $username,
            'avatarUrl' => "https://github.com/{$username}.png?size=160",
            'bio' => '',
            'followers' => 0,
            'publicRepos' => 0,
            'joinedYear' => null,
            'yearsOnGitHub' => null,
            'totalStars' => 0,
            'topLanguages' => [],
            'topRepos' => [],
            'nightEventSharePct' => null,
        ];

        try {
            $headers = [
                'Accept' => 'application/vnd.github+json',
                'User-Agent' => 'GitVillage-Wrapped/1.0',
            ];
            $ghToken = env('GITHUB_TOKEN');
            if (is_string($ghToken) && trim($ghToken) !== '') {
                $headers['Authorization'] = 'Bearer '.trim($ghToken);
            }

            $responses = Http::pool(fn (Pool $pool) => [
                $pool->as('user')->timeout(3.2)->withHeaders($headers)->get("https://api.github.com/users/{$username}"),
                $pool->as('repos')->timeout(3.5)->withHeaders($headers)->get("https://api.github.com/users/{$username}/repos", [
                    'per_page' => 100,
                    'sort' => 'pushed',
                    'type' => 'owner',
                ]),
                $pool->as('events')->timeout(2.8)->withHeaders($headers)->get("https://api.github.com/users/{$username}/events/public", [
                    'per_page' => 60,
                ]),
            ]);

            $userRes = $responses['user'] ?? null;
            if ($userRes && method_exists($userRes, 'successful') && $userRes->successful()) {
                $u = $userRes->json();
                $fallback['login'] = (string) data_get($u, 'login', $username);
                $fallback['name'] = trim((string) data_get($u, 'name', '')) ?: $fallback['login'];
                $rawAvatar = (string) data_get($u, 'avatar_url', '');
                if ($rawAvatar !== '') {
                    $sep = str_contains($rawAvatar, '?') ? '&' : '?';
                    $fallback['avatarUrl'] = "{$rawAvatar}{$sep}s=160";
                }
                $fallback['bio'] = trim((string) data_get($u, 'bio', ''));
                $fallback['followers'] = max(0, (int) data_get($u, 'followers', 0));
                $fallback['publicRepos'] = max(0, (int) data_get($u, 'public_repos', 0));

                $createdAt = (string) data_get($u, 'created_at', '');
                if ($createdAt !== '' && preg_match('/^(\d{4})-/', $createdAt, $ym)) {
                    $joined = (int) $ym[1];
                    $fallback['joinedYear'] = $joined;
                    $fallback['yearsOnGitHub'] = max(1, ((int) gmdate('Y')) - $joined + 1);
                }
            }

            $reposRes = $responses['repos'] ?? null;
            if ($reposRes && method_exists($reposRes, 'successful') && $reposRes->successful()) {
                $repos = $reposRes->json();
                if (is_array($repos)) {
                    $totalStars = 0;
                    $langBuckets = [];
                    $scoredRepos = [];
                    $yearPrefix = (string) $targetYear;

                    foreach ($repos as $r) {
                        if (! is_array($r)) {
                            continue;
                        }
                        $stars = max(0, (int) ($r['stargazers_count'] ?? 0));
                        $totalStars += $stars;
                        $isFork = (bool) ($r['fork'] ?? false);
                        $pushedAt = (string) ($r['pushed_at'] ?? '');
                        $createdAt = (string) ($r['created_at'] ?? '');
                        $touchedInTargetYear = str_starts_with($pushedAt, $yearPrefix) || str_starts_with($createdAt, $yearPrefix);

                        $lang = isset($r['language']) && is_string($r['language']) && $r['language'] !== ''
                            ? $r['language']
                            : null;

                        if ($lang !== null && ! $isFork) {
                            $weight = $touchedInTargetYear ? 3 : 1;
                            $langBuckets[$lang] = ($langBuckets[$lang] ?? 0) + $weight;
                        }

                        if (! $isFork) {
                            $rName = (string) ($r['name'] ?? 'repo');
                            $isProfileReadmeRepo = strtolower($rName) === strtolower($fallback['login']);
                            $score = ($touchedInTargetYear ? 120 : 0)
                                + ($stars * 6)
                                + max(0, (int) ($r['forks_count'] ?? 0) * 3)
                                - ($isProfileReadmeRepo ? 160 : 0);
                            $scoredRepos[] = [
                                'name' => $rName,
                                'fullName' => (string) ($r['full_name'] ?? "{$fallback['login']}/repo"),
                                'description' => trim((string) ($r['description'] ?? '')),
                                'language' => $lang,
                                'languageColor' => $this->colorForLanguage($lang),
                                'stars' => $stars,
                                '_score' => $score,
                            ];
                        }
                    }

                    $fallback['totalStars'] = $totalStars;

                    arsort($langBuckets);
                    $topLangSlice = array_slice($langBuckets, 0, 5, true);
                    $langTotalWeight = max(1, array_sum($topLangSlice));
                    $topLanguages = [];
                    foreach ($topLangSlice as $lName => $w) {
                        $topLanguages[] = [
                            'name' => (string) $lName,
                            'count' => (int) $w,
                            'sharePct' => max(4, (int) round(($w / $langTotalWeight) * 100)),
                            'color' => $this->colorForLanguage((string) $lName),
                        ];
                    }
                    $fallback['topLanguages'] = $topLanguages;

                    usort($scoredRepos, static fn (array $a, array $b): int => $b['_score'] <=> $a['_score']);
                    $topRepos = [];
                    foreach (array_slice($scoredRepos, 0, 3) as $sr) {
                        unset($sr['_score']);
                        $topRepos[] = $sr;
                    }
                    $fallback['topRepos'] = $topRepos;
                }
            }

            $eventsRes = $responses['events'] ?? null;
            if ($eventsRes && method_exists($eventsRes, 'successful') && $eventsRes->successful()) {
                $events = $eventsRes->json();
                if (is_array($events) && count($events) >= 5) {
                    $nightCount = 0;
                    $sampled = 0;
                    foreach ($events as $ev) {
                        $ts = (string) data_get($ev, 'created_at', '');
                        if ($ts !== '' && preg_match('/T(\d{2}):/', $ts, $hm)) {
                            $hour = (int) $hm[1];
                            $sampled++;
                            if ($hour >= 21 || $hour <= 4) {
                                $nightCount++;
                            }
                        }
                    }
                    if ($sampled >= 5) {
                        $fallback['nightEventSharePct'] = (int) round(($nightCount / $sampled) * 100);
                    }
                }
            }
        } catch (\Throwable) {
            // Keep graceful fallback derived from contribution HTML
        }

        return $fallback;
    }

    /**
     * Compute monthly, weekday, weekend, seasonal, and consistency metrics from the contribution calendar.
     *
     * @param  array<int, array<string, mixed>>  $weeks
     * @return array<string, mixed>
     */
    private function computeCalendarInsights(array $weeks, int $targetYear): array
    {
        $monthNames = [
            1 => ['January', 'Jan'],
            2 => ['February', 'Feb'],
            3 => ['March', 'Mar'],
            4 => ['April', 'Apr'],
            5 => ['May', 'May'],
            6 => ['June', 'Jun'],
            7 => ['July', 'Jul'],
            8 => ['August', 'Aug'],
            9 => ['September', 'Sep'],
            10 => ['October', 'Oct'],
            11 => ['November', 'Nov'],
            12 => ['December', 'Dec'],
        ];
        $weekdayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

        $monthTotals = array_fill(1, 12, 0);
        $weekdayTotals = array_fill(0, 7, 0);
        $quarters = [
            'Q1 · Jan–Mar' => 0,
            'Q2 · Apr–Jun' => 0,
            'Q3 · Jul–Sep' => 0,
            'Q4 · Oct–Dec' => 0,
        ];

        $totalSum = 0;
        $weekendSum = 0;
        $elapsedDays = 0;
        $activeElapsed = 0;
        $todayStr = gmdate('Y-m-d');

        foreach ($weeks as $week) {
            foreach (($week['days'] ?? []) as $day) {
                $dateStr = (string) ($day['date'] ?? '');
                $count = max(0, (int) ($day['count'] ?? 0));
                $wd = max(0, min(6, (int) ($day['weekday'] ?? 0)));

                if ($dateStr !== '' && $dateStr <= $todayStr) {
                    $elapsedDays++;
                    if ($count > 0) {
                        $activeElapsed++;
                    }
                }

                $totalSum += $count;
                $weekdayTotals[$wd] += $count;
                if ($wd === 0 || $wd === 6) {
                    $weekendSum += $count;
                }

                $dt = DateTimeImmutable::createFromFormat('!Y-m-d', $dateStr);
                if ($dt) {
                    $m = (int) $dt->format('n');
                    $monthTotals[$m] = ($monthTotals[$m] ?? 0) + $count;
                    if ($m <= 3) {
                        $quarters['Q1 · Jan–Mar'] += $count;
                    } elseif ($m <= 6) {
                        $quarters['Q2 · Apr–Jun'] += $count;
                    } elseif ($m <= 9) {
                        $quarters['Q3 · Jul–Sep'] += $count;
                    } else {
                        $quarters['Q4 · Oct–Dec'] += $count;
                    }
                }
            }
        }

        $bestMonthNum = 1;
        $bestMonthCount = -1;
        foreach ($monthTotals as $mNum => $mVal) {
            if ($mVal > $bestMonthCount) {
                $bestMonthCount = $mVal;
                $bestMonthNum = $mNum;
            }
        }

        $bestWeekdayIdx = 1;
        $bestWeekdayCount = -1;
        foreach ($weekdayTotals as $wdIdx => $wdVal) {
            if ($wdVal > $bestWeekdayCount) {
                $bestWeekdayCount = $wdVal;
                $bestWeekdayIdx = $wdIdx;
            }
        }

        $denomDays = max(1, $elapsedDays > 0 ? $elapsedDays : 365);
        $consistencyPct = min(100, (int) round(($activeElapsed / $denomDays) * 100));
        $weekendSharePct = $totalSum > 0 ? (int) round(($weekendSum / $totalSum) * 100) : 0;

        $quarterList = [];
        foreach ($quarters as $qLabel => $qCount) {
            $quarterList[] = [
                'label' => $qLabel,
                'count' => $qCount,
            ];
        }

        return [
            'busiestMonth' => [
                'name' => $monthNames[$bestMonthNum][0],
                'shortName' => $monthNames[$bestMonthNum][1],
                'count' => max(0, $bestMonthCount),
            ],
            'busiestWeekday' => [
                'name' => $weekdayNames[$bestWeekdayIdx],
                'count' => max(0, $bestWeekdayCount),
            ],
            'weekendSharePct' => $weekendSharePct,
            'consistencyPct' => $consistencyPct,
            'elapsedDays' => $denomDays,
            'quarters' => $quarterList,
        ];
    }

    /**
     * Assign an iconic, brag-worthy 2026 Builder Persona from real engineering metrics.
     *
     * @return array{id: string, emoji: string, title: string, badge: string, tagline: string, accentHex: string, theme: string}
     */
    private function computeBuilderPersona(
        int $totalContributions,
        int $longestStreak,
        int $maxDaily,
        int $totalStars,
        int $languageCount,
        int $weekendShare,
        int $consistencyPct,
    ): array {
        if ($totalContributions >= 1600 || ($totalContributions >= 800 && $totalStars >= 60)) {
            return [
                'id' => 'sovereign-architect',
                'emoji' => '👑',
                'title' => 'The Sovereign Architect',
                'badge' => 'Legendary Tier · Top 1% Velocity',
                'tagline' => 'Your commits didn’t just ship features in 2026 — they raised an entire skyline.',
                'accentHex' => '#fbbf24',
                'theme' => 'forge',
            ];
        }

        if ($longestStreak >= 18 || $consistencyPct >= 52) {
            return [
                'id' => 'relentless-forgemaster',
                'emoji' => '🔥',
                'title' => 'The Relentless Forge-Master',
                'badge' => 'Unbreakable Momentum',
                'tagline' => 'Rain or shine, your contribution anvil stayed white-hot across the calendar.',
                'accentHex' => '#34d399',
                'theme' => 'emerald',
            ];
        }

        if ($languageCount >= 5 && $totalContributions >= 220) {
            return [
                'id' => 'polyglot-voyager',
                'emoji' => '🧬',
                'title' => 'The Polyglot Voyager',
                'badge' => 'Multi-Stack Navigator',
                'tagline' => 'Fluent across ecosystems — bridging languages and islands most devs never cross.',
                'accentHex' => '#38bdf8',
                'theme' => 'cyber',
            ];
        }

        if ($maxDaily >= 24 || $totalContributions >= 500) {
            return [
                'id' => 'supernova-shipper',
                'emoji' => '⚡',
                'title' => 'The Supernova Shipper',
                'badge' => 'High-Voltage Burst Builder',
                'tagline' => 'When flow state hits, you ship a month of architecture in a single 24-hour surge.',
                'accentHex' => '#a78bfa',
                'theme' => 'cyber',
            ];
        }

        if ($weekendShare >= 30 && $totalContributions >= 100) {
            return [
                'id' => 'weekend-alchemist',
                'emoji' => '🌸',
                'title' => 'The Weekend Alchemist',
                'badge' => 'After-Hours Creator',
                'tagline' => 'While the timeline slept, you were quietly turning side-quests into reality.',
                'accentHex' => '#f472b6',
                'theme' => 'sakura',
            ];
        }

        return [
            'id' => 'skyward-pioneer',
            'emoji' => '🌱',
            'title' => 'The Skyward Pioneer',
            'badge' => 'Rising Island Builder',
            'tagline' => 'Every great skyline starts with bold commits and fresh foundations in the clouds.',
            'accentHex' => '#4ade80',
            'theme' => 'emerald',
        ];
    }

    /**
     * @return array{emoji: string, label: string}
     */
    private function resolveChronotype(?int $nightSharePct, int $weekendSharePct, int $consistencyPct): array
    {
        if ($nightSharePct !== null && $nightSharePct >= 38) {
            return ['emoji' => '🌙', 'label' => 'Late-Night Owl'];
        }
        if ($weekendSharePct >= 32) {
            return ['emoji' => '⚡', 'label' => 'Weekend Warrior'];
        }
        if ($consistencyPct >= 55) {
            return ['emoji' => '⏱️', 'label' => 'Daily Metronome'];
        }

        return ['emoji' => '☀️', 'label' => 'Deep-Work Sprinter'];
    }

    private function colorForLanguage(?string $lang): string
    {
        if ($lang === null || $lang === '') {
            return '#94a3b8';
        }

        return self::LANGUAGE_COLORS[$lang] ?? '#38bdf8';
    }
}
