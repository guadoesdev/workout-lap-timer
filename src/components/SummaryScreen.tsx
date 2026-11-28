import type { SessionEntry, WorkoutSummaryData } from '../types/workout';
import { formatElapsed, formatLapDuration, formatSeconds } from '../utils/formatTime';
import { CheckIcon, PlayIcon } from './Icons';

interface SummaryScreenProps {
  summary: WorkoutSummaryData;
  onIncludeFinalSet: () => void;
  onStartNew: () => void;
  onDone: () => void;
}

function formatEntryLabel(entry: SessionEntry): string {
  if (entry.kind === 'set') return `Set ${entry.setNumber}`;
  if (entry.kind === 'rest') return `Rest${entry.skipped ? ' (skipped)' : ''}`;
  if (entry.kind === 'warmup') return `Warmup${entry.skipped ? ' (skipped)' : ''}`;
  return `Cooldown${entry.skipped ? ' (skipped)' : ''}`;
}

export function SummaryScreen({
  summary,
  onIncludeFinalSet,
  onStartNew,
  onDone,
}: SummaryScreenProps) {
  return (
    <main className="summary-screen">
      <div className="summary-hero">
        <div className="summary-badge">
          <CheckIcon size={20} />
          <span>Workout Complete</span>
        </div>
        <div className="summary-total-label">Total Time</div>
        <div className="summary-total-value tabular-nums">
          {formatElapsed(summary.totalDurationMs)}
        </div>
      </div>

      {summary.unloggedFinalSetMs !== null && (
        <div className="unlogged-banner">
          <div>
            <strong>Final set in progress</strong> ({formatLapDuration(summary.unloggedFinalSetMs)})
          </div>
          <button type="button" className="text-btn" onClick={onIncludeFinalSet}>
            Include as Set #{summary.completedSets + 1}
          </button>
        </div>
      )}

      <section className="metrics-grid" aria-label="Workout metrics">
        <div className="metric-card">
          <span className="metric-label">Sets Completed</span>
          <span className="metric-value tabular-nums">{summary.completedSets}</span>
        </div>
        <div className="metric-card">
          <span className="metric-label">Average Set</span>
          <span className="metric-value tabular-nums">
            {summary.completedSets > 0 ? formatElapsed(summary.averageSetMs) : '—'}
          </span>
        </div>
        <div className="metric-card">
          <span className="metric-label">Longest Set</span>
          <span className="metric-value tabular-nums">
            {summary.completedSets > 0 ? formatElapsed(summary.longestSetMs) : '—'}
          </span>
        </div>
        <div className="metric-card">
          <span className="metric-label">Shortest Set</span>
          <span className="metric-value tabular-nums">
            {summary.completedSets > 0 ? formatElapsed(summary.shortestSetMs) : '—'}
          </span>
        </div>
        <div className="metric-card">
          <span className="metric-label">Total Rest Time</span>
          <span className="metric-value tabular-nums">
            {formatElapsed(summary.totalRestMs)}
          </span>
        </div>
        <div className="metric-card">
          <span className="metric-label">Rest Duration</span>
          <span className="metric-value tabular-nums">
            {formatSeconds(summary.configuredRestSec)}
          </span>
        </div>
      </section>

      <section className="summary-history" aria-label="Session history">
        <h3>Session History</h3>
        {summary.entries.length === 0 ? (
          <p className="empty-state">No sets or intervals were recorded in this session.</p>
        ) : (
          <ul className="timeline-list">
            {summary.entries.map((entry) => (
              <li key={entry.id} className={`timeline-item is-${entry.kind}`}>
                <span className="timeline-label">{formatEntryLabel(entry)}</span>
                <span className="timeline-value tabular-nums">
                  {formatLapDuration(entry.durationMs)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="summary-actions">
        <button type="button" className="btn btn-primary btn-xl" onClick={onStartNew}>
          <PlayIcon size={20} />
          <span>Start New Workout</span>
        </button>
        <button type="button" className="btn btn-ghost" onClick={onDone}>
          Done
        </button>
      </div>
    </main>
  );
}
