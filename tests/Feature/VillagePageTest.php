<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;
use Inertia\Testing\AssertableInertia as Assert;
use Symfony\Component\Process\Process;
use Tests\TestCase;

class VillagePageTest extends TestCase
{
    public function test_home_page_renders_inertia_village_index(): void
    {
        $response = $this->get('/');

        $response->assertOk()->assertInertia(
            fn (Assert $page) => $page
                ->component('Village/Index')
                ->where('initialRepo', null)
                ->has('showcaseRepos', 6),
        );
    }

    public function test_github_deep_link_route_passes_initial_repo_prop(): void
    {
        $response = $this->get('/gh/laravel/laravel?branch=11.x');

        $response->assertOk()->assertInertia(
            fn (Assert $page) => $page
                ->component('Village/Index')
                ->where('initialRepo', 'laravel/laravel')
                ->where('initialBranch', '11.x'),
        );
    }

    public function test_local_git_endpoints_are_forbidden_outside_local_environment(): void
    {
        $this->app['env'] = 'production';

        $this->getJson('/api/local-repos')->assertForbidden();
        $this->getJson('/api/local-repo?path=.')->assertForbidden();
        $this->withSession(['_token' => 'csrf-test-token'])
            ->withHeader('X-CSRF-TOKEN', 'csrf-test-token')
            ->postJson('/api/local-checkout', ['path' => '.', 'branch' => 'main'])
            ->assertForbidden();
    }

    public function test_local_git_endpoints_inspect_repository_in_local_environment(): void
    {
        $this->app['env'] = 'local';

        $this->getJson('/api/local-repos')
            ->assertOk()
            ->assertJsonStructure(['repos']);

        $repoRes = $this->getJson('/api/local-repo?path=.')
            ->assertOk()
            ->assertJsonStructure([
                'owner',
                'repo',
                'localPath',
                'currentBranch',
                'headBranch',
                'allBranches',
                'branches',
                'gateVisitors',
            ]);

        $headSha = $repoRes->json('branches.0.commits.0.sha');
        $this->assertNotEmpty($headSha);

        $detailRes = $this->getJson('/api/local-commit-detail?path=.&sha='.$headSha)
            ->assertOk()
            ->assertJsonStructure([
                'stats' => ['additions', 'deletions', 'total'],
                'files' => [
                    '*' => ['filename', 'status', 'additions', 'deletions', 'patch'],
                ],
            ]);

        $firstPatch = (string) $detailRes->json('files.0.patch');
        $this->assertStringContainsString('@@', $firstPatch);

        $currentBranch = (string) $repoRes->json('currentBranch');
        $this->assertContains($currentBranch, $repoRes->json('allBranches'));

        $this->withSession(['_token' => 'csrf-test-token'])
            ->withHeader('X-CSRF-TOKEN', 'csrf-test-token')
            ->postJson('/api/local-checkout', ['path' => '.', 'branch' => 'non-existent-branch-xyz'])
            ->assertNotFound();
    }

    public function test_posthog_meta_tags_render_only_when_configured(): void
    {
        config(['services.posthog.key' => null]);

        $this->get('/')
            ->assertOk()
            ->assertDontSee('name="posthog-key"', false);

        config([
            'services.posthog.key' => 'phc_test_village_key',
            'services.posthog.host' => 'https://eu.i.posthog.com',
        ]);

        $this->get('/')
            ->assertOk()
            ->assertSee('<meta name="posthog-key" content="phc_test_village_key" />', false)
            ->assertSee('<meta name="posthog-host" content="https://eu.i.posthog.com" />', false);
    }

