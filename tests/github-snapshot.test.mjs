import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { checkPublicUrls, collectPages, currentNames, mentionsPull, namedReleases, pullKey, readDecisions, releaseTags, suspiciousLosses, takenInEvidence } from "../scripts/github-snapshot-data.mjs";

test("whole version tokens distinguish releases from ranges, prereleases and suffixes", () => {
  assert.deepEqual(releaseTags("Released v1.2.3. Backported to `v1.2`."), ["v1.2.3", "v1.2"]);
  for (const invalid of ["v1.2.3+", "v1.2.3-rc.1", "v1.2.x", "v1.2.3r2", "v1.2.3+build.9", "v1.2..3", "rev1.2.3"]) {
    assert.deepEqual(releaseTags(invalid), [], invalid);
  }
});

test("local, qualified and linked PRs need the exact repository and number", () => {
  const cited = (text) => mentionsPull(text, "owner/lib", 12);
  for (const text of ["Fix #12.", "(OWNER/lib#12)", "https://github.com/owner/lib/pull/12", "[fix](https://github.com/OWNER/lib/pull/12)"]) {
    assert.ok(cited(text), text);
  }
  for (const text of ["#120", "#12a", "other#12", "other/repo#12", "/pull/12", "https://github.com/other/repo/pull/12",
    "[#12](https://github.com/other/repo/pull/12)", "https://example.org/owner/lib/pull/12", "https://example.org/item#12"]) {
    assert.ok(!cited(text), text);
  }
});

const repo = { databaseId: 1, nameWithOwner: "owner/lib", owner: { login: "owner" }, isPrivate: false, stargazerCount: 1 };
const pull = (number) => ({
  repository: repo, number, url: `https://github.com/owner/lib/pull/${number}`, title: "fixture", mergedAt: "2026-12-10T00:00:00Z",
  closedAt: "2026-12-10T00:00:00Z", mergeCommit: { oid: `merge${number}` }, comments: { nodes: [] }, timelineItems: { nodes: [] }, additions: 1, deletions: 1,
});
const page = (nodes, count = nodes.length, next = null) => ({
  nodes, issueCount: count, totalCount: count, pageInfo: { hasNextPage: next !== null, endCursor: next },
});
const first = page([pull(1)], 2, "a");
const last = page([pull(2)], 2);
const collect = (pages) => collectPages(() => pages.shift(), "issueCount", pullKey);

test("complete, distinct connections and empty results are valid", () => {
  assert.deepEqual(collect([first, last]), [pull(1), pull(2)]);
  assert.deepEqual(collect([page([])]), []);
  assert.deepEqual(collect([page([pull(1), { ...pull(1), repository: { ...repo, nameWithOwner: "other/lib" }, url: "https://github.com/other/lib/pull/1" }])]).length, 2);
});

for (const [reason, pages] of Object.entries({
  "repeated number on another page": [first, page([pull(1)], 2)],
  "null entry": [page([pull(1), null])],
  "missing repository": [page([{ ...pull(1), repository: null }])],
  "missing number": [page([{ ...pull(1), number: null }])],
  "missing count": [{ ...first, issueCount: null }],
  "missing page metadata": [{ ...first, pageInfo: {} }],
  "unstable total": [first, page([pull(2)], 3)],
  "short page": [page([pull(1)], 2)],
  "too many items": [page([pull(1), pull(2)], 1)],
  "empty cursor": [page([pull(1)], 2, "")],
  "cursor loop": [page([pull(1)], 3, "a"), page([pull(2)], 3, "a")],
})) {
  test("rejects " + reason, () => assert.throws(() => collect([...pages]), /snapshot:/));
}

test("different keys cannot hide reused or missing public links", () => {
  assert.throws(() => checkPublicUrls([pull(1), { ...pull(2), url: pull(1).url }]), /duplicate/);
  assert.throws(() => checkPublicUrls([{ url: null }]), /missing/);
});

