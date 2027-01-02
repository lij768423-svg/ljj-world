// What the site says about my GitHub work, worked out from a snapshot by scripts/snapshot-github.mjs. The build
// carries the one taken at release time; src/lib/liveGitHub.ts swaps in the newer one the site gets every day. Every number
// on the pages comes from here; edit the copy around them, not the numbers.
import builtInSnapshot from "./githubSnapshot.json" with { type: "json" };

type Snapshot = {
  capturedAt: string;
  // updatedAt, takenIn and includedIn came later (2026-12-31); a file from before still reads.
  updatedAt?: string;
  user: string;
  pullRequests: Array<{ repository: string; number: number; title: string; url: string; acceptedAt: string; takenIn?: boolean; release: string | null; commit: string | null; includedIn?: string | null; additions: number; deletions: number }>;
  // id is GitHub's own number for the repository and outlives a rename. Files from before 2027-01-01 have none, and
  // none before 2027-01-02 say what is archived.
  repositories: Array<{ id?: number; name: string; stars: number; forkOf: string | null; archived?: boolean }>;
  own: { totalStars: number; repositories: Array<{ name: string; url: string; stars: number; language: string | null; pushedAt: string }> };
};

// Where the work on an archived project went on, by GitHub's id for the archived one. Written by hand, since GitHub has no
// field for it; docs/open-source-data.md has the steps. It shows only while GitHub says that the project is archived.
const movedTo = new Map([
  [1426637174, "Tundra"], // alesha-pro/Strata, to alesha-pro/Tundra
]);

