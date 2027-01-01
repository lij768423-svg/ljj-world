// Is this line fast enough to download ahead of what the visitor asks for?
//
// navigator.connection only exists in Chromium, and there it rounds: a fast line with long round trips reads as "3g".
// So the speed comes from what the page has already downloaded, which every browser can tell, iPhones included.

// The server page fetches 12.7 MB of models ahead. At 4 Mbps that takes about 25 seconds, roughly as long as somebody
// looks at the overview before opening a part. Below that the download is still running when they do, and holds it up.
const FAST_MBPS = 4;
const WINDOW_MS = 500;
// Less than this in a window says more about round trips than about the line.
const ENOUGH_BYTES = 30_000;

type Timing = Pick<PerformanceResourceTiming, "responseStart" | "responseEnd" | "encodedBodySize" | "transferSize">;
type Connection = { saveData?: boolean; effectiveType?: string };

/** The best half second of these downloads in Mbps, or null when they are too few or came from the cache. */
export function measuredMbps(timings: Timing[]): number | null {
  // A cached file reports no transfer, a revalidated one only its headers.
  const downloads = timings.filter((entry) => entry.encodedBodySize > 0 && entry.transferSize >= entry.encodedBodySize / 2 && entry.responseEnd > 0);
  const windows = new Map<number, { bytes: number; from: number; to: number }>();
  for (const { responseStart, responseEnd, encodedBodySize } of downloads) {
    const length = Math.max(1, responseEnd - responseStart);
    for (let index = Math.floor(responseStart / WINDOW_MS); index * WINDOW_MS < responseStart + length; index += 1) {
      const from = Math.max(responseStart, index * WINDOW_MS);
      const to = Math.min(responseStart + length, (index + 1) * WINDOW_MS);
      const window = windows.get(index) ?? { bytes: 0, from, to };
      window.bytes += encodedBodySize * (to - from) / length;
      window.from = Math.min(window.from, from);
      window.to = Math.max(window.to, to);
      windows.set(index, window);
    }
  }
  let best: number | null = null;
  for (const { bytes, from, to } of windows.values()) {
    if (bytes < ENOUGH_BYTES) continue;
    // Files that arrive in one burst were on their way for longer than the burst took.
    best = Math.max(best ?? 0, bytes * 8 / Math.max(50, to - from) / 1000);
  }
  return best;
}

/** What the browser says decides when the visitor saves data or is on 2G; otherwise the measurement does. Null: no telling. */
export function isFastLine(timings: Timing[], connection?: Connection): boolean | null {
  if (connection?.saveData || /^(slow-)?2g$/.test(connection?.effectiveType ?? "")) return false;
  const measured = measuredMbps(timings);
  return measured === null ? null : measured >= FAST_MBPS;
}

function lineNow() {
  const timings = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
  return isFastLine(timings, (navigator as Navigator & { connection?: Connection }).connection);
}

export function mayFetchAhead() {
  return lineNow() === true;
}

let trial: Promise<boolean> | null = null;

/**
 * Runs `fetchAhead` if the line is fast. When the whole page came from the cache there is nothing to go by, so first
 * download some of the files it is about, one at a time, until one tells. Only cached ones? Then there is nothing to save.
 */
export function onFastLine(files: string[], fetchAhead: () => void) {
  const known = lineNow();
  if (known !== null) {
    if (known) fetchAhead();
    return;
  }
  trial ??= (async () => {
    for (const file of files) {
      await fetch(file).then((response) => response.blob()).catch(() => undefined);
      // The timing is written down a moment after the file is there.
      await new Promise((resolve) => window.setTimeout(resolve, 30));
      const fast = lineNow();
      if (fast !== null) return fast;
    }
    return true;
  })().finally(() => { trial = null; });
  void trial.then((fast) => { if (fast) fetchAhead(); });
}
