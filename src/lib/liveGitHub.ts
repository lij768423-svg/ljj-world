// The newest GitHub numbers. scripts/publish-github-data.mjs replaces /data/github.json on the live site once a day,
// without a release; until it has been read, or when it cannot be, the pages show the snapshot from the build.
import { useSyncExternalStore } from "react";
import { builtInGitHub, readSnapshot } from "../data/github";

// A page waits this long for the file, so its numbers do not change under the reader. A later answer still counts.
const PATIENCE_MS = 500;

let current = builtInGitHub;
let request: Promise<void> | undefined;
const listeners = new Set<() => void>();

function refresh() {
  // Plain options on purpose: they match the preload in the page's HTML (scripts/generate-seo.mjs), which is then reused.
  request ??= fetch("/data/github.json")
    .then((response) => (response.ok ? response.json() : null))
    .then((snapshot: unknown) => {
      const live = readSnapshot(snapshot);
      if (!live) return;
      current = live;
      listeners.forEach((listener) => listener());
    })
    .catch(() => undefined);
  return request;
}

/** Loads a page that shows GitHub numbers together with today's file. */
export async function withLiveGitHub<T>(page: Promise<T>): Promise<T> {
  if (typeof document === "undefined") return page; // prerendering
  const patience = new Promise((resolve) => window.setTimeout(resolve, PATIENCE_MS));
  const [module] = await Promise.all([page, Promise.race([refresh(), patience])]);
  return module;
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
export const useGitHub = () => useSyncExternalStore(subscribe, () => current, () => builtInGitHub);
