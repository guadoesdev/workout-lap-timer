interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
}

interface NavigatorWithWakeLock {
  wakeLock?: {
    request: (type: 'screen') => Promise<WakeLockSentinelLike>;
  };
}

let activeSentinel: WakeLockSentinelLike | null = null;

export async function acquireWakeLock(): Promise<void> {
  try {
    const nav = navigator as unknown as NavigatorWithWakeLock;
    if (!nav.wakeLock || (activeSentinel && !activeSentinel.released)) return;
    activeSentinel = await nav.wakeLock.request('screen');
  } catch {
    // Wake lock not supported or denied (e.g., low battery mode)
  }
}

export async function releaseWakeLock(): Promise<void> {
  try {
    if (activeSentinel && !activeSentinel.released) {
      await activeSentinel.release();
    }
  } catch {
    // Ignore release errors
  } finally {
    activeSentinel = null;
  }
}