    public function test_dynamic_opengraph_cards_and_readme_svg_badge_render(): void
    {
        Http::fake([
            'https://api.github.com/repos/laravel/framework' => Http::response([
                'name' => 'framework',
                'owner' => ['login' => 'laravel'],
                'description' => 'The Laravel Framework.',
                'default_branch' => '13.x',
                'stargazers_count' => 34200,
                'language' => 'PHP',
            ], 200),
        ]);

        $this->get('/gh/laravel/framework')
            ->assertOk()
            ->assertSee('/og/laravel/framework.png', false)
            ->assertSee('name="twitter:card" content="summary_large_image"', false);

        $defaultOg = $this->get('/og/default.png')->assertOk();
        $this->assertSame('image/png', $defaultOg->headers->get('Content-Type'));
        $defaultSize = getimagesizefromstring((string) $defaultOg->getContent());
        $this->assertIsArray($defaultSize);
        $this->assertSame(1200, $defaultSize[0]);
        $this->assertSame(630, $defaultSize[1]);

        $repoOg = $this->get('/og/laravel/framework.png')->assertOk();
        $this->assertSame('image/png', $repoOg->headers->get('Content-Type'));
        $repoSize = getimagesizefromstring((string) $repoOg->getContent());
        $this->assertIsArray($repoSize);
        $this->assertSame(1200, $repoSize[0]);
        $this->assertSame(630, $repoSize[1]);

        $badge = $this->get('/badge/laravel/framework.svg')->assertOk();
        $this->assertStringContainsString('image/svg+xml', (string) $badge->headers->get('Content-Type'));
        $this->assertStringContainsString('Explore laravel/framework in 3D', (string) $badge->getContent());
    }

    public function test_local_git_inspect_detects_active_merge_conflicts_and_extracts_ours_vs_theirs(): void
    {
        $this->app['env'] = 'local';

        $tmpDir = sys_get_temp_dir().DIRECTORY_SEPARATOR.'gitvillage-conflict-'.uniqid();
        mkdir($tmpDir, 0777, true);

        $run = static function (array $cmd) use ($tmpDir): void {
            $proc = new Process($cmd, $tmpDir);
            $proc->run();
        };

        try {
            $run(['git', 'init', '-b', 'main']);
            $run(['git', 'config', 'user.email', 'dev@gitvillage.test']);
            $run(['git', 'config', 'user.name', 'Village Builder']);

            file_put_contents($tmpDir.'/Checkout.php', "<?php\nreturn [\n    'tax_rate' => 0.05,\n];\n");
            $run(['git', 'add', 'Checkout.php']);
            $run(['git', 'commit', '-m', 'feat: initial checkout config']);

            $run(['git', 'checkout', '-b', 'feat/eu-vat']);
            file_put_contents($tmpDir.'/Checkout.php', "<?php\nreturn [\n    'tax_rate' => 0.21,\n    'region' => 'EU',\n];\n");
            $run(['git', 'commit', '-am', 'feat: apply EU VAT rate']);

            $run(['git', 'checkout', 'main']);
            file_put_contents($tmpDir.'/Checkout.php', "<?php\nreturn [\n    'tax_rate' => 0.0825,\n    'region' => 'US-TX',\n];\n");
            $run(['git', 'commit', '-am', 'fix: update US sales tax rate']);

            // Trigger an actual unmerged Git conflict (`UU`)
            $run(['git', 'merge', 'feat/eu-vat']);

            $res = $this->getJson('/api/local-repo?path='.urlencode($tmpDir))->assertOk();

            $res->assertJsonPath('mergeConflict.active', true)
                ->assertJsonPath('mergeConflict.oursBranch', 'main')
                ->assertJsonPath('mergeConflict.theirsBranch', 'feat/eu-vat')
                ->assertJsonPath('mergeConflict.conflictedCount', 1)
                ->assertJsonPath('gateVisitors.0.filename', 'Checkout.php')
                ->assertJsonPath('gateVisitors.0.status', 'conflicted')
                ->assertJsonPath('gateVisitors.0.staged', false);

            $oursContent = (string) $res->json('gateVisitors.0.conflict.oursContent');
            $theirsContent = (string) $res->json('gateVisitors.0.conflict.theirsContent');
            $diffPreview = (string) $res->json('gateVisitors.0.diffPreview');

            $this->assertStringContainsString('0.0825', $oursContent);
            $this->assertStringContainsString('0.21', $theirsContent);
            $this->assertStringContainsString('<<<<<<<', $diffPreview);
            $this->assertStringContainsString('>>>>>>>', $diffPreview);
        } finally {
            File::deleteDirectory($tmpDir);
        }
    }

