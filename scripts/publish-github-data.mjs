// Puts today's GitHub numbers on the live site without a release:
//
//   npm run publish:github                        # snapshot, compare with the live file, replace it, check it
//   npm run publish:github -- --dry-run           # everything except replacing it
//   npm run publish:github -- --allow-removals    # after checking that a pull request is really gone
//
// Runs once a day on home-serve (see deploy/RELEASE.md). It replaces one file, data/github.json in the release that is
// live, which src/lib/liveGitHub.ts reads in the browser, on every static host (scripts/release-hosts.mjs). Every release brings its own copy, so nothing else on the
// host changes and a rollback needs no extra step. The text in the prerendered HTML keeps the numbers of the release.
//
// It stops without touching the site when GitHub or `gh` fails, and when the new list lost a pull request that is on the
// live page or most of the stars: GitHub search sometimes leaves items out, and the page must not lose one to that.
// A project that was renamed is recognised by its id and is no loss either.
// A closed pull request that src/data/closedPulls.json does not confirm is no loss: it leaves the page, and the log says so.
//
// Closed pull requests that look taken in are listed in the log and counted in its last line. To put one on the page add
// it to src/data/closedPulls.json; docs/open-source-data.md has the steps.
//
// Settings (environment): RELEASE_HOST, RELEASE_ROOT and SITE_ORIGIN, as in scripts/release.mjs.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { repositoryId } from "./github-api.mjs";
import { currentNames, suspiciousLosses } from "./github-snapshot-data.mjs";
import { releaseHosts } from "./release-hosts.mjs";

const root = path.resolve(import.meta.dirname, "..");
const flags = new Set(process.argv.slice(2));
for (const flag of flags) if (!["--dry-run", "--allow-removals"].includes(flag)) throw new Error(`Unknown flag ${flag}`);
const releaseRoot = process.env.RELEASE_ROOT ?? "/srv/ljj-world";
const origin = (process.env.SITE_ORIGIN ?? "https://ljj.world").replace(/\/$/, "");
if (!/^\/[\w./-]+$/.test(releaseRoot)) throw new Error(`Unsafe RELEASE_ROOT ${releaseRoot}`);

// The last line is what the monitor on home-serve puts in its message.
process.on("uncaughtException", (error) => {
  console.error(`publish-github: ${error.message}`);
  process.exit(1);
});

const wait = (seconds) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, seconds * 1000);
// The relay to the static host and the way out to the public site both drop a connection now and then.
const withRetries = (label, attempt, tries = 3) => {
  for (let index = 1; ; index += 1) {
    try {
      return attempt();
    } catch (error) {
      if (index === tries) throw new Error(`${label} failed: ${error.stderr?.toString().trim() || error.message}`);
      wait(5 * index);
    }
  }
};
const remote = (host, script, input) => execFileSync("ssh", ["-o", "BatchMode=yes", "-o", "ConnectTimeout=30", "-o", "ServerAliveInterval=20", host, script], { encoding: "utf8", input: input ?? "", timeout: 90_000, stdio: ["pipe", "pipe", "pipe"] });

const folder = mkdtempSync(path.join(os.tmpdir(), "github-data-"));
let next;
let pending;
let notCounted;
let currentName;
try {
  const file = path.join(folder, "github.json");
  const pendingFile = path.join(folder, "pending.json");
  const allow = flags.has("--allow-removals") ? ["--allow-removals"] : [];
  // GitHub sometimes answers a search with a short or repeated page, which the snapshot refuses. Ask again first.
  withRetries("taking the snapshot", () => execFileSync(process.execPath, [path.join(root, "scripts", "snapshot-github.mjs"), "--output", file, "--pending", pendingFile, ...allow], { cwd: root, stdio: ["ignore", "ignore", "pipe"], timeout: 5 * 60_000 }));
  next = JSON.parse(readFileSync(file, "utf8"));
  const answer = JSON.parse(readFileSync(pendingFile, "utf8"));
  ({ pending, notCounted } = answer);
  currentName = currentNames(answer.repositories, repositoryId);
} finally {
  rmSync(folder, { recursive: true, force: true });
}

