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
// It stops without touching the site when GitHub or `gh` fails, and when a pull request that is on the live page is
// missing from the new list: GitHub search sometimes leaves items out, and the page must not lose one to that.
//
// Settings (environment): RELEASE_HOST, RELEASE_ROOT and SITE_ORIGIN, as in scripts/release.mjs.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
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
try {
  const file = path.join(folder, "github.json");
  // GitHub sometimes answers a search with a short or repeated page, which the snapshot refuses. Ask again first.
  withRetries("taking the snapshot", () => execFileSync(process.execPath, [path.join(root, "scripts", "snapshot-github.mjs"), "--output", file], { cwd: root, stdio: ["ignore", "ignore", "pipe"], timeout: 5 * 60_000 }));
  next = JSON.parse(readFileSync(file, "utf8"));
} finally {
  rmSync(folder, { recursive: true, force: true });
}

// One host that cannot be reached must not keep the others on old numbers, so each is done on its own and the failures
// are reported together at the end.
const publish = (host) => {
  const [target, ...rest] = withRetries("reading the live file", () => remote(host, `set -eu; readlink -f ${releaseRoot}/current; cat ${releaseRoot}/current/data/github.json`)).split("\n");
  if (!target.startsWith(`${releaseRoot}/releases/`)) throw new Error(`unexpected live release ${target}`);
  const live = JSON.parse(rest.join("\n"));
  const liveUrls = new Set(live.pullRequests.map(({ url }) => url));
  const nextUrls = new Set(next.pullRequests.map(({ url }) => url));
  const added = next.pullRequests.filter(({ url }) => !liveUrls.has(url));
  const removed = live.pullRequests.filter(({ url }) => !nextUrls.has(url));
  for (const { url, release, commit } of added) console.log(`${host} new: ${url}${release || commit ? ` (closed, taken in as ${release ?? commit})` : ""}`);
  if (removed.length && !flags.has("--allow-removals")) {
    throw new Error(`${removed.length} pull request(s) on the live page are missing from the new list, nothing published: ${removed.map(({ url }) => url).join(" ")}`);
  }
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
const summary = `${next.pullRequests.length} pull requests (${done.join(", ") || "no host updated"}), ${next.own.totalStars} stars, captured ${next.capturedAt}`;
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
