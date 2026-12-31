// One command from a clean main branch to a verified live site:
//
//   npm run release                 # snapshot, package, deploy, verify, IndexNow, push
//   npm run release -- --dry-run    # preflight, snapshot preview and package only
//   npm run release -- --test       # also run the full Playwright suite before packaging
//
// Steps, stopping at the first failure:
//   1. Preflight: on main, clean release source, not behind the remote.
//   2. Refresh the /systems snapshot from home-serve and the /open-source snapshot from GitHub, and
//      commit each when its content changed. If GitHub or the `gh` CLI is unavailable the release goes
//      on with the committed /open-source snapshot and says so.
//   3. Optional: typecheck and the end-to-end suite.
//   4. Package with `npm run release:package` (clean `npm ci` + build in a scratch copy).
//   5. Upload the package and the deploy helpers to every static host, then activate them one by one with
//      deploy/deploy-release.py, which checks every route and swaps back on any failure.
//   6. Prune old releases, check the public site, submit the sitemap to IndexNow.
//   7. Push main so the remote matches what is live.
//
// Settings (environment): RELEASE_HOST (ssh targets, default Hong Kong and Tokyo, see
// scripts/release-hosts.mjs), RELEASE_ROOT (default /srv/ljj-world), SITE_ORIGIN (default https://ljj.world),
// SNAPSHOT_HOST (see scripts/snapshot-server.mjs). Flags: --dry-run, --test, --skip-snapshot (both
// snapshots), --skip-indexnow, --no-push. The npm script sets NODE_USE_ENV_PROXY=1 so fetch honours
// HTTPS_PROXY on machines (like home-serve) that reach the internet through a local proxy.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { releaseHosts } from "./release-hosts.mjs";
import { checkReleaseSource } from "./release-source.mjs";

const fail = (error) => {
  console.error(`\nrelease stopped: ${error?.message ?? error}`);
  process.exit(1);
};
process.on("uncaughtException", fail);
process.on("unhandledRejection", fail);

const root = path.resolve(import.meta.dirname, "..");
const flags = new Set(process.argv.slice(2));
const known = new Set(["--dry-run", "--test", "--skip-snapshot", "--skip-indexnow", "--no-push"]);
for (const flag of flags) if (!known.has(flag)) throw new Error(`Unknown flag ${flag}; expected one of ${[...known].join(", ")}`);
const dryRun = flags.has("--dry-run");
const releaseRoot = process.env.RELEASE_ROOT ?? "/srv/ljj-world";
const origin = (process.env.SITE_ORIGIN ?? "https://ljj.world").replace(/\/$/, "");
// The Tailscale relay to japan-gateway can take over 15 s to open a connection.
const sshOptions = ["-o", "BatchMode=yes", "-o", "ConnectTimeout=30", "-o", "ServerAliveInterval=20"];

// Only this process and IndexNow fetch over HTTPS; children such as npm and Vite would each
// print the experimental proxy-agent warning, so they run without the opt-in.
const childEnv = { ...process.env };
delete childEnv.NODE_USE_ENV_PROXY;

const step = (title) => console.log(`\n== ${title}`);
const capture = (command, args, options = {}) => execFileSync(command, args, { cwd: root, encoding: "utf8", env: childEnv, ...options }).trim();
const run = (command, args, options = {}) => {
  const result = spawnSync(command, args, { cwd: root, stdio: "inherit", env: childEnv, ...options });
  if (result.status !== 0) throw new Error(`${command} ${args.join(" ")} exited with ${result.status ?? result.signal}`);
};
// Runs a command with its output shown live and returns what it printed.
const runAndCapture = (command, args) => new Promise((resolve, reject) => {
  const child = spawn(command, args, { cwd: root, stdio: ["ignore", "pipe", "inherit"], env: childEnv });
  let output = "";
  child.stdout.on("data", (chunk) => {
    output += chunk;
    process.stdout.write(chunk);
  });
  child.on("error", reject);
  child.on("close", (code) => (code === 0 ? resolve(output) : reject(new Error(`${command} ${args.join(" ")} exited with ${code}`))));
});
// home-serve reaches GitHub and the public site through a proxy that sometimes drops a TLS
// handshake, and japan-gateway over a Tailscale relay that sometimes drops a connection, so each
// repeatable network step gets a few attempts before the release stops.
const withRetries = async (label, attempt, tries = 3) => {
  for (let index = 1; ; index += 1) {
    try {
      return await attempt();
    } catch (error) {
      if (index === tries) throw error;
      console.warn(`${label} failed (${error.message}); retry ${index}/${tries - 1}`);
      await new Promise((resolve) => setTimeout(resolve, 5000 * index));
    }
  }
};
const git = (...args) => capture("git", args);
const remote = (host, script) => capture("ssh", [...sshOptions, host, script]);
const quote = (value) => `'${String(value).replace(/'/g, "'\\''")}'`;

