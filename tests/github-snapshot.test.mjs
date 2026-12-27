import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { checkPublicUrls, collectPages, mentionsPull, pullKey, releaseTags } from "../scripts/github-snapshot-data.mjs";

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

const repo = { nameWithOwner: "owner/lib", owner: { login: "owner" }, isPrivate: false, stargazerCount: 1 };
const pull = (number) => ({
  repository: repo, number, url: `https://github.com/owner/lib/pull/${number}`, title: "fixture", mergedAt: "2026-12-10T00:00:00Z",
  closedAt: "2026-12-10T00:00:00Z", comments: { nodes: [] }, timelineItems: { nodes: [] }, additions: 1, deletions: 1,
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
  for (const name of ["snapshot-github.mjs", "github-snapshot-data.mjs"]) {
    copyFileSync(new URL("../scripts/" + name, import.meta.url), join(root, "scripts", name));
  }
  const path = join(root, "src/data/githubSnapshot.json");
  const previous = '{"capturedAt":"2026-12-01","previous":true}\n';
  writeFileSync(path, previous);
  writeFileSync(join(root, "gh"), `#!${process.execPath}
const args = process.argv.slice(2);
const mock = JSON.parse(process.env.REPLIES);
const arg = key => args.find(s => s.startsWith(key + '='))?.slice(key.length + 1);
const reply = arg("tag") ? { repository: { release: { description: mock.notes[arg("tag")] } } }
  : arg("search") ? { search: arg("search").includes("is:unmerged") ? mock.closed : mock.pages[arg("cursor") || "start"] }
  : { user: { repositories: mock.owned } };
console.log(JSON.stringify({data:reply, errors:mock.errors}));
`, { mode: 0o755 });
  const own = { name: "demo", isPrivate: false, url: "https://github.com/test/demo", pushedAt: "2026-12-01T00:00:00Z", stargazerCount: 5 };
  const run = (custom = {}) => {
    const mock = { pages: { start: first, a: last }, closed: page([]), owned: page([own]), notes: {}, ...custom };
    return spawnSync(process.execPath, ["scripts/snapshot-github.mjs"], {
      cwd: root, env: { PATH: root, GITHUB_USER: "test", REPLIES: JSON.stringify(mock) }, encoding: "utf8", timeout: 10000,
    });
  };
  return { run, own, read: () => readFileSync(path, "utf8"), previous };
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

test("multi-page snapshot writes each valid PR once and skips ambiguous releases", (t) => {
  const { run, read } = snapshotFixture(t);
  const closed = (n, body) => ({ ...pull(n), mergedAt: null, comments: { nodes: [{ authorAssociation: "OWNER", body }] } });
  const result = run({
    closed: page([closed(12, "v1.2.3+"), closed(13, "v1.2.3"), closed(14, "v1.2.3")]),
    notes: { "v1.2": "#12", "v1.2.3": "https://github.com/other/lib/pull/13 and #14." },
  });
  assert.equal(result.status, 0, result.stderr);
  const data = JSON.parse(read());
  assert.deepEqual(data.pullRequests.map(p => [p.number, p.release]), [[1, null], [14, "v1.2.3"], [2, null]]);
  assert.equal(data.own.totalStars, 5);
});
