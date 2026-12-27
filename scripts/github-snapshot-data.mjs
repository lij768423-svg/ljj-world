// Read an entire version token before checking its shape. An unsupported suffix
// (including a "+" range) must never turn a longer version into a shorter tag.
export function releaseTags(body) {
  return (body.match(/\bv\d[\w.+-]*/g) ?? [])
    .map((word) => word.replace(/\.$/, ""))
    .filter((word) => /^v\d+(?:\.\d+)+$/.test(word));
}

// In Markdown links the destination, not a possibly ambiguous "#12" label,
// identifies the repository. Allow plain #12 only as a standalone local reference.
export function mentionsPull(description, repository, number) {
  const text = description.replace(/\[[^\]\n]*\]\(([^)\n]+)\)/g, " $1 ");
  const references = /(?:^|[\s(\[<,;:*`，。：（、])(?:https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/|([\w.-]+\/[\w.-]+)?#)(\d+)(?=$|[\s)\]>.,;:!*`，。：）、])/gi;
  for (const [, linked, qualified, id] of text.matchAll(references)) {
    const project = linked ?? qualified ?? repository;
    if (id === String(number) && project.toLowerCase() === repository.toLowerCase()) return true;
  }
  return false;
}

// Reject incomplete searches before touching the previous file. Filtering out
// private projects belongs after this check, since they may count in GitHub's total.
export function collectPages(load, count, identity) {
  const records = new Map();
  const cursors = new Set();
  let cursor = null;
  let expected;
  for (;;) {
    const page = load(cursor);
    const size = page?.[count];
    if (!Number.isSafeInteger(size) || size < 0 || !Array.isArray(page.nodes) || typeof page.pageInfo?.hasNextPage !== "boolean") {
      throw new Error("snapshot: invalid GitHub pagination response");
    }
    expected ??= size;
    if (size !== expected) throw new Error("snapshot: GitHub total changed between pages");
    for (const node of page.nodes) {
      const key = node && identity(node);
      if (!key || records.has(key)) throw new Error("snapshot: missing or duplicate GitHub record");
      records.set(key, node);
    }
    if (!page.pageInfo.hasNextPage) {
      if (records.size !== expected) throw new Error(`snapshot: GitHub returned ${records.size} of ${expected} items`);
      return [...records.values()];
    }
    cursor = page.pageInfo.endCursor;
    if (typeof cursor !== "string" || !cursor || cursors.has(cursor) || !page.nodes.length || records.size >= expected) {
      throw new Error("snapshot: inconsistent GitHub pagination cursor");
    }
    cursors.add(cursor);
  }
}

export function pullKey({ repository, number }) {
  if (!repository?.nameWithOwner || !Number.isSafeInteger(number) || number < 1) return null;
  return `${repository.nameWithOwner.toLowerCase()}#${number}`;
}

export function checkPublicUrls(records) {
  const seen = new Set();
  for (const { url } of records) {
    if (typeof url !== "string" || !url.startsWith("https://github.com/") || seen.has(url.toLowerCase())) {
      throw new Error("snapshot: missing or duplicate GitHub URL");
    }
    seen.add(url.toLowerCase());
  }
}
