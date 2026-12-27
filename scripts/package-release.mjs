import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { chmod, mkdir, readFile, readdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { checkReleaseSource, readReleaseBlob, releaseFiles } from "./release-source.mjs";

const root = path.resolve(import.meta.dirname, "..");
const releaseId = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
const output = path.join(root, "tmp/release-packages", releaseId);
const source = path.join(output, "source");
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const gitHead = checkReleaseSource(root);
const files = releaseFiles(root, gitHead);
const sourceFiles = [];
// macOS tar otherwise adds a "._" file next to every entry, and deploy-release.py rejects files the
// manifest does not list. Other systems ignore this.
process.env.COPYFILE_DISABLE = "1";
// Do not merge a second build into an existing package with the same timestamp.
await mkdir(path.dirname(output), { recursive: true });
await mkdir(output);
await mkdir(source);

for (const { filename, mode, oid } of files) {
  const bytes = readReleaseBlob(root, oid);
  const target = path.join(source, filename);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, bytes);
  await chmod(target, mode);
  sourceFiles.push({ path: filename, bytes: bytes.length, sha256: digest(bytes) });
}

for (const filename of ["src/blog.ts", "src/components/BlogPages.tsx", "src/assets/optimizedCovers.ts", "package-lock.json"]) {
  if (!sourceFiles.some(file => file.path === filename)) throw new Error(`Missing release source: ${filename}`);
}
const sourceManifest = { releaseId, gitHead, includesWorkingTree: false, node: process.version, npm: execFileSync("npm", ["--version"], { encoding: "utf8" }).trim(), files: sourceFiles };
await writeFile(path.join(source, "SOURCE-MANIFEST.json"), `${JSON.stringify(sourceManifest, null, 2)}\n`);
execFileSync("tar", ["-czf", path.join(output, "source.tar.gz"), "-C", source, "--null", "-T", "-"], { input: [...sourceFiles.map(file => file.path), "SOURCE-MANIFEST.json"].join("\0") + "\0" });
execFileSync("npm", ["ci", "--no-audit", "--no-fund"], { cwd: source, stdio: "inherit" });
execFileSync("npm", ["run", "build"], { cwd: source, stdio: "inherit" });
for (const folder of ["service-art", "server-parts"]) {
  const directory = path.join(source, "dist", "assets", folder);
  for (const name of await readdir(directory)) {
    if (name.endsWith(".png")) await unlink(path.join(directory, name));
  }
}

async function inventory(directory, prefix = "") {
  const entries = [];
  for (const item of (await readdir(path.join(directory, prefix), { withFileTypes: true })).sort((first, second) => first.name.localeCompare(second.name))) {
    const relative = path.posix.join(prefix, item.name);
    if (item.isDirectory()) entries.push(...await inventory(directory, relative));
    else if (item.isFile()) {
      const bytes = await readFile(path.join(directory, relative));
      entries.push({ path: relative, bytes: bytes.length, sha256: digest(bytes) });
    } else throw new Error(`Non-regular artifact: ${relative}`);
  }
  return entries;
}

const artifactFiles = await inventory(path.join(source, "dist"));
for (const file of artifactFiles) {
  if (/\.map$|(^|\/)\.env|\.(?:key|pem)$/.test(file.path)) throw new Error(`Unexpected artifact: ${file.path}`);
}
execFileSync("tar", ["-czf", path.join(output, "site.tar.gz"), "-C", path.join(source, "dist"), "."]);
const manifest = { ...sourceManifest, sourceFiles: sourceManifest.files, files: artifactFiles };
await writeFile(path.join(output, "release-manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
const checksums = [];
for (const filename of ["source.tar.gz", "site.tar.gz", "release-manifest.json"]) checksums.push(`${digest(await readFile(path.join(output, filename)))}  ${filename}`);
await writeFile(path.join(output, "SHA256SUMS"), `${checksums.join("\n")}\n`);
checkReleaseSource(root, gitHead);
console.log(`RELEASE_PACKAGE=${output}`);