for (const { url, release, commit } of pending) console.log(`waiting for a decision: ${url}${release || commit ? ` (looks taken in as ${release ?? commit})` : ""}`);

// One host that cannot be reached must not keep the others on old numbers, so each is done on its own and the failures
// are reported together at the end.
const publish = (host) => {
  const [target, ...rest] = withRetries("reading the live file", () => remote(host, `set -eu; readlink -f ${releaseRoot}/current; cat ${releaseRoot}/current/data/github.json`)).split("\n");
  if (!target.startsWith(`${releaseRoot}/releases/`)) throw new Error(`unexpected live release ${target}`);
  const live = JSON.parse(rest.join("\n"));
  const { problems, renamed, dropped, added } = suspiciousLosses(live, next, { explained: new Set(notCounted), currentName });
  for (const [before, after] of renamed) console.log(`${host} renamed: ${before} is now ${after}`);
  for (const { url, release, commit } of added) console.log(`${host} new: ${url}${release || commit ? ` (closed, taken in as ${release ?? commit})` : ""}`);
  for (const url of dropped) console.log(`${host} off the page until closedPulls.json confirms it: ${url}`);
  if (problems.length && !flags.has("--allow-removals")) throw new Error(`nothing published, ${problems.join("; ")}`);
  // Releases from before 2027 count the resume's projects by name and would say that the renamed one accepted none. Their
  // file has no ids. A newer release brings its own file, with ids, so this ends with the next release.
  if (renamed.length && !live.repositories?.some(({ id }) => id)) throw new Error("nothing published, the pages of this release count projects by name and one was renamed. Release the site first");
  if (next.capturedAt < live.capturedAt) throw new Error(`the live file is newer (${live.capturedAt})`);
  if (flags.has("--dry-run")) return `${host} ${added.length} new`;

  // Written next to the old file and moved over it, so no visitor reads half of it. If a release went live in the
  // meantime this lands in the outgoing one, and the check on the host notices: it asks the host's own Caddy.
  const file = `${target}/data/github.json`;
  withRetries("uploading", () => remote(host, `set -eu; umask 022; cat > ${file}.new; test "$(wc -c < ${file}.new)" -eq ${Buffer.byteLength(content)}; chown root:caddy ${file}.new; chmod 644 ${file}.new; mv ${file}.new ${file}`, content));
  withRetries("checking the file on the host", () => {
    const { hostname } = new URL(origin);
    if (remote(host, `curl --noproxy '*' -sS --fail --max-time 25 --resolve ${hostname}:443:127.0.0.1 ${origin}/data/github.json`) !== content) throw new Error("the host does not serve what was uploaded");
  });
  return `${host} ${added.length} new`;
};

const content = `${JSON.stringify(next)}\n`;
const done = [];
const failed = [];
for (const host of releaseHosts) {
  try {
    done.push(publish(host));
  } catch (error) {
    failed.push(`${host}: ${error.message}`);
  }
}
const summary = `${next.pullRequests.length} pull requests (${done.join(", ") || "no host updated"}), ${next.own.totalStars} stars, captured ${next.capturedAt}${pending.length ? `, ${pending.length} waiting for a decision` : ""}`;
if (failed.length) throw new Error(`${failed.join("; ")}. Done: ${summary}`);
if (flags.has("--dry-run")) {
  console.log(`publish-github (dry run, nothing published): ${summary}`);
  process.exit(0);
}
withRetries("checking the public file", () => {
  const seen = execFileSync("curl", ["--noproxy", "*", "--silent", "--show-error", "--fail", "--max-time", "25", `${origin}/data/github.json`], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  if (seen !== content) throw new Error(`${origin}/data/github.json is not what was uploaded`);
}, 4);
console.log(`publish-github: ${summary}`);
