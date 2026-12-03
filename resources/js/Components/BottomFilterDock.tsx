import { SfIcon } from '@/Components/SfIconSprite';
import { sound } from '@/lib/sound';

interface BottomFilterDockProps {
  activeFilter: string;
  isLocal: boolean;
  hasConflict?: boolean;
  gateVisitorsCount: number;
  timeLapseActive: boolean;
  onSelectFilter: (filter: string) => void;
  onFlyToGate: () => void;
  onStartTimeLapse: () => void;
  onRandomVillager: () => void;
  onResetOverview: () => void;
  onStartLearnGit: () => void;
  onOpenWrapped: () => void;
}

const FILTERS: Array<{ id: string; label: string; dotClass?: string }> = [
  { id: 'all', label: 'All' },
  { id: 'feat', label: 'Builders', dotClass: 'dot-amber' },
  { id: 'fix', label: 'Fixes', dotClass: 'dot-red' },
  { id: 'merge', label: 'Merges', dotClass: 'dot-purple' },
  { id: 'docs', label: 'Docs', dotClass: 'dot-cyan' },
  { id: 'refactor', label: 'Refactors', dotClass: 'dot-green' },
];

export function BottomFilterDock({
  activeFilter,
  isLocal,
  hasConflict = false,
  gateVisitorsCount,
  timeLapseActive,
  onSelectFilter,
  onFlyToGate,
  onStartTimeLapse,
  onRandomVillager,
  onResetOverview,
  onStartLearnGit,
  onOpenWrapped,
}: BottomFilterDockProps) {
  return (
    <nav className="bottom-dock" aria-label="Filter commits and camera">
      <div className="dock-segments" role="group" aria-label="Role filter">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            className={`filter-pill${activeFilter === f.id ? ' is-active' : ''}`}
            data-filter={f.id}
            onClick={() => {
              sound.playPop(520);
              onSelectFilter(f.id);
            }}
          >
            {f.dotClass && <span className={`status-dot ${f.dotClass}`} aria-hidden="true" />}
            {f.label}
          </button>
        ))}
      </div>

      <span className="ornament-divider" aria-hidden="true" />

      <div className="dock-quick-actions">
        {(isLocal || gateVisitorsCount > 0 || hasConflict) && (
          <button
            type="button"
            id="gate-dock-btn"
            className={`dock-action-btn gate-pill${hasConflict ? ' is-conflicted' : ''}`}
            title="Focus Village Gate and uncommitted file visitors"
            onClick={() => {
              sound.playPop(587.33);
              onFlyToGate();
            }}
          >
            <span
              id="gate-status-dot"
              className={`status-dot ${hasConflict ? 'dot-red' : gateVisitorsCount > 0 ? 'dot-amber' : 'dot-green'}`}
              aria-hidden="true"
            />
            <span id="gate-dock-label">
              {hasConflict ? `⚔️ Gate · ${gateVisitorsCount}` : `Gate · ${gateVisitorsCount}`}
            </span>
          </button>
        )}

        <button
          type="button"
          id="replay-btn"
          className={`dock-action-btn${timeLapseActive ? ' is-active' : ''}`}
          aria-pressed={timeLapseActive}
          title="Watch repository grow chronologically commit-by-commit"
          onClick={onStartTimeLapse}
        >
          <SfIcon name="sf-play" size={12} />
          <span>Replay</span>
        </button>

        <button
          type="button"
          id="random-btn"
          className="dock-action-btn"
          title="Focus a random commit citizen"
          onClick={onRandomVillager}
        >
          <SfIcon name="sf-shuffle" size={14} />
          <span>Random</span>
        </button>

        <button
          type="button"
          id="reset-cam-btn"
          className="dock-action-btn"
          title="Reset camera to full island overview"
          onClick={() => {
            sound.playPop(440);
            onResetOverview();
          }}
        >
          <SfIcon name="sf-viewfinder" size={14} />
          <span>Overview</span>
        </button>

        <button
          type="button"
          id="learn-git-cta"
          className="dock-action-btn learn-git-cta-btn"
          title="Interactive 3D Git Academy — learn every Git concept hands-on from git init to rebase & reflog"
          onClick={onStartLearnGit}
        >
          <span aria-hidden="true">🎓</span>
          <span>Learn Git</span>
        </button>

        <button
          type="button"
          id="wrapped-dock-cta"
          className="dock-action-btn wrapped-cta-btn"
          title="2026 Git Wrapped in 3D — unwrap any GitHub @username's skyline, Builder Persona & shareable card"
          onClick={onOpenWrapped}
        >
          <span aria-hidden="true">🎁</span>
          <span>Wrapped</span>
        </button>
      </div>
    </nav>
  );
}