// An actual non-dry-run in a disposable folder. PATH contains only our stub,
// so even if the fixture breaks the real gh executable cannot run.
function snapshotFixture(t) {
  const root = mkdtempSync(join(tmpdir(), "portfolio-snapshot-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "scripts"));
  mkdirSync(join(root, "src/data"), { recursive: true });
  for (const name of ["snapshot-github.mjs", "github-snapshot-data.mjs", "github-api.mjs"]) {
    copyFileSync(new URL("../scripts/" + name, import.meta.url), join(root, "scripts", name));
  }
  const path = join(root, "src/data/githubSnapshot.json");
  const decisions = (accepted = [], declined = []) => writeFileSync(join(root, "src/data/closedPulls.json"), JSON.stringify({ user: "test", accepted, declined }));
  decisions();
  const previous = '{"capturedAt":"2026-12-01","previous":true}\n';
  writeFileSync(path, previous);
  writeFileSync(join(root, "gh"), `#!${process.execPath}
const args = process.argv.slice(2);
const mock = JSON.parse(process.env.REPLIES);
const arg = key => args.find(s => s.startsWith(key + '='))?.slice(key.length + 1);
const status = (yes) => ({ status: yes ? "BEHIND" : "AHEAD" });
const reply = arg("ref") ? { repository: { ref: { compare: status(mock.contains[arg("ref").replace("refs/tags/", "")]?.includes(arg("oid"))) } } }
  : arg("oid") ? { repository: { defaultBranchRef: { compare: status(mock.landed.includes(arg("oid"))) } } }
  : arg("owner") && !args.some((text) => text.includes("releases(first")) ? { repository: mock.names[arg("owner") + "/" + arg("name")] ? { databaseId: mock.names[arg("owner") + "/" + arg("name")] } : null }
  : arg("owner") ? { repository: { releases: mock.releases } }
  : arg("search") ? { search: arg("search").includes("is:unmerged") ? mock.closed : mock.pages[arg("cursor") || "start"] }
  : { user: { repositories: mock.owned } };
// The real gh answers on stdout and fails when something does not exist.
const missing = reply.repository === null;
console.log(JSON.stringify({ data: reply, errors: missing ? [{ type: "NOT_FOUND" }] : mock.errors }));
if (missing) process.exitCode = 1;
`, { mode: 0o755 });
  const own = { name: "demo", isPrivate: false, url: "https://github.com/test/demo", pushedAt: "2026-12-01T00:00:00Z", stargazerCount: 5 };
  const run = (custom = {}, ...flags) => {
    const mock = { pages: { start: first, a: last }, closed: page([]), owned: page([own]), releases: page([]), contains: {}, landed: [], names: {}, ...custom };
    return spawnSync(process.execPath, ["scripts/snapshot-github.mjs", ...flags], {
      cwd: root, env: { PATH: root, GITHUB_USER: "test", REPLIES: JSON.stringify(mock) }, encoding: "utf8", timeout: 10000,
    });
  };
  return { run, own, decisions, read: () => readFileSync(path, "utf8"), write: (value) => writeFileSync(path, JSON.stringify(value)), previous, pendingFile: join(root, "pending.json") };
}

test("bad GitHub responses leave the previous file byte-for-byte intact", (t) => {
  const { run, own, read, previous } = snapshotFixture(t);
  for (const input of [
    { pages: { start: first, a: page([pull(1)], 2) } }, { pages: { start: page([pull(1), null]) } },
    { closed: page([pull(2)]) }, { owned: page([own, own]) }, { owned: page([own, null]) },
    { errors: [{ message: "partial" }] },
  ]) {
    const result = run(input);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /snapshot:/);
    assert.equal(read(), previous);
  }
});

const release = (tagName, description = "", publishedAt = "2026-12-11T00:00:00Z", extra = {}) => ({ tagName, description, publishedAt, isDraft: false, isPrerelease: false, ...extra });
const said = (body, authorAssociation = "OWNER") => ({ comments: { nodes: [{ author: { login: "someone" }, authorAssociation, body, url: "https://github.com/owner/lib/pull/1#issuecomment-1" }] } });
const closedPull = (number, extra = {}) => ({ ...pull(number), mergedAt: null, mergeCommit: null, ...extra });
const numbers = (text) => JSON.parse(text).pullRequests.map(({ number }) => number);

test("a newly merged pull request is added with the first release that contains it", (t) => {
  const { run, read, write } = snapshotFixture(t);
  assert.equal(run({ pages: { start: page([pull(1)]) } }).status, 0);
  write({ ...JSON.parse(read()), capturedAt: "2026-12-01" });
  const result = run({
    releases: page([release("v3.0", "", "2026-12-13T00:00:00Z"), release("v2.0", "", "2026-12-12T00:00:00Z"), release("v2.0-rc", "", "2026-12-11T00:00:00Z", { isPrerelease: true }), release("v0.9", "", "2026-12-01T00:00:00Z"), release("draft", "", null, { isDraft: true })]),
    contains: { "v0.9": ["merge1"], "v2.0-rc": ["merge1"], "v2.0": ["merge1"], "v3.0": ["merge1"] },
  });
  assert.equal(result.status, 0, result.stderr);
  const data = JSON.parse(read());
  // Number 2 is in no release: its version stays empty.
  assert.deepEqual(data.pullRequests.map((p) => [p.number, p.takenIn, p.release, p.includedIn]), [[1, false, null, "v2.0"], [2, false, null, null]]);
  assert.match(data.updatedAt, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
  assert.equal(data.own.totalStars, 5);
});

test("every run asks GitHub again whether a project is archived", (t) => {
  const { run, read } = snapshotFixture(t);
  const archived = (isArchived) => page([1, 2].map((number) => ({ ...pull(number), repository: { ...repo, isArchived } })));
  for (const state of [true, false, true]) {
    const result = run({ pages: { start: archived(state) } });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(read()).repositories.map(({ id, archived }) => [id, archived]), [[1, state]]);
  }
});

test("a closed pull request waits for a decision, however good the evidence", (t) => {
  const { run, read, decisions, pendingFile } = snapshotFixture(t);
  const input = {
    closed: page([closedPull(14, said("Shipped in v1.2.3")), closedPull(15, said("Closing as stale, reopen if it still happens on `v1.2.3+` so we can merge it")), closedPull(16)]),
    releases: page([release("v1.2.3", "Thanks for #14")]),
  };
  const waiting = run(input, "--pending", pendingFile);
  assert.equal(waiting.status, 0, waiting.stderr);
  assert.deepEqual(numbers(read()), [1, 2]);
  const { pending, notCounted } = JSON.parse(readFileSync(pendingFile, "utf8"));
  assert.deepEqual(pending.map((p) => [p.pull, p.release, p.evidence.map(({ kind }) => kind)]), [["owner/lib#14", "v1.2.3", ["comment", "release-notes"]]]);
  assert.deepEqual(notCounted, ["owner/lib#14", "owner/lib#15", "owner/lib#16"]);
  assert.match(waiting.stdout, /to count it: \{"pull":"owner\/lib#14","release":"v1.2.3"/);

  decisions([{ pull: "owner/lib#14", release: "v1.2.3" }]);
  assert.equal(run(input, "--pending", pendingFile).status, 0);
  assert.deepEqual(JSON.parse(read()).pullRequests.filter((p) => p.takenIn).map((p) => [p.number, p.release]), [[14, "v1.2.3"]]);
  assert.deepEqual(JSON.parse(readFileSync(pendingFile, "utf8")).pending, []);

  // Turned down: gone from the page and from the list.
  decisions([], [{ pull: "owner/lib#14", reason: "rewritten from scratch" }]);
  assert.equal(run(input, "--pending", pendingFile).status, 0);
  assert.deepEqual(numbers(read()), [1, 2]);
  assert.deepEqual(JSON.parse(readFileSync(pendingFile, "utf8")).pending, []);
});

test("evidence comes from the project, not from me, bystanders or other projects", () => {
  const releases = [{ tag: "v1.2.0", notes: "Thanks for #12, and #130." }, { tag: "v2.7.2", notes: "" }];
  const evidence = (extra, commits = []) => takenInEvidence({ repository: repo, number: 12, comments: { nodes: [] }, ...extra }, { user: "test", releases: extra.releases ?? releases, commits });
  const kinds = (extra, commits) => evidence(extra, commits).evidence.map(({ kind }) => kind);
  const none = [{ tag: "v1.2.0", notes: "https://github.com/other/lib/pull/12 and #130" }];
  assert.deepEqual(kinds({ releases: none, ...said("This is in v1.2.0", "NONE") }), []);
  assert.deepEqual(kinds({ releases: none, comments: { nodes: [{ ...said("This is in v1.2.0").comments.nodes[0], author: { login: "test" } }] } }), []);
  assert.deepEqual(evidence({ releases: none, ...said("This is in v1.2.0") }).release, null, "the notes do not confirm the version");
  assert.deepEqual(kinds({ releases: none, ...said("已合并到主分支，谢谢") }), ["comment"]);
  assert.equal(evidence({}).release, "v1.2.0");
  const commit = evidence({ releases: none }, [{ oid: "abc1234def", abbreviatedOid: "abc1234", messageHeadline: "Take in #12" }]);
  assert.equal(commit.commit, "abc1234");
  assert.deepEqual(namedReleases("This is in 2.7.2, unchanged.", releases), ["v2.7.2"]);
  assert.deepEqual(namedReleases("Try 2.7.2+ or 2.7.21", releases), []);
});

test("only commits on the project's default branch count as evidence", (t) => {
  const { run, pendingFile } = snapshotFixture(t);
  const event = (oid, extra = {}) => ({ commit: { oid, abbreviatedOid: oid.slice(0, 7), messageHeadline: "Take in", repository: { nameWithOwner: "owner/lib" }, associatedPullRequests: { nodes: [] }, ...extra } });
  const closed = page([
    closedPull(20, { timelineItems: { nodes: [event("onmain1234")] } }), closedPull(21, { timelineItems: { nodes: [event("aside12345")] } }),
    closedPull(22, { timelineItems: { nodes: [event("onmain1234", { repository: { nameWithOwner: "someone/private-copy" } })] } }),
    closedPull(23, { timelineItems: { nodes: [event("onmain1234", { associatedPullRequests: { nodes: [{ number: 1, merged: true, repository: { nameWithOwner: "owner/lib" } }] } })] } }),
  ]);
  const result = run({ closed, landed: ["onmain1234"] }, "--pending", pendingFile);
  assert.equal(result.status, 0, result.stderr);
  const text = readFileSync(pendingFile, "utf8");
  assert.deepEqual(JSON.parse(text).pending.map((p) => [p.pull, p.commit]), [["owner/lib#20", "onmain1"]]);
  assert.ok(!(text + result.stdout).includes("private-copy"));
});

test("private repositories and my own reach neither the file, the list nor the log", (t) => {
  const { run, own, read, pendingFile } = snapshotFixture(t);
  const at = (number, nameWithOwner, isPrivate) => ({ repository: { nameWithOwner, owner: { login: nameWithOwner.split("/")[0] }, isPrivate, stargazerCount: 9, databaseId: 90 + number }, url: `https://github.com/${nameWithOwner}/pull/${number}` });
  const result = run({
    pages: { start: page([pull(1), { ...pull(5), ...at(5, "owner/secret", true) }, { ...pull(6), ...at(6, "test/mine", false) }]) },
    closed: page([{ ...closedPull(7, said("Shipped in v1.0")), ...at(7, "owner/secret", true) }]),
    owned: page([own, { ...own, name: "secret-notes", url: "https://github.com/test/secret-notes", isPrivate: true, stargazerCount: 99 }]),
    releases: page([release("v1.0", "#7")]),
  }, "--pending", pendingFile);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(numbers(read()), [1]);
  assert.equal(JSON.parse(read()).own.totalStars, 5);
  assert.ok(!/secret|mine/.test(read() + readFileSync(pendingFile, "utf8") + result.stdout + result.stderr));
});

test("a list that suddenly got shorter leaves the previous file alone", (t) => {
  const { run, own, read, decisions } = snapshotFixture(t);
  assert.equal(run().status, 0);
  const good = read();
  const shorter = run({ pages: { start: page([pull(1)]) } });
  assert.equal(shorter.status, 1);
  assert.match(shorter.stderr, /missing from the new list: https:\/\/github.com\/owner\/lib\/pull\/2/);
  assert.equal(read(), good);
  assert.equal(run({ pages: { start: page([pull(1)]) } }, "--allow-removals").status, 0);
  assert.deepEqual(numbers(read()), [1]);

  // Confirmed by hand, and GitHub leaves it out.
  decisions([{ pull: "owner/lib#30" }]);
  const before = read();
  const lost = run();
  assert.equal(lost.status, 1);
  assert.match(lost.stderr, /did not return owner\/lib#30/);
  assert.equal(read(), before);

  const stars = (totalStars) => ({ pullRequests: [], own: { totalStars, repositories: [own] } });
  assert.equal(suspiciousLosses(stars(1000), stars(400)).problems.length, 1);
  assert.deepEqual(suspiciousLosses(stars(1000), stars(950)).problems, []);
  assert.deepEqual(suspiciousLosses({ pullRequests: [pull(2)] }, stars(5), { explained: new Set(["owner/lib#2"]) }).problems, [], "closed and not confirmed is a decision");
});

test("a mistake in closedPulls.json stops the snapshot", (t) => {
  const file = (accepted, declined = []) => JSON.stringify({ user: "test", accepted, declined });
  for (const text of ["{", '{"user":"test"}', file([{ pull: "owner/lib/12" }]), file([{ pull: "a/b#1" }, { pull: "A/b#1" }]), file([{ pull: "a/b#1" }], [{ pull: "a/b#1" }]), file([{ pull: "a/b#1", release: 2 }])]) {
    assert.throws(() => readDecisions(text, "test"), /closedPulls\.json/, text);
  }
  assert.equal(readDecisions(file([{ pull: "a/b#1" }]), "another").accepted.size, 0);
  const { run, read, decisions, previous } = snapshotFixture(t);
  decisions([{ pull: "owner/lib" }]);
  assert.equal(run().status, 1);
  assert.equal(read(), previous);
});

// The project "owner/lib" under a new name, as GitHub returns it: same id, same numbers, new addresses.
const renamedTo = (nameWithOwner, databaseId = 1) => (pr) => ({ ...pr, repository: { ...repo, nameWithOwner, databaseId, owner: { login: nameWithOwner.split("/")[0] } }, url: `https://github.com/${nameWithOwner}/pull/${pr.number}` });
const withoutIds = (text) => {
  const data = JSON.parse(text);
  return { ...data, capturedAt: "2026-12-01", repositories: data.repositories.map(({ id: _id, ...rest }) => rest) };
};

test("a renamed project is no loss, with or without ids in the older file", (t) => {
  const { run, read, write, decisions } = snapshotFixture(t);
  const input = (move = (pr) => pr) => ({ pages: { start: page([pull(1), pull(2)].map(move)) }, closed: page([closedPull(14)].map(move)), releases: page([release("v2.0", "", "2026-12-12T00:00:00Z")]), contains: { "v2.0": ["merge1"] } });
  decisions([{ pull: "owner/lib#14" }]);
  assert.equal(run(input()).status, 0);
  const before = read();
  const names = { "owner/lib": 1 }; // GitHub sends the former name on
  const moved = { ...input(renamedTo("another/engine")), names };
  for (const older of [JSON.parse(before), withoutIds(before)]) {
    for (const written of ["owner/lib#14", "Another/Engine#14"]) {
      write(older);
      decisions([{ pull: written }]);
      const result = run({ ...moved, contains: {} });
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /renamed: owner\/lib is now another\/engine/);
      const data = JSON.parse(read());
      assert.deepEqual(data.pullRequests.map((p) => [p.repository, p.number, p.takenIn, p.includedIn]), [["another/engine", 1, false, "v2.0"], ["another/engine", 14, true, null], ["another/engine", 2, false, null]]);
      assert.deepEqual(data.repositories.map(({ id, name }) => [id, name]), [[1, "another/engine"]]);
    }
  }
  // The same pull request under both names is one entry too many.
  decisions([{ pull: "owner/lib#14" }, { pull: "another/engine#14" }]);
  assert.match(run(moved).stderr, /twice/);
  decisions([{ pull: "another/engine#14" }], [{ pull: "owner/lib#14" }]);
  assert.match(run(moved).stderr, /twice/);
});

test("a former name that belongs to another project now is a loss", (t) => {
  const { run, read, write, decisions } = snapshotFixture(t);
  assert.equal(run().status, 0);
  const good = JSON.parse(read());
  const refuses = (input, pattern) => {
    const before = read();
    const result = run(input);
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stderr, pattern);
    assert.equal(read(), before);
  };
  // I have pull requests with the same numbers in the newcomer. The id in the older file tells the two apart.
  write(good);
  refuses({ pages: { start: page([pull(1), pull(2)].map(renamedTo("owner/lib", 7))) } }, /2 pull request\(s\) are missing/);
  // No id in the older file: the name leads to a project that GitHub's list does not have.
  write(withoutIds(JSON.stringify(good)));
  refuses({ pages: { start: page([pull(1), pull(2)].map(renamedTo("another/engine"))) }, names: { "owner/lib": 7 } }, /2 pull request\(s\) are missing/);
  decisions([{ pull: "former/name#14" }]);
  refuses({ closed: page([closedPull(14)]), names: { "former/name": 7 } }, /did not return former\/name#14/);
});

test("a deleted project, or a pull request missing from a renamed one, is a loss", (t) => {
  const { run, read, write } = snapshotFixture(t);
  assert.equal(run().status, 0);
  const good = JSON.parse(read());
  const other = renamedTo("else/where", 5)(pull(9));
  for (const older of [good, withoutIds(JSON.stringify(good))]) {
    write(older);
    const before = read();
    const deleted = run({ pages: { start: page([other]) } });
    assert.equal(deleted.status, 1);
    assert.match(deleted.stderr, /2 pull request\(s\) are missing/);
    const shorter = run({ pages: { start: page([renamedTo("another/engine")(pull(1))]) }, names: { "owner/lib": 1 } });
    assert.equal(shorter.status, 1);
    assert.match(shorter.stderr, /1 pull request\(s\) are missing from the new list: https:\/\/github.com\/owner\/lib\/pull\/2/);
    assert.equal(read(), before);
  }
});

test("a failed lookup of an old name stops the comparison instead of guessing", () => {
  const name = currentNames([{ id: 1, name: "another/engine" }], () => { throw new Error("rate limit"); });
  assert.equal(name({ name: "Another/Engine" }), "another/engine");
  assert.throws(() => name({ name: "owner/lib" }), /rate limit/);
});
