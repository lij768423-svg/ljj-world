// Refreshes src/data/githubSnapshot.json, everything the /open-source page shows: pull requests of
// mine that other people's public repositories accepted, those repositories' stars, and my own public
// repositories. Visitors read this file and never call GitHub. How it all fits together: docs/open-source-data.md.
//
// Accepted means merged, or taken in: some maintainers put the code into the project themselves and close
// the pull request, which GitHub shows as closed. One of those counts only when src/data/closedPulls.json, edited by
// hand, says so. For the others this script looks for evidence and lists what it finds, and leaves them out.
//
//   npm run snapshot:github              # through the logged-in GitHub CLI (`gh auth login`)
//   npm run snapshot:github -- --dry-run # print what would change, write nothing
//   npm run snapshot:github -- --output /tmp/github.json # write there instead, dated now even if unchanged
//   npm run snapshot:github -- --pending /tmp/pending.json # also write the list that waits for a decision
//   npm run snapshot:github -- --allow-removals # after checking that a pull request is really gone
//   GITHUB_USER=other npm run snapshot:github
//
// It reads only, and only public data: both queries ask for public repositories, and anything GitHub
// still marks as private is dropped before it can reach a file or the log. The release script runs this before
// every build; if GitHub or `gh` is unavailable, or the answer lost something, the committed snapshot stays as it is.
// Between releases scripts/publish-github-data.mjs runs it once a day for the live site.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { checkPublicUrls, collectPages, pullKey, readDecisions, suspiciousLosses, takenInEvidence } from "./github-snapshot-data.mjs";

