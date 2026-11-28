import type { SavedWorkoutRecord, SessionEntry } from '../types/workout';
import { formatElapsed, formatLapDuration, formatPresetLabel } from '../utils/formatTime';
import { CloseIcon } from './Icons';

interface HistorySheetProps {
  mode: 'live' | 'past';
  liveEntries: SessionEntry[];
  pastWorkouts: SavedWorkoutRecord[];
  onClearPast?: () => void;
  onClose: () => void;
}

function formatEntryLabel(entry: SessionEntry): string {
  if (entry.kind === 'set') return `Set ${entry.setNumber}`;
  if (entry.kind === 'rest') return `Rest${entry.skipped ? ' (skipped)' : ''}`;
  if (entry.kind === 'warmup') return `Warmup${entry.skipped ? ' (skipped)' : ''}`;
  return `Cooldown${entry.skipped ? ' (skipped)' : ''}`;
}

export function HistorySheet({
  mode,
  liveEntries,
  pastWorkouts,
  onClearPast,
  onClose,
}: HistorySheetProps) {
  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'live' ? 'Session Log' : 'Past Workouts'}
    >
      <div className="modal-sheet">
        <div className="modal-header">
          <h2>{mode === 'live' ? 'Session Log' : 'Recent Workouts'}</h2>
          <div className="modal-header-actions">
            {mode === 'past' && pastWorkouts.length > 0 && onClearPast && (
              <button type="button" className="text-btn danger-text" onClick={onClearPast}>
                Clear
              </button>
            )}
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
        </div>

        <div className="modal-body">
          {mode === 'live' ? (
            liveEntries.length === 0 ? (
              <p className="empty-state">
                No completed sets yet. Press <strong>LAP</strong> when you finish a set.
              </p>
            ) : (
              <ul className="timeline-list">
                {liveEntries.map((entry) => (
                  <li key={entry.id} className={`timeline-item is-${entry.kind}`}>
                    <span className="timeline-label">{formatEntryLabel(entry)}</span>
                    <span className="timeline-value tabular-nums">
                      {formatLapDuration(entry.durationMs)}
                    </span>
                  </li>
                ))}
              </ul>
            )
          ) : pastWorkouts.length === 0 ? (
            <p className="empty-state">
              Completed sessions are saved locally on this device for offline access.
            </p>
          ) : (
            <ul className="past-list">
              {pastWorkouts.map((session) => (
                <li key={session.id} className="past-card">
                  <div className="past-card-top">
                    <span className="past-date">
                      {new Date(session.finishedAt).toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    <span className="past-total tabular-nums">
                      {formatElapsed(session.totalDurationMs)}
                    </span>
                  </div>
                  <div className="past-card-meta">
                    <span>{session.completedSets} sets</span>
                    <span>Avg {formatElapsed(session.averageSetMs)}</span>
                    <span>Rest {formatPresetLabel(session.configuredRestSec)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
