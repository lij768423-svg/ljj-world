// Refreshes src/data/githubSnapshot.json, everything the /open-source page shows: pull requests of
// mine that other people's public repositories accepted, those repositories' stars, and my own public
// repositories. Visitors read this file and never call GitHub.
//
// Accepted means merged, or shipped: some maintainers take the code into a release and close the pull
// request, which GitHub shows as closed. One of those counts only when a maintainer's comment on it names
// a release and that release's notes list its number.
//
//   npm run snapshot:github              # through the logged-in GitHub CLI (`gh auth login`)
//   npm run snapshot:github -- --dry-run # print what would change, write nothing
//   GITHUB_USER=other npm run snapshot:github
//
// It reads only, and only public data: both queries ask for public repositories, and anything GitHub
// still marks as private is dropped before it can reach the file. The release script runs this before
// every build; if GitHub or `gh` is unavailable the committed snapshot stays as it is.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { checkPublicUrls, collectPages, mentionsPull, pullKey, releaseTags } from "./github-snapshot-data.mjs";

const root = path.resolve(import.meta.dirname, "..");
const output = path.join(root, "src", "data", "githubSnapshot.json");
const user = process.env.GITHUB_USER ?? "lij768423-svg";
const dryRun = process.argv.includes("--dry-run");
// One readable line instead of a stack trace: a release shows it above its own warning.
process.on("uncaughtException", (error) => {
  console.error(error.message);
  process.exit(1);
});

const pullRequestQuery = `query($search: String!, $cursor: String) {
  search(query: $search, type: ISSUE, first: 100, after: $cursor) {
    issueCount
    pageInfo { hasNextPage endCursor }
    nodes {
      ... on PullRequest {
        number title url mergedAt closedAt additions deletions
        comments(last: 20) { nodes { authorAssociation body } }
        repository { nameWithOwner isPrivate stargazerCount owner { login } parent { nameWithOwner isPrivate } }
      }
    }
  }
}`;
const releaseQuery = `query($owner: String!, $name: String!, $tag: String!) {
  repository(owner: $owner, name: $name) { release(tagName: $tag) { description } }
}`;
const ownRepositoryQuery = `query($user: String!, $cursor: String) {
  user(login: $user) {
    repositories(first: 100, after: $cursor, privacy: PUBLIC, isFork: false, ownerAffiliations: OWNER) {
      totalCount
      pageInfo { hasNextPage endCursor }
      nodes { name url isPrivate stargazerCount pushedAt primaryLanguage { name } }
    }
  }
}`;

function graphql(query, variables) {
  const fields = Object.entries(variables).flatMap(([name, value]) => (value === null ? [] : ["-f", `${name}=${value}`]));
  // The proxy on home-serve sometimes drops a TLS handshake, so a failed request gets two more tries.
  for (let attempt = 1; ; attempt += 1) {
    try {
      const reply = execFileSync("gh", ["api", "graphql", "-f", `query=${query}`, ...fields], { encoding: "utf8", timeout: 30_000, stdio: ["ignore", "pipe", "pipe"] });
      const { data, errors } = JSON.parse(reply);
      if (!data || errors?.length) throw new Error("GitHub returned a partial result");
      return data;
    } catch (error) {
      if (error.code === "ENOENT") throw new Error("snapshot: the GitHub CLI (gh) is not installed or not on PATH");
      if (attempt === 3) throw new Error(`snapshot: GitHub request failed: ${error.stderr?.trim() || error.message}`);
    }
  }
}

function all(query, variables, connection, total, identity) {
  return collectPages((cursor) => connection(graphql(query, { ...variables, cursor })), total, identity);
}

const byName = (first, second) => (first < second ? -1 : first > second ? 1 : 0);
const elsewhere = (state) => all(pullRequestQuery, { search: `author:${user} is:pr ${state} is:public -user:${user}` }, (data) => data.search, "issueCount", pullKey)
  .filter(({ repository }) => repository && !repository.isPrivate && repository.owner.login !== user);

