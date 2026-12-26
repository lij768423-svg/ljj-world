// What the /open-source page shows, worked out from the snapshot that scripts/snapshot-github.mjs takes
// at release time. Every number on the page comes from here; edit the copy around them, not the numbers.
import snapshot from "./githubSnapshot.json" with { type: "json" };

export type AcceptedPull = {
  repository: string;
  number: number;
  title: string;
  url: string;
  /** "2026-08-04", in UTC as GitHub reports it: the merge, or the close of one that shipped in a release. */
  date: string;
  /** The version that shipped it, when the maintainer closed it instead of merging. */
  release: string | null;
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

const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86_400_000;
const decades = (lines: number) => Math.log10(1 + lines);

const accepted = snapshot.pullRequests.map(({ acceptedAt, ...pull }) => ({ ...pull, date: acceptedAt.slice(0, 10) }));
const columns: number[] = [];
accepted.forEach(({ date }, index) => {
  if (index === 0) columns.push(0.5);
  else columns.push(columns[index - 1] + 1 + GAP_PER_ROOT_DAY * Math.sqrt(dayNumber(date) - dayNumber(accepted[index - 1].date)));
});
const width = columns[columns.length - 1] + 0.5;

/** Oldest first. */
export const pulls: AcceptedPull[] = accepted.map((pull, index) => ({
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

export const rail = {
  /** One column's share of the rail's width. */
  step: 1 / width,
  up: Math.max(...pulls.map(({ up }) => up)),
  down: Math.max(...pulls.map(({ down }) => down)),
  days,
  months: firstOf(({ date }) => date.slice(0, 7)).map(({ date }) => ({ label: date.slice(0, 7).replace("-", "."), ...span((pull) => pull.date.startsWith(date.slice(0, 7))) })),
  breaks: days.slice(1).flatMap((day, index) => (
    dayNumber(day.date) - dayNumber(days[index].date) > BREAK_AFTER_DAYS ? [(days[index].to + day.from) / 2] : []
  )),
};

/** The repositories the pull requests went into, the best known first. */
export const lanes = snapshot.repositories
  .map((repository) => ({
    ...repository,
    url: `https://github.com/${repository.name}`,
    // Newest first, the order a reader without the drawing wants.
    pulls: pulls.filter((pull) => pull.repository === repository.name).reverse(),
  }))
  .sort((first, second) => second.stars - first.stars || second.pulls.length - first.pulls.length);

export const github = {
  capturedAt: snapshot.capturedAt,
  repositoriesUrl: `https://github.com/${snapshot.user}?tab=repositories`,
  ownStars: snapshot.own.totalStars,
  /** Most stars first. */
  ownRepositories: snapshot.own.repositories,
};

export const formatCount = (value: number) => value.toLocaleString("en-US");
export const formatDate = (date: string) => date.replaceAll("-", ".");