export type AcceptedPull = {
  repository: string;
  number: number;
  title: string;
  url: string;
  /** "2026-08-04", in UTC as GitHub reports it: the merge, or the close of one that was taken in. */
  date: string;
  /** The maintainer took the code in and closed it instead of merging. */
  takenIn: boolean;
  /** The first version that has it. Null when there is none or it could not be verified. */
  version: string | null;
  /** The commit it landed as, when it was taken in without a version being known. */
  commit: string | null;
  additions: number;
  deletions: number;
  /** Which stretch of the time rail it is on, 0 for the newest, and its place there, 0 to 1. */
  stretch: number;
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

// A rail holds this many pull requests; more would leave columns too narrow to point at. Older ones get a rail of their own.
const RAIL_COLUMNS = 50;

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

type Placed = { date: string; x: number };

/** Gives every item (oldest first) its column on one rail, and works out the axis under it. */
function layOut<T extends { date: string }>(items: T[]) {
  const columns: number[] = [];
  items.forEach(({ date }, index) => {
    if (index === 0) columns.push(0.5);
    else columns.push(columns[index - 1] + 1 + GAP_PER_ROOT_DAY * Math.sqrt(dayNumber(date) - dayNumber(items[index - 1].date)));
  });
  const width = columns[columns.length - 1] + 0.5;
  const placed = items.map((item, index) => ({ ...item, x: columns[index] / width }));

  const firstOf = (key: (item: Placed) => string) => placed.filter((item, index) => index === 0 || key(item) !== key(placed[index - 1]));
  const span = (match: (item: Placed) => boolean) => {
    const xs = placed.filter(match).map(({ x }) => x);
    return { from: xs[0], to: xs[xs.length - 1] };
  };
  const days = firstOf(({ date }) => date).map(({ date }) => ({ date, label: date.slice(8), ...span((item) => item.date === date) }));
  const labelled = new Set(spaced(days, DAY_LABEL, ({ from, to }) => (from + to) / 2));
  const months = firstOf(({ date }) => date.slice(0, 7)).map(({ date }) => ({ label: date.slice(0, 7).replace("-", "."), ...span((item) => item.date.startsWith(date.slice(0, 7))) }));

  return {
    placed,
    axis: {
      /** One column's share of the rail's width. */
      step: 1 / width,
      // Every day keeps its bracket.
      days: days.map((day) => (labelled.has(day) ? day : { ...day, label: "" })),
      // The last label is pulled in from the rail's end, so it is measured from where it is drawn.
      months: spaced(months, MONTH_LABEL, ({ from }) => Math.min(from, 1 - MONTH_LABEL)),
      breaks: days.slice(1).flatMap((day, index) => (
        dayNumber(day.date) - dayNumber(days[index].date) > BREAK_AFTER_DAYS ? [(days[index].to + day.from) / 2] : []
      )),
    },
  };
}

function describe(snapshot: Snapshot) {
  const accepted = snapshot.pullRequests.map(({ acceptedAt, takenIn, release, includedIn, ...pull }) => ({
    ...pull,
    date: acceptedAt.slice(0, 10),
    takenIn: takenIn ?? Boolean(release || pull.commit),
    version: release ?? includedIn ?? null,
    up: decades(pull.additions),
    down: decades(pull.deletions),
  }));

  // The newest rail is always full; the oldest one holds the rest.
  const stretches = [];
  for (let end = accepted.length; end > 0; end -= RAIL_COLUMNS) stretches.push(layOut(accepted.slice(Math.max(0, end - RAIL_COLUMNS), end)));
  // Oldest first.
  const pulls: AcceptedPull[] = stretches.flatMap(({ placed }, stretch) => placed.map((pull) => ({ ...pull, stretch })).reverse()).reverse();
  const rail = {
    /** Newest first. One scale for all of them. */
    stretches: stretches.map(({ axis }) => axis),
    up: Math.max(...pulls.map(({ up }) => up)),
    down: Math.max(...pulls.map(({ down }) => down)),
  };

  // The repositories the pull requests went into, the best known first.
  const lanes = snapshot.repositories
    .map((repository) => ({
      ...repository,
      url: `https://github.com/${repository.name}`,
      /** The project that an archived one went on as. Null when it is not archived, or that is not known. */
      movedTo: (repository.archived && repository.id !== undefined && movedTo.get(repository.id)) || null,
      // Newest first, the order a reader without the drawing wants.
      pulls: pulls.filter((pull) => pull.repository === repository.name).reverse(),
    }))
    .sort((first, second) => second.stars - first.stars || second.pulls.length - first.pulls.length);

  const takenIn = pulls.filter((pull) => pull.takenIn).length;
  const updatedAt = snapshot.updatedAt ?? snapshot.capturedAt;
  const monthBefore = new Date(Date.parse(updatedAt) - 30 * 86_400_000).toISOString().slice(0, 10);
  const lately = pulls.filter(({ date }) => date >= monthBefore);

  return {
    pulls,
    /** How many of them were taken in by the maintainers and closed, not merged. */
    takenIn,
    /** The numbers other pages quote. Take them from here, so every page says the same. */
    totals: {
      pulls: pulls.length,
      merged: pulls.length - takenIn,
      takenIn,
      repositories: lanes.length,
      ownStars: snapshot.own.totalStars,
      /** In the 30 days before the snapshot. */
      lately: { pulls: lately.length, repositories: new Set(lately.map(({ repository }) => repository)).size },
    },
    rail,
    lanes,
    /** When GitHub was last read: an ISO time, or only the day in an old file. */
    updatedAt,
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

/** "2026-12-31 04:40" where the reader is. The prerendered page has no reader yet and says UTC. */
export function formatMoment(moment: string) {
  if (!moment.includes("T")) return moment;
  if (typeof document === "undefined") return `${moment.slice(0, 16).replace("T", " ")} UTC`;
  const time = new Date(moment);
  const two = (value: number) => String(value).padStart(2, "0");
  return `${time.getFullYear()}-${two(time.getMonth() + 1)}-${two(time.getDate())} ${two(time.getHours())}:${two(time.getMinutes())}`;
}

const isDate = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value) && !Number.isNaN(Date.parse(value));
const isGitHubUrl = (value: unknown) => typeof value === "string" && value.startsWith("https://github.com/");
const isWord = (value: unknown) => typeof value === "string" && value.length > 0;
const isWordOrNull = (value: unknown) => value === null || isWord(value);

/** Reads a snapshot from outside the build. Null when it is damaged or older than the built-in one. */
export function readSnapshot(value: unknown): GitHubData | null {
  try {
    const snapshot = value as Snapshot;
    const names = new Set(snapshot.repositories.map(({ name }) => name));
    // Two files from one day are told apart by the time, where both have it.
    const older = snapshot.updatedAt ? Date.parse(snapshot.updatedAt) < Date.parse(builtInSnapshot.updatedAt) : snapshot.capturedAt < builtInSnapshot.capturedAt;
    const sound = isDate(snapshot.capturedAt) && (snapshot.updatedAt === undefined || isDate(snapshot.updatedAt)) && !older
      && snapshot.user === builtInSnapshot.user
      && snapshot.pullRequests.length > 0
      && snapshot.pullRequests.every((pull) => names.has(pull.repository) && isGitHubUrl(pull.url) && isWord(pull.title) && isDate(pull.acceptedAt)
        && isWordOrNull(pull.release) && isWordOrNull(pull.commit)
        && isWordOrNull(pull.includedIn ?? null) && [undefined, true, false].includes(pull.takenIn) && [pull.number, pull.additions, pull.deletions].every(Number.isFinite))
      && snapshot.repositories.every(({ id, name, stars, forkOf, archived }) => (id === undefined || Number.isSafeInteger(id)) && /^[^/]+\/[^/]+$/.test(name) && Number.isFinite(stars) && isWordOrNull(forkOf) && [undefined, true, false].includes(archived))
      && Number.isFinite(snapshot.own.totalStars) && snapshot.own.repositories.length > 0
      && snapshot.own.repositories.every(({ name, url, stars, language, pushedAt }) => isWord(name) && isGitHubUrl(url) && Number.isFinite(stars) && isWordOrNull(language) && isDate(pushedAt));
    return sound ? describe(snapshot) : null;
  } catch {
    return null;
  }
}
