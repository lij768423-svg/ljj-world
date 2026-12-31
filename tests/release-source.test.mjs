import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { checkReleaseSource, readReleaseBlob, releaseFiles } from "../scripts/release-source.mjs";

const executable = (name) => execFileSync("which", [name], { encoding: "utf8" }).trim();

// A disposable main with no remote, no account configuration and no real npm.
// The test never runs the release entry point from the developer's checkout.
function sandbox(t) {
  const temp = mkdtempSync(join(tmpdir(), "portfolio-package-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const root = join(temp, "fixture");
  const bin = join(temp, "bin");
  mkdirSync(bin);
  mkdirSync(root);
  for (const tool of ["git", "tar"]) symlinkSync(executable(tool), join(bin, tool));
  const env = { HOME: temp, PATH: bin, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
  const git = (...args) => execFileSync("git", args, { cwd: root, env, encoding: "utf8" }).trim();
  const commit = () => {
    git("add", "--all");
    git("-c", "user.name=Fixture", "-c", "user.email=test@example.invalid", "commit", "-qm", "test");
    return git("rev-parse", "HEAD");
  };
  const write = (name, data = "fixture") => {
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), data);
  };
  git("init", "-q", "-b", "main");
  write(".gitignore", "tmp/\n*.ignored\n");
  write("src/blog.ts", "original");
  write("src/assets/optimizedCovers.ts");
  write("src/components/BlogPages.tsx");
  write("src/含 空格.ts");
  write("package-lock.json", "{}");
  write("deploy/deploy-release.py");
  write("notes/local.txt");
  mkdirSync(join(root, "scripts"));
  for (const name of ["release-source.mjs", "release-hosts.mjs", "release.mjs", "package-release.mjs"]) {
    copyFileSync(new URL("../scripts/" + name, import.meta.url), join(root, "scripts", name));
  }
  const head = commit();
  const calls = join(temp, "npm-calls");
  writeFileSync(join(bin, "npm"), `#!${process.execPath}
const fs = require("node:fs");
const args = process.argv.slice(2);
fs.appendFileSync(process.env.CALLS, args.join(" ") + "\\n");
if (args[0] === "--version") console.log("fixture");
else if (args[0] === "ci") { /* no install */ }
else if (args.join(" ") === "run build") {
  for (const kind of ["service-art", "server-parts"]) fs.mkdirSync("dist/assets/" + kind, { recursive: true });
  fs.writeFileSync("dist/index.html", "offline");
  if (process.env.CHANGE) fs.writeFileSync(process.env.CHANGE, "concurrent edit");
} else throw new Error("unexpected npm command");
`, { mode: 0o755 });
  const run = (name = "package-release", options = {}) => spawnSync(process.execPath, [
    `scripts/${name}.mjs`, ...(name === "release" ? ["--dry-run", "--no-push", "--skip-snapshot"] : []),
  ], { cwd: root, env: { ...env, CALLS: calls, ...options }, encoding: "utf8", timeout: 15000 });
  return { root, head, write, git, commit, calls, run };
}

test("untracked release paths stop preflight and direct packaging before any build", (t) => {
  const { root, write, run, calls } = sandbox(t);
  write("src/hidden draft.ts");
  write("scripts/local-only.mjs");
  write("README.md");
  for (const script of ["release", "package-release"]) {
    const out = run(script);
    assert.equal(out.status, 1, out.stderr);
    assert.match(out.stderr, /Untracked release source/);
    assert.match(out.stderr, /src\/hidden draft\.ts/);
    assert.match(out.stderr, /scripts\/local-only\.mjs/);
    assert.match(out.stderr, /README\.md/);
    assert.equal(existsSync(calls), false);
    assert.equal(existsSync(join(root, "tmp")), false);
  }
});

test("tracked edits, staging and deletion all block packaging", (t) => {
  const { root, write, git } = sandbox(t);
  write("src/blog.ts", "changed");
  assert.throws(() => checkReleaseSource(root), /tracked changes/);
  git("add", "src/blog.ts");
  assert.throws(() => checkReleaseSource(root), /tracked changes/);
  git("restore", "--staged", "--worktree", "src/blog.ts");
  rmSync(join(root, "src/blog.ts"));
  assert.throws(() => checkReleaseSource(root), /tracked changes/);
});

test("a later commit cannot change the contents pinned by preflight", (t) => {
  const { root, head, write, commit } = sandbox(t);
  assert.equal(checkReleaseSource(root), head);
  write("src/blog.ts", "next version");
  const next = commit();
  assert.notEqual(head, next);
  const original = releaseFiles(root, head).find(file => file.filename === "src/blog.ts");
  assert.equal(readReleaseBlob(root, original.oid).toString(), "original");
  assert.throws(() => checkReleaseSource(root, head), /HEAD changed/);
});

test("a new local edit during packaging prevents the success marker", (t) => {
  const { root, run } = sandbox(t);
  const out = run("package-release", { CHANGE: join(root, "src/blog.ts") });
  assert.equal(out.status, 1, out.stderr);
  assert.match(out.stderr, /tracked changes/);
  assert.doesNotMatch(out.stdout, /RELEASE_PACKAGE=/);
});

test("a clean package has committed bytes and excludes unrelated and ignored drafts", (t) => {
  const { root, head, write, run, git } = sandbox(t);
  write("motion-playground/draft.ts");
  write("src/scratch.ignored");
  const out = run();
  assert.equal(out.status, 0, out.stderr);
  const dir = /^RELEASE_PACKAGE=(.+)$/m.exec(out.stdout)[1].trim();
  const manifest = JSON.parse(readFileSync(join(dir, "release-manifest.json"), "utf8"));
  assert.equal(manifest.gitHead, head);
  assert.equal(manifest.includesWorkingTree, false);
  const included = manifest.sourceFiles.map(file => file.path);
  assert.ok(included.includes("src/含 空格.ts"));
  assert.ok(included.includes("deploy/deploy-release.py"));
  assert.ok(!included.some(name => /draft|ignored|notes/.test(name)));
  for (const file of manifest.sourceFiles) {
    const bytes = execFileSync("git", ["show", head + ":" + file.path], { cwd: root });
    assert.equal(createHash("sha256").update(bytes).digest("hex"), file.sha256);
    assert.deepEqual(bytes, readFileSync(join(dir, "source", file.path)));
  }
  assert.equal(git("rev-parse", "HEAD"), head);
});

test("tracked symlinks inside the source tree are refused", (t) => {
  const { root, commit } = sandbox(t);
  symlinkSync("blog.ts", join(root, "src/alias.ts"));
  const rev = commit();
  assert.throws(() => releaseFiles(root, rev), /regular file/);
});