const notes = new Map();
function releaseNotes(repository, tag) {
  const key = `${repository.nameWithOwner}@${tag}`;
  if (!notes.has(key)) {
    const [owner, name] = repository.nameWithOwner.split("/");
    notes.set(key, graphql(releaseQuery, { owner, name, tag }).repository?.release?.description ?? "");
  }
  return notes.get(key);
}
// "v1.2.3+" in a comment means "that version or later", not the release a change went into.
const releaseOf = ({ repository, number, comments }) => comments.nodes
  .filter(({ authorAssociation }) => ["OWNER", "MEMBER", "COLLABORATOR"].includes(authorAssociation))
  .flatMap(({ body }) => releaseTags(body))
  .find((tag) => mentionsPull(releaseNotes(repository, tag), repository.nameWithOwner, number)) ?? null;

const merged = elsewhere("is:merged").map((pull) => ({ ...pull, acceptedAt: pull.mergedAt, release: null }));
const closed = elsewhere("is:closed is:unmerged");
// A PR may change state between the two requests. Never count it in both groups.
const pulls = [...merged, ...closed];
checkPublicUrls(pulls);
if (new Set(pulls.map(pullKey)).size !== pulls.length) throw new Error("snapshot: inconsistent pull request states");
const shipped = closed.map((pull) => ({ ...pull, acceptedAt: pull.closedAt, release: releaseOf(pull) })).filter(({ release }) => release);
const accepted = [...merged, ...shipped]
  .sort((first, second) => byName(first.acceptedAt, second.acceptedAt) || byName(first.url, second.url));
const owned = all(ownRepositoryQuery, { user }, (data) => data.user.repositories, "totalCount", (repo) => repo.name?.toLowerCase())
  .filter((repository) => !repository.isPrivate)
  .sort((first, second) => second.stargazerCount - first.stargazerCount || byName(first.name, second.name));

checkPublicUrls(owned);

const snapshot = {
  capturedAt: new Date().toISOString().slice(0, 10),
  user,
  // Oldest first. release is null for a merged pull request, otherwise the version that shipped it.
  pullRequests: accepted.map(({ repository, number, title, url, acceptedAt, release, additions, deletions }) => ({
    repository: repository.nameWithOwner, number, title, url, acceptedAt, release, additions, deletions,
  })),
  // forkOf names the project a fork came from. A pull request merged into the fork is not in that project.
  repositories: [...new Map(accepted.map(({ repository }) => [repository.nameWithOwner, {
    name: repository.nameWithOwner,
    stars: repository.stargazerCount,
    forkOf: repository.parent && !repository.parent.isPrivate ? repository.parent.nameWithOwner : null,
  }])).values()].sort((first, second) => byName(first.name, second.name)),
  own: {
    totalStars: owned.reduce((sum, repository) => sum + repository.stargazerCount, 0),
    repositories: owned.map(({ name, url, stargazerCount, primaryLanguage, pushedAt }) => ({
      name, url, stars: stargazerCount, language: primaryLanguage?.name ?? null, pushedAt: pushedAt.slice(0, 10),
    })),
  },
};

if (!snapshot.pullRequests.length || !snapshot.own.repositories.length || snapshot.pullRequests.some(({ acceptedAt }) => !acceptedAt)) {
  throw new Error(`snapshot looks wrong, not writing it: ${snapshot.pullRequests.length} pull requests, ${snapshot.own.repositories.length} own repositories`);
}

const previous = (() => {
  try {
    return JSON.parse(readFileSync(output, "utf8"));
  } catch {
    return null;
  }
})();
// Only the date changed: keep the file as it is so a release does not commit noise.
const { capturedAt: _new, ...next } = snapshot;
const { capturedAt: _old, ...before } = previous ?? {};
const summary = `${merged.length} merged and ${shipped.length} shipped pull requests in ${snapshot.repositories.length} repositories, ${snapshot.own.totalStars} stars on ${snapshot.own.repositories.length} own repositories`;
if (previous && JSON.stringify(next) === JSON.stringify(before)) {
  console.log(`snapshot: unchanged since ${previous.capturedAt}`);
} else if (dryRun) {
  console.log(`snapshot (dry run, not written): ${summary}`);
} else {
  writeFileSync(output, `${JSON.stringify(snapshot, null, 2)}\n`);
  console.log(`snapshot: wrote src/data/githubSnapshot.json (${summary})`);
}
