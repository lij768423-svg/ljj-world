// Refreshes src/data/githubSnapshot.json, everything the /open-source page shows: pull requests of
// mine that other people's public repositories accepted, those repositories' stars, and my own public
// repositories. Visitors read this file and never call GitHub.
//
// Accepted means merged, or taken in: some maintainers put the code into the project themselves and close
// the pull request, which GitHub shows as closed. One of those counts only on evidence from the project:
//   - a maintainer's comment on it names a release, and that release's notes list its number; or
//   - a commit on the project's default branch refers to it and has me among its authors. A commit that
//     came through another merged pull request does not count, because that one is already in the list.
//
//   npm run snapshot:github              # through the logged-in GitHub CLI (`gh auth login`)
//   npm run snapshot:github -- --dry-run # print what would change, write nothing
//   npm run snapshot:github -- --output /tmp/github.json # write there instead, dated today even if unchanged
//   GITHUB_USER=other npm run snapshot:github
//
// It reads only, and only public data: both queries ask for public repositories, and anything GitHub
// still marks as private is dropped before it can reach the file. The release script runs this before
// every build; if GitHub or `gh` is unavailable the committed snapshot stays as it is. Between releases
// scripts/publish-github-data.mjs runs it once a day for the live site.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { checkPublicUrls, collectPages, mentionsPull, pullKey, releaseTags } from "./github-snapshot-data.mjs";

const root = path.resolve(import.meta.dirname, "..");
const outputFlag = process.argv.indexOf("--output");
const elsewhereFile = outputFlag === -1 ? null : process.argv[outputFlag + 1];
if (outputFlag !== -1 && !elsewhereFile) throw new Error("snapshot: --output needs a file name");
const output = elsewhereFile ? path.resolve(elsewhereFile) : path.join(root, "src", "data", "githubSnapshot.json");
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
        timelineItems(last: 50, itemTypes: [REFERENCED_EVENT]) {
          nodes { ... on ReferencedEvent { commit {
            oid abbreviatedOid repository { nameWithOwner }
            authors(first: 10) { nodes { user { login } } }
            associatedPullRequests(first: 5) { nodes { number merged repository { nameWithOwner } } }
          } } }
        }
        repository { nameWithOwner isPrivate stargazerCount owner { login } parent { nameWithOwner isPrivate } }
      }
    }
  }
}`;
const releaseQuery = `query($owner: String!, $name: String!, $tag: String!) {
  repository(owner: $owner, name: $name) { release(tagName: $tag) { description } }
}`;
const landedQuery = `query($owner: String!, $name: String!, $oid: String!) {
  repository(owner: $owner, name: $name) { defaultBranchRef { compare(headRef: $oid) { status } } }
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

// Being behind the default branch, or its tip, means the commit is on it and not on a side branch.
const isOnDefaultBranch = ({ nameWithOwner }, oid) => {
  const [owner, name] = nameWithOwner.split("/");
  return ["BEHIND", "IDENTICAL"].includes(graphql(landedQuery, { owner, name, oid }).repository?.defaultBranchRef?.compare?.status);
};
const commitOf = ({ repository, number, timelineItems }) => timelineItems.nodes
  .map(({ commit }) => commit)
  .filter((commit) => commit?.repository.nameWithOwner === repository.nameWithOwner
    && commit.authors.nodes.some((author) => author.user?.login === user)
    && !commit.associatedPullRequests.nodes.some((other) => other.merged && other.number !== number && other.repository.nameWithOwner === repository.nameWithOwner))
  .find(({ oid }) => isOnDefaultBranch(repository, oid))?.abbreviatedOid ?? null;

const merged = elsewhere("is:merged").map((pull) => ({ ...pull, acceptedAt: pull.mergedAt, release: null, commit: null }));
const closed = elsewhere("is:closed is:unmerged");
// A PR may change state between the two requests. Never count it in both groups.
const pulls = [...merged, ...closed];
checkPublicUrls(pulls);
if (new Set(pulls.map(pullKey)).size !== pulls.length) throw new Error("snapshot: inconsistent pull request states");
const takenIn = closed.map((pull) => {
  const release = releaseOf(pull);
  return { ...pull, acceptedAt: pull.closedAt, release, commit: release ? null : commitOf(pull) };
}).filter(({ release, commit }) => release || commit);
const accepted = [...merged, ...takenIn]
  .sort((first, second) => byName(first.acceptedAt, second.acceptedAt) || byName(first.url, second.url));
const owned = all(ownRepositoryQuery, { user }, (data) => data.user.repositories, "totalCount", (repo) => repo.name?.toLowerCase())
  .filter((repository) => !repository.isPrivate)
  .sort((first, second) => second.stargazerCount - first.stargazerCount || byName(first.name, second.name));

checkPublicUrls(owned);

const snapshot = {
  capturedAt: new Date().toISOString().slice(0, 10),
  user,
  // Oldest first. release and commit are null for a merged pull request. For one that was closed, release is
  // the version that shipped it, or else commit is where the code landed.
  pullRequests: accepted.map(({ repository, number, title, url, acceptedAt, release, commit, additions, deletions }) => ({
    repository: repository.nameWithOwner, number, title, url, acceptedAt, release, commit, additions, deletions,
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
const summary = `${merged.length} merged and ${takenIn.length} taken-in pull requests in ${snapshot.repositories.length} repositories, ${snapshot.own.totalStars} stars on ${snapshot.own.repositories.length} own repositories`;
if (!elsewhereFile && previous && JSON.stringify(next) === JSON.stringify(before)) {
  console.log(`snapshot: unchanged since ${previous.capturedAt}`);
} else if (dryRun) {
  console.log(`snapshot (dry run, not written): ${summary}`);
} else {
  writeFileSync(output, `${JSON.stringify(snapshot, null, 2)}\n`);
  console.log(`snapshot: wrote ${path.relative(root, output)} (${summary})`);
}