    public function test_local_git_inspect_extracts_tags_stashes_and_reflog_ghost_commits(): void
    {
        $this->app['env'] = 'local';

        $tmpDir = sys_get_temp_dir().DIRECTORY_SEPARATOR.'gitvillage-xray-'.uniqid();
        mkdir($tmpDir, 0777, true);

        $run = static function (array $cmd) use ($tmpDir): void {
            $proc = new Process($cmd, $tmpDir);
            $proc->run();
        };

        try {
            $run(['git', 'init', '-b', 'main']);
            $run(['git', 'config', 'user.email', 'dev@gitvillage.test']);
            $run(['git', 'config', 'user.name', 'Village Historian']);

            file_put_contents($tmpDir.'/Village.php', "<?php\nreturn ['era' => 1];\n");
            $run(['git', 'add', 'Village.php']);
            $run(['git', 'commit', '-m', "feat: found the village\n\nCo-authored-by: Maya Lin <maya@gitvillage.test>"]);
            $run(['git', 'tag', 'v1.0.0']);

            // Create a commit and orphan it via `git reset --hard HEAD~1` so it lives only in reflog
            file_put_contents($tmpDir.'/GhostExperiment.php', "<?php\n// orphaned experiment\n");
            $run(['git', 'add', 'GhostExperiment.php']);
            $run(['git', 'commit', '-m', 'wip: experimental portal calibration']);
            $run(['git', 'reset', '--hard', 'HEAD~1']);

            // Create a git stash entry
            file_put_contents($tmpDir.'/Village.php', "<?php\nreturn ['era' => 2, 'wip' => true];\n");
            $run(['git', 'stash', 'push', '-m', 'wip: stashed lantern blueprint']);

            $res = $this->getJson('/api/local-repo?path='.urlencode($tmpDir))->assertOk();

            $res->assertJsonPath('tags.0.name', 'v1.0.0')
                ->assertJsonPath('stashes.0.selector', 'stash@{0}')
                ->assertJsonPath('ghostCommits.0.subject', 'wip: experimental portal calibration');

            $stashMessage = (string) $res->json('stashes.0.message');
            $this->assertStringContainsString('stashed lantern blueprint', $stashMessage);

            $commitBody = (string) $res->json('branches.0.commits.0.body');
            $this->assertStringContainsString('Co-authored-by: Maya Lin', $commitBody);
        } finally {
            File::deleteDirectory($tmpDir);
        }
    }

