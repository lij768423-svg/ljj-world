// What the site says about my GitHub work, worked out from a snapshot by scripts/snapshot-github.mjs. The build
// carries the one taken at release time; src/lib/liveGitHub.ts swaps in the newer one the site gets every day. Every number
// on the pages comes from here; edit the copy around them, not the numbers.
import builtInSnapshot from "./githubSnapshot.json" with { type: "json" };

type Snapshot = {
  capturedAt: string;
  user: string;
  pullRequests: Array<{ repository: string; number: number; title: string; url: string; acceptedAt: string; release: string | null; commit: string | null; additions: number; deletions: number }>;
  repositories: Array<{ name: string; stars: number; forkOf: string | null }>;
  own: { totalStars: number; repositories: Array<{ name: string; url: string; stars: number; language: string | null; pushedAt: string }> };
};

export type AcceptedPull = {
  repository: string;
  number: number;
  title: string;
  url: string;
  /** "2026-08-04", in UTC as GitHub reports it: the merge, or the close of one that shipped in a release. */
  date: string;
  /** The version that shipped it, when the maintainer took the code in and closed it instead of merging. */
  release: string | null;
  /** The commit it landed as, when it was closed like that without a release being named. */
  commit: string | null;
  additions: number;
  deletions: number;
  /** Place on the time rail, 0 to 1. */
  x: number;
  /** Length of its line above and below the lane's baseline, on one log scale (decades of lines). */
  up: number;
  down: number;
};

// Each pull request has a column of its own on the rail, so none hides another from the same day. Days in
// between add width by their square root: a quiet month still reads as a gap without emptying the drawing.
const GAP_PER_ROOT_DAY = 0.4;
// Beyond this many days the axis shows a break mark.
const BREAK_AFTER_DAYS = 14;

// The room a label on the axis needs, as a share of the narrowest rail (about 610px in a 981px window). The rail gets
// denser as pull requests come in; a label that would run into the one before it is left out.
const DAY_LABEL = 0.024;
const MONTH_LABEL = 0.07;
const spaced = <T,>(items: T[], room: number, place: (item: T) => number) => {
  let previous = -Infinity;
  return items.filter((item) => {
    if (place(item) - previous < room) return false;
    previous = place(item);
    return true;
  });
};

const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86_400_000;
const decades = (lines: number) => Math.log10(1 + lines);

function describe(snapshot: Snapshot) {
  const accepted = snapshot.pullRequests.map(({ acceptedAt, ...pull }) => ({ ...pull, date: acceptedAt.slice(0, 10) }));
  const columns: number[] = [];
  accepted.forEach(({ date }, index) => {
    if (index === 0) columns.push(0.5);
    else columns.push(columns[index - 1] + 1 + GAP_PER_ROOT_DAY * Math.sqrt(dayNumber(date) - dayNumber(accepted[index - 1].date)));
  });
  const width = columns[columns.length - 1] + 0.5;

  // Oldest first.
  const pulls: AcceptedPull[] = accepted.map((pull, index) => ({
    ...pull,
    x: columns[index] / width,
    up: decades(pull.additions),
    down: decades(pull.deletions),
  }));

  const firstOf = (key: (pull: AcceptedPull) => string) => pulls.filter((pull, index) => index === 0 || key(pull) !== key(pulls[index - 1]));
  const span = (match: (pull: AcceptedPull) => boolean) => {
    const xs = pulls.filter(match).map(({ x }) => x);
    return { from: xs[0], to: xs[xs.length - 1] };
  };
  const days = firstOf(({ date }) => date).map(({ date }) => ({ date, label: date.slice(8), ...span((pull) => pull.date === date) }));

  const labelled = new Set(spaced(days, DAY_LABEL, ({ from, to }) => (from + to) / 2));
  const months = firstOf(({ date }) => date.slice(0, 7)).map(({ date }) => ({ label: date.slice(0, 7).replace("-", "."), ...span((pull) => pull.date.startsWith(date.slice(0, 7))) }));

  const rail = {
    /** One column's share of the rail's width. */
    step: 1 / width,
    up: Math.max(...pulls.map(({ up }) => up)),
    down: Math.max(...pulls.map(({ down }) => down)),
    // Every day keeps its bracket.
    days: days.map((day) => (labelled.has(day) ? day : { ...day, label: "" })),
    months: spaced(months, MONTH_LABEL, ({ from }) => from),
    breaks: days.slice(1).flatMap((day, index) => (
      dayNumber(day.date) - dayNumber(days[index].date) > BREAK_AFTER_DAYS ? [(days[index].to + day.from) / 2] : []
    )),
  };

  // The repositories the pull requests went into, the best known first.
  const lanes = snapshot.repositories
    .map((repository) => ({
      ...repository,
      url: `https://github.com/${repository.name}`,
      // Newest first, the order a reader without the drawing wants.
      pulls: pulls.filter((pull) => pull.repository === repository.name).reverse(),
    }))
    .sort((first, second) => second.stars - first.stars || second.pulls.length - first.pulls.length);

  return {
    pulls,
    /** How many of them were taken in by the maintainers and closed, not merged. */
    takenIn: pulls.filter(({ release, commit }) => release || commit).length,
    rail,
    lanes,
    capturedAt: snapshot.capturedAt,
    repositoriesUrl: `https://github.com/${snapshot.user}?tab=repositories`,
    ownStars: snapshot.own.totalStars,
    /** Most stars first. */
    ownRepositories: snapshot.own.repositories,
  };
}

export type GitHubData = ReturnType<typeof describe>;
export const builtInGitHub = describe(builtInSnapshot);

export const formatCount = (value: number) => value.toLocaleString("en-US");
export const formatDate = (date: string) => date.replaceAll("-", ".");

const isDate = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value) && !Number.isNaN(Date.parse(value));
const isGitHubUrl = (value: unknown) => typeof value === "string" && value.startsWith("https://github.com/");
const isWord = (value: unknown) => typeof value === "string" && value.length > 0;
const isWordOrNull = (value: unknown) => value === null || isWord(value);

/** Reads a snapshot from outside the build. Null when it is damaged or older than the built-in one. */
export function readSnapshot(value: unknown): GitHubData | null {
  try {
    const snapshot = value as Snapshot;
    const names = new Set(snapshot.repositories.map(({ name }) => name));
    const sound = isDate(snapshot.capturedAt) && snapshot.capturedAt >= builtInSnapshot.capturedAt
      && snapshot.user === builtInSnapshot.user
      && snapshot.pullRequests.length > 0
      && snapshot.pullRequests.every((pull) => names.has(pull.repository) && isGitHubUrl(pull.url) && isWord(pull.title) && isDate(pull.acceptedAt)
        && isWordOrNull(pull.release) && isWordOrNull(pull.commit) && [pull.number, pull.additions, pull.deletions].every(Number.isFinite))
      && snapshot.repositories.every(({ name, stars, forkOf }) => /^[^/]+\/[^/]+$/.test(name) && Number.isFinite(stars) && isWordOrNull(forkOf))
      && Number.isFinite(snapshot.own.totalStars) && snapshot.own.repositories.length > 0
      && snapshot.own.repositories.every(({ name, url, stars, language, pushedAt }) => isWord(name) && isGitHubUrl(url) && Number.isFinite(stars) && isWordOrNull(language) && isDate(pushedAt));
    return sound ? describe(snapshot) : null;
  } catch {
    return null;
  }
}
