import { describe, expect, it } from 'vitest';
import {
  formatCountdown,
  formatElapsed,
  formatElapsedForSpeech,
  formatLapDuration,
  formatPresetLabel,
} from './formatTime';

describe('formatTime', () => {
  it('formats elapsed durations adaptively with floored centiseconds', () => {
    expect(formatElapsed(0)).toBe('00:00.00');
    expect(formatElapsed(999)).toBe('00:00.99');
    expect(formatElapsed(62_900)).toBe('01:02.90');
    expect(formatElapsed(3_599_990)).toBe('59:59.99');
    expect(formatElapsed(3_600_000)).toBe('1:00:00');
    expect(formatElapsed(3_932_000)).toBe('1:05:32');
    expect(formatElapsed(36_000_000)).toBe('10:00:00');
    expect(formatElapsed(-1)).toBe('00:00.00');
    expect(formatElapsed(Number.NaN)).toBe('00:00.00');
  });

  it('keeps centiseconds in lap durations, including after an hour', () => {
    expect(formatLapDuration(62_900)).toBe('01:02.90');
    expect(formatLapDuration(3_600_000)).toBe('1:00:00.00');
  });

  it('formats elapsed time for speech', () => {
    expect(formatElapsedForSpeech(3_932_000)).toBe(
      '1 hour, 5 minutes, 32 seconds'
    );
    expect(formatElapsedForSpeech(0)).toBe('0 seconds');
  });

  it('formats countdown durations using ceil seconds', () => {
    expect(formatCountdown(90_000)).toBe('00:01:30');
    expect(formatCountdown(89_100)).toBe('00:01:30');
    expect(formatCountdown(89_000)).toBe('00:01:29');
    expect(formatCountdown(1)).toBe('00:00:01');
    expect(formatCountdown(0)).toBe('00:00:00');
  });

  it('formats preset labels concisely', () => {
    expect(formatPresetLabel(0)).toBe('Off');
    expect(formatPresetLabel(45)).toBe('45s');
    expect(formatPresetLabel(90)).toBe('1m 30s');
    expect(formatPresetLabel(120)).toBe('2m');
  });
});
