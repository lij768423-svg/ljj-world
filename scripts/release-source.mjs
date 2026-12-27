import { execFileSync } from "node:child_process";

const roots = new Set(["src", "public", "tests", "scripts", "deploy", "docs", ".github"]);
const rootFiles = new Set(["package.json", "package-lock.json", "index.html", "vite.config.ts", "playwright.config.ts", "tsconfig.json", "tsconfig.app.json", "tsconfig.node.json", ".gitignore", ".gitattributes", "README.md", "README.zh-CN.md", "CONTRIBUTING.md", "SECURITY.md", "ASSET_LICENSE.md", "THIRD_PARTY_NOTICES.md", "LICENSE"]);

const git = (cwd, args) => execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
const allowed = (name) => roots.has(name.split("/")[0]) || rootFiles.has(name);
const paths = (output) => output.split("\0").filter(Boolean);

// Use the same scope during preflight and direct packaging. Personal drafts
// outside the source roots and ignored build products are never candidates.
export function checkReleaseSource(root, expectedHead) {
  const head = git(root, ["rev-parse", "--verify", "HEAD"]).trim();
  if (expectedHead && expectedHead !== head) throw new Error("HEAD changed while packaging. Start again.");
  const dirty = git(root, ["status", "--porcelain", "--untracked-files=no"]).trimEnd();
  if (dirty) throw new Error(`Commit or stash tracked changes first:\n${dirty}`);
  const extra = paths(git(root, ["ls-files", "--others", "--exclude-standard", "-z", "--", ...roots, ...rootFiles])).filter(allowed);
  if (extra.length) throw new Error(`Untracked release source. Commit, ignore or move these files first:\n${extra.join("\n")}`);
  return head;
}

export function releaseFiles(root, gitHead) {
  const entries = paths(git(root, ["ls-tree", "--full-tree", "-r", "-z", gitHead]));
  const files = [];
  for (const entry of entries) {
    const tab = entry.indexOf("\t");
    const filename = entry.slice(tab + 1);
    if (!allowed(filename)) continue;
    const [mode, type, oid] = entry.slice(0, tab).split(" ");
    if (type !== "blob" || !["100644", "100755"].includes(mode)) throw new Error(`Source must be a regular file: ${filename}`);
    if (/(^|\/)\.env(?:\.|$)|\.(?:pem|key|log|tsbuildinfo)$/.test(filename)) throw new Error(`Excluded sensitive/generated source: ${filename}`);
    files.push({ filename, mode: mode === "100755" ? 0o755 : 0o644, oid });
  }
  return files;
}

// Read the immutable blob, not a potentially edited working file.
export function readReleaseBlob(root, oid) {
  return execFileSync("git", ["cat-file", "blob", oid], { cwd: root, maxBuffer: 128 * 1024 * 1024 });
}
