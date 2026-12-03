import { useEffect, useRef, useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { SfIcon } from '@/Components/SfIconSprite';
import { trackEvent } from '@/lib/analytics';
import { isVideoCaptureSupported } from '@/lib/captureStudio';
import type { GitHubWrappedData, HeatmapTheme } from '@/types/village';

interface WrappedExperienceProps {
  active: boolean;
  wrapped: GitHubWrappedData | null;
  slide: number;
  theme: HeatmapTheme;
  isLoading: boolean;
  isRecording: boolean;
  recordingProgress: number;
  onUnwrapUser: (username: string, year: number) => void;
  onSelectSlide: (slide: number) => void;
  onSelectTheme: (theme: HeatmapTheme) => void;
  onReplayWave: () => void;
  onDownloadCardPng: () => void;
  onRecordWrappedVideo: () => void;
  onOpenRepoIn3D: (fullName: string) => void;
  onSwitchUser: () => void;
  onExploreFullSkyline: () => void;
  onClose: () => void;
}

const FEATURED_WRAPPED_DEVS = [
  { handle: 'OniiCoder', note: 'GitVillage' },
  { handle: 'taylorotwell', note: 'Laravel' },
  { handle: 'yyx990803', note: 'Vue & Vite' },
  { handle: 'torvalds', note: 'Linux & Git' },
];

const SLIDE_TITLES = [
  '1. Overture',
  '2. Momentum',
  '3. Tech DNA',
  '4. Persona',
  '5. Share Card',
];

const SKYLINE_THEMES: Array<{ id: HeatmapTheme; label: string }> = [
  { id: 'forge', label: '🔥 Gold Forge' },
  { id: 'emerald', label: '🌲 Emerald' },
  { id: 'cyber', label: '🌆 Cyber' },
  { id: 'sakura', label: '🌸 Sakura' },
];

const currentUtcYear = new Date().getUTCFullYear();
const WRAPPED_YEARS = [currentUtcYear, currentUtcYear - 1];

function parseCleanHandle(raw: string): string | null {
  const cleaned = raw
    .trim()
    .replace(/^https?:\/\/(?:www\.)?github\.com\//i, '')
    .replace(/^@/, '')
    .replace(/\/.*$/, '');
  if (!cleaned) return null;
  if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(cleaned)) {
    return null;
  }
  return cleaned;
}

function buildPublicWrappedUrl(username: string, year: number): string {
  const origin =
    typeof window !== 'undefined' &&
    window.location.origin &&
    !window.location.hostname.endsWith('.test') &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1'
      ? window.location.origin
      : 'https://gitvillage.on-forge.com';
  const suffix = year !== currentUtcYear ? `?year=${year}` : '';
  return `${origin}/wrapped/${encodeURIComponent(username)}${suffix}`;
}

export function WrappedExperience({
  active,
  wrapped,
  slide,
  theme,
  isLoading,
  isRecording,
  recordingProgress,
  onUnwrapUser,
  onSelectSlide,
  onSelectTheme,
  onReplayWave,
  onDownloadCardPng,
  onRecordWrappedVideo,
  onOpenRepoIn3D,
  onSwitchUser,
  onExploreFullSkyline,
  onClose,
}: WrappedExperienceProps) {
  const [handleInput, setHandleInput] = useState('');
  const [selectedYear, setSelectedYear] = useState<number>(currentUtcYear);
  const [inputError, setInputError] = useState<string | null>(null);
  const [friendHandle, setFriendHandle] = useState('');

  // Accessible copy-button confirmation state (kept outside <button> with opacity transition)
  const [copyStatus, setCopyStatus] = useState('');
  const [copyVisible, setCopyVisible] = useState(false);
  const [copyOk, setCopyOk] = useState<boolean | null>(null);
  const lastCopyMsgRef = useRef('');
  const copyTimerRef = useRef<number | undefined>(undefined);
  const launchInputRef = useRef<HTMLInputElement | null>(null);

  const canRecord = typeof window !== 'undefined' && isVideoCaptureSupported();

  useEffect(() => {
    if (wrapped?.year) {
      setSelectedYear(wrapped.year);
    }
  }, [wrapped?.year]);

  useEffect(() => {
    return () => {
      window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const transitionToSlide = (targetSlide: number) => {
    const clamped = Math.max(0, Math.min(4, targetSlide));
    if (clamped === slide) return;
    const direction = clamped > slide ? 'forward' : 'backward';

    const doc = document as Document & {
      startViewTransition?: (
        arg: (() => void) | { update: () => void; types?: string[] },
      ) => unknown;
    };

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (!doc.startViewTransition || reducedMotion) {
      onSelectSlide(clamped);
      return;
    }

    try {
      doc.startViewTransition({
        update: () => {
          flushSync(() => {
            onSelectSlide(clamped);
          });
        },
        types: [direction],
      });
    } catch {
      onSelectSlide(clamped);
    }
  };

  useEffect(() => {
    if (!active || !wrapped) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (slide < 4) transitionToSlide(slide + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (slide > 0) transitionToSlide(slide - 1);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, wrapped, slide]);

  if (!active) return null;

  const handleLaunchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const clean = parseCleanHandle(handleInput);
    if (!clean) {
      setInputError('Enter a valid GitHub @username (letters, numbers, or single hyphens).');
      launchInputRef.current?.focus();
      return;
    }
    setInputError(null);
    onUnwrapUser(clean, selectedYear);
  };

  const handleFriendSubmit = (e: FormEvent) => {
    e.preventDefault();
    const clean = parseCleanHandle(friendHandle);
    if (!clean) return;
    setFriendHandle('');
    onUnwrapUser(clean, wrapped?.year ?? selectedYear);
  };

  const handleCopyShareLink = async () => {
    if (!wrapped) return;
    const shareUrl = buildPublicWrappedUrl(wrapped.username, wrapped.year);
    window.clearTimeout(copyTimerRef.current);

    let ok = true;
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = shareUrl;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      } catch {
        ok = false;
      }
    }

    let msg = ok ? 'Wrapped link copied' : 'Failed to copy link';
    if (msg === lastCopyMsgRef.current) {
      msg += '\u00A0';
    }
    lastCopyMsgRef.current = msg;
    setCopyOk(ok);
    setCopyStatus(msg);
    setCopyVisible(true);
    copyTimerRef.current = window.setTimeout(() => {
      setCopyVisible(false);
      setCopyOk(null);
      setCopyStatus('');
    }, 2200);

    if (ok) {
      trackEvent('wrapped_shared', {
        channel: 'copy_link',
        persona_id: wrapped.persona.id,
        year: wrapped.year,
      });
    }
  };

  const handlePostOnX = () => {
    if (!wrapped) return;
    const shareUrl = buildPublicWrappedUrl(wrapped.username, wrapped.year);
    const topLang = wrapped.topLanguages[0]?.name;
    const langBit = topLang ? ` · Top language: ${topLang}` : '';
    const text = `🎁 My ${wrapped.year} Git Wrapped in 3D is here!\n\n${wrapped.persona.emoji} Persona: ${wrapped.persona.title}\n🟩 ${wrapped.heatmap.totalContributions.toLocaleString()} contributions · 🔥 ${wrapped.heatmap.longestStreak}d streak${langBit}\n\nUnwrap your GitHub year as a living 3D skyline 👇`;
    const intent = new URL('https://twitter.com/intent/tweet');
    intent.searchParams.set('text', text);
    intent.searchParams.set('url', shareUrl);
    window.open(intent.toString(), '_blank', 'noopener,noreferrer');
    trackEvent('wrapped_shared', {
      channel: 'x_intent',
      persona_id: wrapped.persona.id,
      year: wrapped.year,
    });
  };

  const handleShareLinkedIn = () => {
    if (!wrapped) return;
    const shareUrl = buildPublicWrappedUrl(wrapped.username, wrapped.year);
    const intent = new URL('https://www.linkedin.com/sharing/share-offsite/');
    intent.searchParams.set('url', shareUrl);
    window.open(intent.toString(), '_blank', 'noopener,noreferrer');
    trackEvent('wrapped_shared', {
      channel: 'linkedin',
      persona_id: wrapped.persona.id,
      year: wrapped.year,
    });
  };

  // ---------- Launchpad View (`/wrapped` with no user unwrapped yet) ----------
  if (!wrapped) {
    return (
      <aside
        id="wrapped-launchpad"
        className="wrapped-stage is-launchpad"
        aria-label="2026 Git Wrapped in 3D Launchpad"
      >
        <article className="wrapped-deck-card wrapped-launchpad-card">
          <header className="wrapped-card-header">
            <div className="wrapped-ribbon-row">
              <span className="wrapped-ribbon-pill">
                <span aria-hidden="true">🎁</span> {selectedYear} GIT WRAPPED · 3D EDITION
              </span>
              <button
                type="button"
                id="wrapped-close-btn"
                className="wrapped-icon-close"
                aria-label="Close Git Wrapped"
                onClick={onClose}
              >
                <SfIcon name="sf-close" size={14} />
              </button>
            </div>
            <h2 className="wrapped-hero-heading">
              Your {selectedYear} in Git,{' '}
              <span className="wrapped-gold-gradient">Unwrapped as a 3D Skyline.</span>
            </h2>
            <p className="wrapped-hero-sub">
              Zero sign-in. Enter any GitHub <code>@username</code> to raise your {selectedYear}{' '}
              contribution skyline in 3D, reveal your Builder Persona, and mint a collectible
              Wrapped card.
            </p>
          </header>

          <form className="wrapped-launch-form" onSubmit={handleLaunchSubmit} noValidate>
            <div className="wrapped-year-pills" role="group" aria-label="Select Wrapped year">
              {WRAPPED_YEARS.map((yr) => (
                <button
                  key={yr}
                  type="button"
                  className={`wrapped-year-pill${selectedYear === yr ? ' is-selected' : ''}`}
                  aria-pressed={selectedYear === yr}
                  onClick={() => setSelectedYear(yr)}
                >
                  {yr} Wrapped
                </button>
              ))}
            </div>

            <label htmlFor="wrapped-username-input" className="sr-only">
              GitHub Username
            </label>
            <div className="wrapped-input-group">
              <span className="wrapped-at" aria-hidden="true">
                @
              </span>
              <input
                ref={launchInputRef}
                id="wrapped-username-input"
                type="text"
                value={handleInput}
                onChange={(e) => {
                  setHandleInput(e.target.value);
                  if (inputError) setInputError(null);
                }}
                placeholder="Enter GitHub username (e.g. OniiCoder)"
                autoComplete="username"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={80}
                aria-invalid={inputError ? 'true' : undefined}
                aria-describedby={inputError ? 'wrapped-launch-err' : undefined}
                className="wrapped-text-input"
              />
              <button
                type="submit"
                id="wrapped-submit-btn"
                className="wrapped-unwrap-btn"
                disabled={isLoading}
              >
                {isLoading ? 'Unwrapping 3D…' : `Unwrap ${selectedYear} →`}
              </button>
            </div>

            {inputError && (
              <p id="wrapped-launch-err" className="wrapped-error-msg" role="alert">
                {inputError}
              </p>
            )}
          </form>

          <footer className="wrapped-featured-footer">
            <span className="wrapped-featured-label">Instant 1-click showcase:</span>
            <div className="wrapped-featured-chips">
              {FEATURED_WRAPPED_DEVS.map((dev) => (
                <button
                  key={dev.handle}
                  type="button"
                  className="wrapped-dev-chip"
                  disabled={isLoading}
                  onClick={() => onUnwrapUser(dev.handle, selectedYear)}
                >
                  <strong>@{dev.handle}</strong>
                  <span>{dev.note}</span>
                </button>
              ))}
            </div>
          </footer>
        </article>
      </aside>
    );
  }

  // ---------- 5-Slide Interactive 3D Story Deck ----------
  const maxQuarter = Math.max(1, ...wrapped.quarters.map((q) => q.count));
  const accentStyle = { '--wrapped-accent': wrapped.persona.accentHex } as React.CSSProperties;

  return (
    <aside
      id="wrapped-story-deck"
      className="wrapped-stage is-story"
      style={accentStyle}
      aria-label={`@${wrapped.username} ${wrapped.year} Git Wrapped story`}
    >
      <article className="wrapped-deck-card">
        {/* Story Progress Bars + Identity Header */}
        <header className="wrapped-story-header">
          <div className="wrapped-story-bars" role="tablist" aria-label="Wrapped story slides">
            {SLIDE_TITLES.map((label, idx) => (
              <button
                key={label}
                type="button"
                role="tab"
                aria-selected={slide === idx}
                aria-label={label}
                title={label}
                className={`wrapped-story-bar${idx < slide ? ' is-past' : ''}${idx === slide ? ' is-current' : ''}`}
                onClick={() => transitionToSlide(idx)}
              >
                <span className="wrapped-story-bar-fill" />
              </button>
            ))}
          </div>

          <div className="wrapped-user-topbar">
            <div className="wrapped-user-id">
              <img
                src={wrapped.avatarUrl}
                alt=""
                width={36}
                height={36}
                className="wrapped-avatar"
                loading="eager"
              />
              <div className="wrapped-user-meta">
                <strong className="wrapped-user-handle">@{wrapped.username}</strong>
                <span className="wrapped-user-sub">
                  🎁 {wrapped.year} Git Wrapped
                  {wrapped.yearsOnGitHub ? ` · Yr ${wrapped.yearsOnGitHub} on GitHub` : ''}
                </span>
              </div>
            </div>

            <div className="wrapped-top-actions">
              <button
                type="button"
                id="wrapped-switch-user-btn"
                className="wrapped-ghost-pill"
                title="Unwrap another GitHub @username"
                onClick={onSwitchUser}
              >
                Switch @user
              </button>
              <button
                type="button"
                id="wrapped-close-story-btn"
                className="wrapped-icon-close"
                aria-label="Exit Git Wrapped"
                onClick={onClose}
              >
                <SfIcon name="sf-close" size={14} />
              </button>
            </div>
          </div>
        </header>

        {/* Directional View-Transition Stage */}
        <div className="wrapped-slide-stage">
          {slide === 0 && (
            <section className="wrapped-slide-body" aria-label="2026 Overture">
              <span className="wrapped-slide-eyebrow">CHAPTER 01 · THE {wrapped.year} OVERTURE</span>
              <div className="wrapped-mega-stat">
                <span className="wrapped-mega-number">
                  {wrapped.heatmap.totalContributions.toLocaleString()}
                </span>
                <span className="wrapped-mega-unit">
                  contributions shaped your {wrapped.year} 3D skyline
                </span>
              </div>

              <div className="wrapped-mini-bento">
                <div className="wrapped-stat-tile">
                  <span className="wrapped-tile-label">ACTIVE DAYS</span>
                  <strong className="wrapped-tile-val">{wrapped.heatmap.activeDays}</strong>
                  <span className="wrapped-tile-sub">days with green towers</span>
                </div>
                <div className="wrapped-stat-tile">
                  <span className="wrapped-tile-label">CONSISTENCY</span>
                  <strong className="wrapped-tile-val is-emerald">{wrapped.consistencyPct}%</strong>
                  <span className="wrapped-tile-sub">of {wrapped.year} lit up</span>
                </div>
              </div>

              <div className="wrapped-quarters-box">
                <div className="wrapped-box-head">
                  <span>SEASONAL SKYLINE RHYTHM</span>
                  <span>{wrapped.year}</span>
                </div>
                <div className="wrapped-quarters-grid">
                  {wrapped.quarters.map((q) => {
                    const pct = Math.max(8, Math.round((q.count / maxQuarter) * 100));
                    return (
                      <div key={q.label} className="wrapped-q-col">
                        <div className="wrapped-q-track">
                          <div className="wrapped-q-fill" style={{ height: `${pct}%` }} />
                        </div>
                        <strong>{q.count.toLocaleString()}</strong>
                        <span>{q.label.split(' · ')[0]}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                className="wrapped-subtle-action"
                onClick={onReplayWave}
              >
                <SfIcon name="sf-play" size={12} />
                <span>Replay 53-Week 3D Skyline Wave</span>
              </button>
            </section>
          )}

          {slide === 1 && (
            <section className="wrapped-slide-body" aria-label="Peak Momentum and Streak">
              <span className="wrapped-slide-eyebrow">CHAPTER 02 · UNSTOPPABLE MOMENTUM</span>
              <div className="wrapped-mega-stat">
                <span className="wrapped-mega-number is-gold">
                  🔥 {wrapped.heatmap.longestStreak}d
                </span>
                <span className="wrapped-mega-unit">
                  longest consecutive daily streak in {wrapped.year}
                </span>
              </div>

              <div className="wrapped-mini-bento">
                <div className="wrapped-stat-tile">
                  <span className="wrapped-tile-label">CROWNED PEAK TOWER</span>
                  <strong className="wrapped-tile-val is-gold">
                    {wrapped.heatmap.peakDay ? wrapped.heatmap.peakDay.count : wrapped.heatmap.maxDailyCount}
                  </strong>
                  <span className="wrapped-tile-sub">
                    {wrapped.heatmap.peakDay
                      ? `on ${wrapped.heatmap.peakDay.date} (in 3D view!)`
                      : 'in a single 24h surge'}
                  </span>
                </div>
                <div className="wrapped-stat-tile">
                  <span className="wrapped-tile-label">GOLDEN ERA</span>
                  <strong className="wrapped-tile-val is-cyan">{wrapped.busiestMonth.name}</strong>
                  <span className="wrapped-tile-sub">
                    {wrapped.busiestMonth.count.toLocaleString()} contributions
                  </span>
                </div>
                <div className="wrapped-stat-tile">
                  <span className="wrapped-tile-label">POWER DAY</span>
                  <strong className="wrapped-tile-val">{wrapped.busiestWeekday.name}s</strong>
                  <span className="wrapped-tile-sub">
                    {wrapped.busiestWeekday.count.toLocaleString()} commits shipped
                  </span>
                </div>
                <div className="wrapped-stat-tile">
                  <span className="wrapped-tile-label">CHRONOTYPE</span>
                  <strong className="wrapped-tile-val">
                    {wrapped.chronotype.emoji} {wrapped.chronotype.label}
                  </strong>
                  <span className="wrapped-tile-sub">
                    {wrapped.weekendSharePct}% weekend craft
                  </span>
                </div>
              </div>
            </section>
          )}

          {slide === 2 && (
            <section className="wrapped-slide-body" aria-label="Tech DNA and Crown Repositories">
              <span className="wrapped-slide-eyebrow">CHAPTER 03 · TECH DNA &amp; CROWN JEWELS</span>

              <div className="wrapped-dna-panel">
                <div className="wrapped-box-head">
                  <span>PRIMARY STACK</span>
                  {wrapped.totalStars > 0 && (
                    <span className="wrapped-stars-pill">
                      ★ {wrapped.totalStars.toLocaleString()} total stars
                    </span>
                  )}
                </div>

                {wrapped.topLanguages.length > 0 ? (
                  <>
                    <div className="wrapped-dna-bar" aria-hidden="true">
                      {wrapped.topLanguages.map((l) => (
                        <span
                          key={l.name}
                          style={{
                            width: `${Math.max(6, l.sharePct)}%`,
                            backgroundColor: l.color,
                          }}
                        />
                      ))}
                    </div>
                    <div className="wrapped-dna-chips">
                      {wrapped.topLanguages.map((l) => (
                        <span key={l.name} className="wrapped-lang-chip">
                          <i style={{ backgroundColor: l.color }} aria-hidden="true" />
                          <strong>{l.name}</strong>
                          <em>{l.sharePct}%</em>
                        </span>
                      ))}
                    </div>
                  </>
                ) : (
                  <p className="wrapped-muted-note">
                    Stealth builder mode — {wrapped.heatmap.activeDays} active contribution days
                    across private or polyglot workspaces!
                  </p>
                )}
              </div>

              {wrapped.topRepos.length > 0 && (
                <div className="wrapped-repos-list">
                  <span className="wrapped-box-caption">
                    TOP REPOSITORIES · CLICK TO ENTER IN 3D VILLAGE
                  </span>
                  {wrapped.topRepos.map((repo, i) => (
                    <div key={repo.fullName} className="wrapped-repo-row">
                      <div className="wrapped-repo-info">
                        <div className="wrapped-repo-title-line">
                          <span className="wrapped-repo-rank">#{i + 1}</span>
                          <strong>{repo.name}</strong>
                          {repo.stars > 0 && (
                            <span className="wrapped-repo-stars">
                              ★ {repo.stars.toLocaleString()}
                            </span>
                          )}
                        </div>
                        {repo.description && (
                          <p className="wrapped-repo-desc">{repo.description}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        className="wrapped-repo-3d-btn"
                        title={`Explore ${repo.fullName} as a 3D Branch Village`}
                        onClick={() => onOpenRepoIn3D(repo.fullName)}
                      >
                        <span>3D Village</span>
                        <SfIcon name="sf-arrow-up-right" size={11} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {slide === 3 && (
            <section className="wrapped-slide-body" aria-label="2026 Builder Persona">
              <span className="wrapped-slide-eyebrow">CHAPTER 04 · YOUR {wrapped.year} ARCHETYPE</span>

              <div className="wrapped-persona-reveal">
                <div className="wrapped-persona-emblem" aria-hidden="true">
                  {wrapped.persona.emoji}
                </div>
                <span className="wrapped-persona-badge">{wrapped.persona.badge}</span>
                <h3 className="wrapped-persona-title">{wrapped.persona.title}</h3>
                <p className="wrapped-persona-tagline">{wrapped.persona.tagline}</p>
              </div>

              <div className="wrapped-theme-customizer">
                <span className="wrapped-box-caption">CUSTOMIZE YOUR 3D SKYLINE PALETTE</span>
                <div className="wrapped-theme-pills" role="group" aria-label="3D Skyline palette">
                  {SKYLINE_THEMES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className={`wrapped-palette-btn${theme === t.id ? ' is-selected' : ''}`}
                      aria-pressed={theme === t.id}
                      onClick={() => onSelectTheme(t.id)}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
            </section>
          )}

          {slide === 4 && (
            <section className="wrapped-slide-body" aria-label="Collectible Wrapped Card and Share">
              <div className="wrapped-summary-ticket">
                <div className="wrapped-ticket-top">
                  <span className="wrapped-ticket-emoji" aria-hidden="true">
                    {wrapped.persona.emoji}
                  </span>
                  <div>
                    <span className="wrapped-ticket-badge">{wrapped.persona.badge}</span>
                    <h3 className="wrapped-ticket-persona">{wrapped.persona.title}</h3>
                  </div>
                </div>

                <div className="wrapped-ticket-stats">
                  <div>
                    <span>CONTRIBUTIONS</span>
                    <strong>{wrapped.heatmap.totalContributions.toLocaleString()}</strong>
                  </div>
                  <div>
                    <span>STREAK</span>
                    <strong>{wrapped.heatmap.longestStreak}d</strong>
                  </div>
                  <div>
                    <span>PEAK ERA</span>
                    <strong>{wrapped.busiestMonth.shortName}</strong>
                  </div>
                  <div>
                    <span>TOP STACK</span>
                    <strong>{wrapped.topLanguages[0]?.name ?? `${wrapped.consistencyPct}% Active`}</strong>
                  </div>
                </div>
              </div>

              <div className="wrapped-share-cta-stack">
                <button
                  type="button"
                  id="wrapped-download-png-btn"
                  className="wrapped-primary-download-btn"
                  onClick={onDownloadCardPng}
                >
                  <SfIcon name="sf-camera" size={15} />
                  <span>Download {wrapped.year} Wrapped Card (PNG)</span>
                </button>

                <div className="wrapped-secondary-share-row">
                  {canRecord && (
                    <button
                      type="button"
                      id="wrapped-record-video-btn"
                      className="wrapped-share-pill"
                      disabled={isRecording}
                      onClick={onRecordWrappedVideo}
                    >
                      <SfIcon name="sf-video" size={13} />
                      <span>
                        {isRecording ? `Recording ${recordingProgress}%…` : '6s 3D Video'}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    id="wrapped-share-x-btn"
                    className="wrapped-share-pill is-x"
                    onClick={handlePostOnX}
                  >
                    <span>𝕏 Post Wrapped</span>
                  </button>

                  <button
                    type="button"
                    id="wrapped-share-linkedin-btn"
                    className="wrapped-share-pill"
                    onClick={handleShareLinkedIn}
                  >
                    <span>LinkedIn</span>
                  </button>

                  <div className="wrapped-copy-wrap">
                    <button
                      type="button"
                      id="wrapped-copy-link-btn"
                      className="wrapped-share-pill"
                      data-copied={copyOk === true ? '' : undefined}
                      data-failed={copyOk === false ? '' : undefined}
                      onClick={() => void handleCopyShareLink()}
                    >
                      <SfIcon name={copyOk === true ? 'sf-check' : 'sf-copy'} size={13} />
                      <span>Copy Link</span>
                    </button>
                    <span
                      role="status"
                      className={`wrapped-copy-status${copyVisible ? ' is-visible' : ''}`}
                    >
                      {copyStatus}
                    </span>
                  </div>
                </div>
              </div>

              {/* Built-in Viral Loop: anyone viewing a shared Wrapped can immediately unwrap their own! */}
              <form className="wrapped-viral-loop-bar" onSubmit={handleFriendSubmit}>
                <label htmlFor="wrapped-friend-input" className="wrapped-viral-label">
                  ✨ Unwrap yours or a teammate’s {wrapped.year} in 3D:
                </label>
                <div className="wrapped-viral-row">
                  <span className="wrapped-viral-at" aria-hidden="true">
                    @
                  </span>
                  <input
                    id="wrapped-friend-input"
                    type="text"
                    value={friendHandle}
                    onChange={(e) => setFriendHandle(e.target.value)}
                    placeholder="your-github-handle"
                    autoComplete="username"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    className="wrapped-viral-input"
                  />
                  <button
                    type="submit"
                    className="wrapped-viral-go"
                    disabled={isLoading || !friendHandle.trim()}
                  >
                    Unwrap →
                  </button>
                </div>
              </form>
            </section>
          )}
        </div>

        {/* Bottom Story Navigation Footer */}
        <footer className="wrapped-story-footer">
          <button
            type="button"
            className="wrapped-nav-btn"
            disabled={slide === 0}
            onClick={() => transitionToSlide(slide - 1)}
          >
            ← Back
          </button>

          <button
            type="button"
            className="wrapped-explore-skyline-link"
            onClick={onExploreFullSkyline}
          >
            Inspect Full 3D Towers
          </button>

          {slide < 4 ? (
            <button
              type="button"
              id="wrapped-next-slide-btn"
              className="wrapped-nav-btn is-next"
              onClick={() => transitionToSlide(slide + 1)}
            >
              Next →
            </button>
          ) : (
            <button
              type="button"
              className="wrapped-nav-btn is-next"
              onClick={onDownloadCardPng}
            >
              Save PNG ↓
            </button>
          )}
        </footer>
      </article>
    </aside>
  );
}
