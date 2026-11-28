interface CountdownRingProps {
  /** Progress from 0 to 1 (1 = full remaining, 0 = complete). */
  progress: number;
  tone: 'working' | 'rest' | 'warmup' | 'cooldown' | 'paused';
  inExtendWindow?: boolean;
}

export function CountdownRing({
  progress,
  tone,
  inExtendWindow = false,
}: CountdownRingProps) {
  const size = 280;
  const strokeWidth = 6;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(1, progress));
  const offset = circumference * (1 - clamped);
  const isCountdown = tone === 'rest' || tone === 'warmup' || tone === 'cooldown';

  return (
    <svg
      className={`timer-ring timer-ring--${tone} ${inExtendWindow ? 'is-extend-window' : ''}`}
      viewBox={`0 0 ${size} ${size}`}
      aria-hidden="true"
    >
      <circle
        className="timer-ring-track"
        cx={size / 2}
        cy={size / 2}
        r={radius}
        strokeWidth={strokeWidth}
        fill="none"
      />
      {isCountdown && (
        <circle
          className="timer-ring-progress"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={strokeWidth}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      )}
    </svg>
  );
}