const root = path.resolve(import.meta.dirname, "..");
const fileFlag = (name) => {
  const index = process.argv.indexOf(name);
  if (index === -1) return null;
  if (!process.argv[index + 1] || process.argv[index + 1].startsWith("--")) throw new Error(`snapshot: ${name} needs a file name`);
  return path.resolve(process.argv[index + 1]);
};
const committedFile = path.join(root, "src", "data", "githubSnapshot.json");
const elsewhereFile = fileFlag("--output");
const pendingFile = fileFlag("--pending");
const output = elsewhereFile ?? committedFile;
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
        mergeCommit { oid }
        comments(last: 30) { nodes { author { login } authorAssociation body url } }
        timelineItems(last: 50, itemTypes: [REFERENCED_EVENT]) {
          nodes { ... on ReferencedEvent { commit {
            oid abbreviatedOid messageHeadline repository { nameWithOwner }
            associatedPullRequests(first: 5) { nodes { number merged repository { nameWithOwner } } }
          } } }
        }
        repository { nameWithOwner isPrivate stargazerCount owner { login } parent { nameWithOwner isPrivate } }
      }
    }
  }
}`;
const releasesQuery = `query($owner: String!, $name: String!, $cursor: String) {
  repository(owner: $owner, name: $name) {
    releases(first: 100, after: $cursor, orderBy: { field: CREATED_AT, direction: DESC }) {
      totalCount
      pageInfo { hasNextPage endCursor }
      nodes { tagName publishedAt isDraft isPrerelease description }
    }
  }
}`;
const containsQuery = `query($owner: String!, $name: String!, $ref: String!, $oid: String!) {
  repository(owner: $owner, name: $name) { ref(qualifiedName: $ref) { compare(headRef: $oid) { status } } }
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
      const reply = execFileSync("gh", ["api", "graphql", "-f", `query=${query}`, ...fields], { encoding: "utf8", timeout: 30_000, maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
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

const ownerAndName = ({ nameWithOwner }) => {
  const [owner, name] = nameWithOwner.split("/");
  return { owner, name };
};
// Published releases of a project, oldest first.
const releaseLists = new Map();
function releasesOf(repository) {
  const key = repository.nameWithOwner;
  if (!releaseLists.has(key)) {
    releaseLists.set(key, all(releasesQuery, ownerAndName(repository), (data) => data.repository?.releases, "totalCount", (release) => release.tagName)
      .filter(({ isDraft, publishedAt }) => !isDraft && publishedAt)
      .map(({ tagName, publishedAt, isPrerelease, description }) => ({ tag: tagName, publishedAt, isPrerelease, notes: description ?? "" }))
      .sort((first, second) => byName(first.publishedAt, second.publishedAt)));
  }
  return releaseLists.get(key);
}

// The compared commit is behind the other side, or the same: it is part of that history.
const isPartOf = (comparison) => ["BEHIND", "IDENTICAL"].includes(comparison?.status);
const isOnDefaultBranch = (repository, oid) => isPartOf(graphql(landedQuery, { ...ownerAndName(repository), oid }).repository?.defaultBranchRef?.compare);
const commitsFor = ({ repository, number, timelineItems }) => timelineItems.nodes
  .map(({ commit }) => commit)
  // A commit that came through another merged pull request belongs to that one.
  .filter((commit) => commit?.repository.nameWithOwner === repository.nameWithOwner
    && !commit.associatedPullRequests.nodes.some((other) => other.merged && other.number !== number && other.repository.nameWithOwner === repository.nameWithOwner))
  .filter(({ oid }) => isOnDefaultBranch(repository, oid));

const readJson = (file) => {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
};
const committed = readJson(committedFile);
// The first full release whose tag contains the merge commit. That never changes once it is known, so a version from
// the committed snapshot is not looked up again. A project's next releases are enough to look at: when none of them
// has the commit, or GitHub cannot compare the two, the version stays empty.
const RELEASES_TO_TRY = 12;
const known = new Map((committed?.user === user ? committed.pullRequests : []).map(({ url, includedIn }) => [url, includedIn ?? null]));
function includedIn({ repository, mergedAt, mergeCommit, url }) {
  if (known.get(url)) return known.get(url);
  if (!mergeCommit?.oid) return null;
  const candidates = releasesOf(repository).filter(({ publishedAt, isPrerelease }) => publishedAt >= mergedAt && !isPrerelease).slice(0, RELEASES_TO_TRY);
  for (const { tag } of candidates) {
    try {
      if (isPartOf(graphql(containsQuery, { ...ownerAndName(repository), ref: `refs/tags/${tag}`, oid: mergeCommit.oid }).repository?.ref?.compare)) return tag;
    } catch (error) {
      console.warn(`snapshot: no version for ${url}: ${error.message}`);
      return null;
    }
  }
  return null;
}

const merged = elsewhere("is:merged");
const closed = elsewhere("is:closed is:unmerged");
// A PR may change state between the two requests. Never count it in both groups.
const pulls = [...merged, ...closed];
checkPublicUrls(pulls);
if (new Set(pulls.map(pullKey)).size !== pulls.length) throw new Error("snapshot: inconsistent pull request states");

const decisions = readDecisions(readFileSync(path.join(root, "src", "data", "closedPulls.json"), "utf8"), user);
const keys = new Set(pulls.map(pullKey));
const gone = [...decisions.accepted.values()].filter(({ pull }) => !keys.has(pull.toLowerCase()));
if (gone.length) throw new Error(`snapshot: GitHub did not return ${gone.map(({ pull }) => pull).join(", ")}, confirmed in closedPulls.json. If it is really gone, take it out of the file`);

const takenIn = [];
const pending = [];
for (const pull of closed) {
  const decision = decisions.accepted.get(pullKey(pull));
  if (decision) takenIn.push({ ...pull, acceptedAt: pull.closedAt, takenIn: true, release: decision.release ?? null, commit: decision.commit ?? null, includedIn: null });
  if (decision || decisions.declined.has(pullKey(pull))) continue;
  const { evidence, ...suggested } = takenInEvidence(pull, { user, releases: releasesOf(pull.repository), commits: commitsFor(pull) });
  if (evidence.length) pending.push({ pull: `${pull.repository.nameWithOwner}#${pull.number}`, title: pull.title, url: pull.url, closedAt: pull.closedAt, ...suggested, evidence });
}
pending.sort((first, second) => byName(second.closedAt, first.closedAt));
const accepted = [...merged.map((pull) => ({ ...pull, acceptedAt: pull.mergedAt, takenIn: false, release: null, commit: null, includedIn: includedIn(pull) })), ...takenIn]
  .sort((first, second) => byName(first.acceptedAt, second.acceptedAt) || byName(first.url, second.url));
const owned = all(ownRepositoryQuery, { user }, (data) => data.user.repositories, "totalCount", (repo) => repo.name?.toLowerCase())
  .filter((repository) => !repository.isPrivate)
  .sort((first, second) => second.stargazerCount - first.stargazerCount || byName(first.name, second.name));

checkPublicUrls(owned);

const now = new Date().toISOString();
const snapshot = {
  capturedAt: now.slice(0, 10),
  // To the second. The page shows this one.
  updatedAt: `${now.slice(0, 19)}Z`,
  user,
  // Oldest first. takenIn: closed after the maintainer took the code in, with the version that shipped it (release) or
  // the commit it landed as, where known. Those two are null for a merged one, which has includedIn instead: the first
  // release that contains it, null when there is none or it cannot be told.
  pullRequests: accepted.map(({ repository, number, title, url, acceptedAt, takenIn: closedByHand, release, commit, includedIn: version, additions, deletions }) => ({
    repository: repository.nameWithOwner, number, title, url, acceptedAt, takenIn: closedByHand, release, commit, includedIn: version, additions, deletions,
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

// notCounted: everything closed that is not on the page, so publish-github-data.mjs can tell a decision from a loss.
const notCounted = closed.map(pullKey).filter((key) => !decisions.accepted.has(key));
if (committed?.user === user && !process.argv.includes("--allow-removals")) {
  const problems = suspiciousLosses(committed, snapshot, new Set(notCounted));
  if (problems.length) throw new Error(`snapshot: not writing it, ${problems.join("; ")}`);
}

// One line per pull request, then what to paste into closedPulls.json to count it.
for (const { pull, title, url, closedAt, release, commit, evidence } of pending) {
  console.log(`waiting for a decision: ${pull} (closed ${closedAt.slice(0, 10)}) ${title}\n  ${url}`);
  for (const { kind, text, url: source } of evidence) console.log(`  ${kind}: ${text}\n    ${source}`);
  console.log(`  to count it: ${JSON.stringify({ pull, release, commit, evidence: evidence[0].url, confirmed: now.slice(0, 10) })}`);
}
if (pendingFile) writeFileSync(pendingFile, `${JSON.stringify({ pending, notCounted }, null, 2)}\n`);

const previous = readJson(output);
// Only the time changed: keep the file as it is so a release does not commit noise.
const withoutTime = ({ capturedAt: _day, updatedAt: _time, ...rest }) => JSON.stringify(rest);
const summary = `${merged.length} merged and ${takenIn.length} taken-in pull requests in ${snapshot.repositories.length} repositories, ${snapshot.own.totalStars} stars on ${snapshot.own.repositories.length} own repositories, ${pending.length} waiting for a decision`;
if (!elsewhereFile && previous && withoutTime(snapshot) === withoutTime(previous)) {
  console.log(`snapshot: unchanged since ${previous.capturedAt} (${pending.length} waiting for a decision)`);
} else if (dryRun) {
  console.log(`snapshot (dry run, not written): ${summary}`);
} else {
  writeFileSync(output, `${JSON.stringify(snapshot, null, 2)}\n`);
  console.log(`snapshot: wrote ${path.relative(root, output)} (${summary})`);
}