step("Preflight");
const branch = git("branch", "--show-current");
if (branch !== "main") throw new Error(`Release from main, not ${branch || "a detached HEAD"}`);
checkReleaseSource(root);
const upstream = git("rev-parse", "--abbrev-ref", "main@{upstream}");
const [remoteName] = upstream.split("/");
await withRetries("git fetch", () => run("git", ["fetch", "--quiet", remoteName]));
const [behind, ahead] = git("rev-list", "--left-right", "--count", `${upstream}...main`).split(/\s+/).map(Number);
if (behind) throw new Error(`main is ${behind} commit(s) behind ${upstream}; pull first`);
console.log(`main at ${git("rev-parse", "--short", "HEAD")}, ${ahead} commit(s) ahead of ${upstream}`);
// Read from every host before anything changes, so an unreachable one stops the release here.
const previous = new Map();
for (const host of dryRun ? [] : releaseHosts) {
  previous.set(host, await withRetries(host, () => remote(host, `readlink ${quote(`${releaseRoot}/current`)}`)));
  console.log(`live release on ${host}: ${previous.get(host)}`);
}

if (!flags.has("--skip-snapshot")) {
  const refresh = (script) => run("node", [script, ...(dryRun ? ["--dry-run"] : [])]);
  const commitChanged = (file, message) => {
    if (dryRun || !git("status", "--porcelain", "--", file)) return;
    run("git", ["commit", "--quiet", "-m", message, "--", file]);
    console.log(`committed ${git("rev-parse", "--short", "HEAD")} ${message}`);
  };
  step("Server snapshot");
  refresh("scripts/snapshot-server.mjs");
  commitChanged("src/data/serverSnapshot.json", "Refresh the server snapshot");
  step("GitHub snapshot");
  const githubSnapshot = "src/data/githubSnapshot.json";
  let refreshed = true;
  try {
    refresh("scripts/snapshot-github.mjs");
  } catch (error) {
    // The page only gets a little older, so this does not hold up a release.
    refreshed = false;
    const { capturedAt } = JSON.parse(readFileSync(path.join(root, githubSnapshot), "utf8"));
    console.warn(`warning: the GitHub snapshot was not refreshed (${error.message}); /open-source keeps the committed one from ${capturedAt}`);
  }
  if (refreshed) commitChanged(githubSnapshot, "Refresh the GitHub snapshot");
}

if (flags.has("--test")) {
  step("Typecheck and end-to-end tests");
  run("npm", ["run", "typecheck"]);
  run("npm", ["run", "build"]);
  run("npm", ["run", "test:e2e"]);
}

step("Package");
const packageHead = checkReleaseSource(root);
const packageOutput = await runAndCapture("npm", ["run", "--silent", "release:package"]);
const packageDir = /RELEASE_PACKAGE=(.+)$/m.exec(packageOutput)?.[1]?.trim();
if (!packageDir) throw new Error(`release:package did not report a package:\n${packageOutput.slice(-2000)}`);
const releaseId = path.basename(packageDir);
const manifest = readFileSync(path.join(packageDir, "release-manifest.json"));
if (JSON.parse(manifest).gitHead !== packageHead) throw new Error("Release package does not match the expected commit.");
checkReleaseSource(root, packageHead);
const manifestHash = createHash("sha256").update(manifest).digest("hex");
console.log(`package ${releaseId} (manifest ${manifestHash.slice(0, 12)})`);