    public function test_github_heatmap_route_api_and_isometric_og_card_render(): void
    {
        $mockCalendarHtml = <<<'HTML'
<div class="js-yearly-contributions">
  <h2 id="js-contribution-activity-description">1,899 contributions in the last year</h2>
  <table class="ContributionCalendar-grid">
    <tbody>
      <tr>
        <td data-date="2026-05-10" id="contribution-day-component-0-0" data-level="0" class="ContributionCalendar-day"></td>
        <tool-tip for="contribution-day-component-0-0">No contributions on May 10th.</tool-tip>
        <td data-date="2026-05-11" id="contribution-day-component-1-0" data-level="2" class="ContributionCalendar-day"></td>
        <tool-tip for="contribution-day-component-1-0">9 contributions on May 11th.</tool-tip>
        <td data-date="2026-05-12" id="contribution-day-component-2-0" data-level="4" class="ContributionCalendar-day"></td>
        <tool-tip for="contribution-day-component-2-0">34 contributions on May 12th.</tool-tip>
      </tr>
    </tbody>
  </table>
</div>
HTML;

        Http::fake([
            'https://github.com/users/OniiCoder/contributions*' => Http::response($mockCalendarHtml, 200),
            'https://api.github.com/users/OniiCoder' => Http::response([
                'login' => 'OniiCoder',
                'name' => 'Peter Perez',
                'avatar_url' => 'https://github.com/OniiCoder.png',
            ], 200),
        ]);

        $this->get('/u/OniiCoder?year=2026&theme=cyber')
            ->assertOk()
            ->assertSee('/og/u/OniiCoder.png', false)
            ->assertInertia(
                fn (Assert $page) => $page
                    ->component('Village/Index')
                    ->where('initialHeatmapUser', 'OniiCoder')
                    ->where('initialHeatmapYear', 2026)
                    ->where('initialHeatmapTheme', 'cyber'),
            );

        $apiRes = $this->getJson('/api/github-heatmap/OniiCoder')->assertOk();
        $apiRes->assertJsonPath('username', 'OniiCoder')
            ->assertJsonPath('totalContributions', 1899)
            ->assertJsonPath('longestStreak', 2)
            ->assertJsonPath('maxDailyCount', 34)
            ->assertJsonPath('peakDay.date', '2026-05-12');

        $ogRes = $this->get('/og/u/OniiCoder.png')->assertOk();
        $this->assertSame('image/png', $ogRes->headers->get('Content-Type'));
        $ogSize = getimagesizefromstring((string) $ogRes->getContent());
        $this->assertIsArray($ogSize);
        $this->assertSame(1200, $ogSize[0]);
        $this->assertSame(630, $ogSize[1]);
    }

    public function test_learn_git_academy_route_and_og_card_render(): void
    {
        $this->get('/learn?chapter=4')
            ->assertOk()
            ->assertSee('/og/learn.png', false)
            ->assertInertia(
                fn (Assert $page) => $page
                    ->component('Village/Index')
                    ->where('initialLearnMode', true)
                    ->where('initialLearnChapter', 4),
            );

        $ogRes = $this->get('/og/learn.png')->assertOk();
        $this->assertSame('image/png', $ogRes->headers->get('Content-Type'));
        $ogSize = getimagesizefromstring((string) $ogRes->getContent());
        $this->assertIsArray($ogSize);
        $this->assertSame(1200, $ogSize[0]);
        $this->assertSame(630, $ogSize[1]);
    }

    public function test_github_wrapped_routes_api_persona_and_og_cards_render(): void
    {
        $mockCalendarHtml = <<<'HTML'
<div class="js-yearly-contributions">
  <h2 id="js-contribution-activity-description">1,940 contributions in 2026</h2>
  <table class="ContributionCalendar-grid">
    <tbody>
      <tr>
        <td data-date="2026-10-14" id="contribution-day-component-0-0" data-level="4" class="ContributionCalendar-day"></td>
        <tool-tip for="contribution-day-component-0-0">42 contributions on October 14th.</tool-tip>
        <td data-date="2026-10-15" id="contribution-day-component-1-0" data-level="3" class="ContributionCalendar-day"></td>
        <tool-tip for="contribution-day-component-1-0">18 contributions on October 15th.</tool-tip>
        <td data-date="2026-10-16" id="contribution-day-component-2-0" data-level="4" class="ContributionCalendar-day"></td>
        <tool-tip for="contribution-day-component-2-0">29 contributions on October 16th.</tool-tip>
      </tr>
    </tbody>
  </table>
</div>
HTML;

        Http::fake([
            'https://github.com/users/OniiCoder/contributions*' => Http::response($mockCalendarHtml, 200),
            'https://api.github.com/users/OniiCoder' => Http::response([
                'login' => 'OniiCoder',
                'name' => 'Peter Perez',
                'avatar_url' => 'https://github.com/OniiCoder.png',
                'bio' => 'Building living 3D developer tools',
                'followers' => 180,
                'public_repos' => 24,
                'created_at' => '2019-03-10T00:00:00Z',
            ], 200),
            'https://api.github.com/users/OniiCoder/repos*' => Http::response([
                [
                    'name' => 'gitvillage',
                    'full_name' => 'OniiCoder/gitvillage',
                    'description' => 'Turn any Git repository into a living 3D world',
                    'language' => 'TypeScript',
                    'stargazers_count' => 142,
                    'forks_count' => 18,
                    'fork' => false,
                    'pushed_at' => '2026-11-28T10:00:00Z',
                    'created_at' => '2026-09-01T10:00:00Z',
                ],
                [
                    'name' => 'stepstake',
                    'full_name' => 'OniiCoder/stepstake',
                    'description' => 'Fitness accountability platform',
                    'language' => 'PHP',
                    'stargazers_count' => 45,
                    'forks_count' => 4,
                    'fork' => false,
                    'pushed_at' => '2026-10-12T10:00:00Z',
                    'created_at' => '2025-05-01T10:00:00Z',
                ],
            ], 200),
            'https://api.github.com/users/OniiCoder/events/public*' => Http::response([
                ['created_at' => '2026-11-28T23:30:00Z'],
                ['created_at' => '2026-11-27T01:15:00Z'],
                ['created_at' => '2026-11-26T14:00:00Z'],
            ], 200),
        ]);

        // 1. Wrapped Launchpad route (`/wrapped`)
        $this->get('/wrapped')
            ->assertOk()
            ->assertSee('/og/wrapped.png', false)
            ->assertInertia(
                fn (Assert $page) => $page
                    ->component('Village/Index')
                    ->where('initialWrappedMode', true)
                    ->where('initialWrappedUser', null),
            );

        // 2. Direct Shareable User Wrapped route (`/wrapped/OniiCoder`)
        $this->get('/wrapped/OniiCoder?year=2026')
            ->assertOk()
            ->assertSee('/og/wrapped/OniiCoder.png', false)
            ->assertInertia(
                fn (Assert $page) => $page
                    ->component('Village/Index')
                    ->where('initialWrappedMode', true)
                    ->where('initialWrappedUser', 'OniiCoder')
                    ->where('initialHeatmapYear', 2026),
            );

        // 3. Zero-Auth Wrapped JSON API (`/api/github-wrapped/OniiCoder?year=2026`)
        $apiRes = $this->getJson('/api/github-wrapped/OniiCoder?year=2026')->assertOk();
        $apiRes->assertJsonPath('username', 'OniiCoder')
            ->assertJsonPath('displayName', 'Peter Perez')
            ->assertJsonPath('year', 2026)
            ->assertJsonPath('totalStars', 187)
            ->assertJsonPath('persona.id', 'sovereign-architect')
            ->assertJsonPath('topLanguages.0.name', 'TypeScript')
            ->assertJsonPath('topRepos.0.name', 'gitvillage')
            ->assertJsonPath('busiestMonth.shortName', 'Oct')
            ->assertJsonPath('heatmap.totalContributions', 1940)
            ->assertJsonPath('heatmap.longestStreak', 3);

        // 4. Both Default Wrapped OG Card & User Wrapped OG Card render valid 1200x630 PNGs
        foreach (['/og/wrapped.png', '/og/wrapped/OniiCoder.png'] as $ogPath) {
            $ogRes = $this->get($ogPath)->assertOk();
            $this->assertSame('image/png', $ogRes->headers->get('Content-Type'));
            $ogSize = getimagesizefromstring((string) $ogRes->getContent());
            $this->assertIsArray($ogSize);
            $this->assertSame(1200, $ogSize[0]);
            $this->assertSame(630, $ogSize[1]);
        }
    }
}