if (dryRun) {
  console.log(`\nDry run: stopped before upload. Package: ${packageDir}`);
  process.exit(0);
}

step(`Upload to ${releaseHosts.join(", ")}`);
const remotePackage = `${releaseRoot}/deployments/${releaseId}`;
const uploads = [
  ...["SHA256SUMS", "release-manifest.json", "site.tar.gz", "source.tar.gz"].map((name) => path.join(packageDir, name)),
  ...["retain-assets.py", "deploy-release.py", "prune-releases.py"].map((name) => path.join(packageDir, "source", "deploy", name)),
];
for (const host of releaseHosts) {
  await withRetries(`mkdir on ${host}`, () => remote(host, `mkdir -p ${quote(remotePackage)}`));
  await withRetries(`upload to ${host}`, () => run("scp", ["-q", ...sshOptions, ...uploads, `${host}:${remotePackage}/`]));
}

step("Activate");
// deploy-release.py refuses to run if the live release changed since preflight, verifies the
// package, swaps `current`, checks every route through the local origin and swaps back on failure.
const activated = [];
for (const host of releaseHosts) {
  try {
    run("ssh", [...sshOptions, host, [
      `cd ${quote(remotePackage)}`,
      "sha256sum -c --quiet SHA256SUMS",
      `python3 deploy-release.py ${quote(releaseId)} ${quote(previous.get(host))} ${quote(manifestHash)} --root ${quote(releaseRoot)} --origin ${quote(origin)}`,
    ].join(" && ")]);
  } catch (error) {
    throw new Error(`activation failed on ${host} (${error.message}); already live on: ${activated.join(", ") || "no host"}`);
  }
  activated.push(host);
  const pruned = JSON.parse(remote(host, `python3 ${quote(`${remotePackage}/prune-releases.py`)} --root ${quote(releaseRoot)} --keep 3 --apply`));
  console.log(`live release on ${host}: releases/${releaseId}; pruned ${pruned.deleteReleases?.length ?? 0} old release(s)`);
}

step("Public check");
const probes = [
  ["/", 200, "<title>"],
  ["/en/", 200, '<html lang="en">'],
  ["/blog", 200, "<title>"],
  ["/sitemap.xml", 200, "<urlset"],
  [`/release-check-${releaseId}`, 404, 'name="robots" content="noindex"'],
];
for (const [route, status, marker] of probes) {
  const [response, body] = await withRetries(route, async () => {
    const reply = await fetch(`${origin}${route}`, { redirect: "manual", headers: { "Cache-Control": "no-cache" } });
    return [reply, await reply.text()];
  });
  if (response.status !== status || !body.includes(marker)) throw new Error(`${route}: expected ${status} with ${marker}, got ${response.status}`);
  console.log(`${String(response.status).padEnd(4)}${route}`);
}

if (!flags.has("--skip-indexnow")) {
  step("IndexNow");
  await withRetries("IndexNow", () => run("node", ["--disable-warning=UNDICI-EHPA", "scripts/submit-indexnow.mjs"], { env: { ...childEnv, NODE_USE_ENV_PROXY: "1", SITE_ORIGIN: origin } }));
}

if (!flags.has("--no-push")) {
  step(`Push to ${remoteName}`);
  // The site is already live at this point, so a failed push is reported, not fatal.
  try {
    await withRetries("git push", () => run("git", ["push", "--quiet", remoteName, "main"]));
    console.log(`${upstream} now at ${git("rev-parse", "--short", "HEAD")}`);
  } catch {
    console.warn(`warning: push to ${remoteName} failed; the live site runs ${git("rev-parse", "--short", "HEAD")}, push it by hand`);
  }
}

console.log(`\nReleased ${releaseId} to ${origin}`);
