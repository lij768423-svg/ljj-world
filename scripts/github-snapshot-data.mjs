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

// ---- Which closed pull requests count ----
// src/data/closedPulls.json is edited by hand. GitHub cannot say that a maintainer took the code in and closed the
// pull request, so the script only looks for evidence and the file has the last word.

const pullName = /^([\w.-]+\/[\w.-]+)#([1-9]\d*)$/;

/**
 * Reads the decisions for one account, by the pull request's present name ("owner/repo#1"). Throws on anything it does
 * not understand, so a typo cannot drop a pull request. An entry may use a former name of the project.
 */
export function readDecisions(text, user, currentName = ({ name }) => name) {
  let file;
  try {
    file = JSON.parse(text);
  } catch (error) {
    throw new Error(`closedPulls.json is not valid JSON: ${error.message}`);
  }
  const accepted = new Map();
  const declined = new Map();
  if (file?.user !== user) return { accepted, declined };
  if (!Array.isArray(file.accepted) || !Array.isArray(file.declined)) throw new Error("closedPulls.json needs an accepted and a declined list");
  for (const [list, entries] of [[accepted, file.accepted], [declined, file.declined]]) {
    for (const entry of entries) {
      if (typeof entry?.pull !== "string" || !pullName.test(entry.pull)) throw new Error(`closedPulls.json: "${entry?.pull}" is not owner/repository#number`);
      const [, name, number] = entry.pull.match(pullName);
      // A name that leads nowhere stays as written: an accepted one is then reported as missing.
      const key = `${currentName({ name }) ?? name}#${number}`.toLowerCase();
      if (accepted.has(key) || declined.has(key)) throw new Error(`closedPulls.json lists ${entry.pull} twice`);
      for (const field of ["release", "commit"]) {
        if (entry[field] != null && (typeof entry[field] !== "string" || !entry[field])) throw new Error(`closedPulls.json: ${field} of ${entry.pull} must be text or null`);
      }
      list.set(key, entry);
    }
  }
  return { accepted, declined };
}

const maintainers = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);
// Said about code that went in. "merge" alone is not here: "so we can merge focused changes quickly" closes stale ones.
const takenInWords = /\b(?:merged (?:in|as|via|through|by hand|manually)|(?:has been|was|now|is) (?:merged|integrated|included|applied)|integrated (?:in|as)|shipped|landed|incorporated|cherry[- ]?picked|picked (?:this |it )?up|ported|folded in|released in|included in|this is in|is in v?\d)|已(?:经)?(?:合并|合入|并入|采纳|采用|收录)|(?:合并|合入|并入|收录)(?:到|进|于)/i;

/** The releases a comment names. A bare "2.7.2" counts when the project has such a release. */
export function namedReleases(body, releases) {
  const known = new Set(releases.map(({ tag }) => tag));
  const tags = releaseTags(body).filter((tag) => known.has(tag));
  if (tags.length) return [...new Set(tags)];
  const bare = (body.match(/(?<![\w.+-])\d[\w.+-]*/g) ?? []).map((word) => word.replace(/\.$/, "")).filter((word) => /^\d+(?:\.\d+)+$/.test(word));
  return [...new Set(bare.flatMap((word) => [word, `v${word}`].filter((tag) => known.has(tag))))];
}

/**
 * Signs that a closed pull request was taken in, and what they suggest to write down. `commits` are commits on the
 * project's default branch that refer to it. The release is only suggested when that release's notes list the number.
 */
export function takenInEvidence({ repository, number, comments }, { user, releases, commits }) {
  const evidence = [];
  const listing = releases.filter(({ notes }) => mentionsPull(notes, repository.nameWithOwner, number)).map(({ tag }) => tag);
  const named = [];
  for (const { author, authorAssociation, body, url } of comments.nodes) {
    if (!maintainers.has(authorAssociation) || author?.login === user) continue;
    const tags = namedReleases(body, releases);
    if (!tags.length && !takenInWords.test(body)) continue;
    named.push(...tags);
    const quote = body.replace(/\s+/g, " ").trim();
    evidence.push({ kind: "comment", text: quote.length > 200 ? `${quote.slice(0, 200)}…` : quote, url });
  }
  for (const tag of listing) evidence.push({ kind: "release-notes", text: tag, url: `https://github.com/${repository.nameWithOwner}/releases/tag/${encodeURIComponent(tag)}` });
  for (const { oid, abbreviatedOid, messageHeadline } of commits) evidence.push({ kind: "commit", text: `${abbreviatedOid} ${messageHeadline}`, url: `https://github.com/${repository.nameWithOwner}/commit/${oid}` });
  const release = named.find((tag) => listing.includes(tag)) ?? listing[0] ?? null;
  return { evidence, release, commit: release ? null : commits[0]?.abbreviatedOid ?? null };
}

// ---- Is the new list believable ----

/**
 * Finds the present name of a project that an older file calls by `name`. `found` are the projects ({ id, name }) in
 * GitHub's answer, `lookUp` asks GitHub which id a name leads to now; a former name leads to the renamed project, until
 * somebody else takes that name.
 *
 * The id decides wherever the older file has one, even against an equal name: a new project under a freed name is another
 * project. Null means that GitHub's answer does not have the project.
 */
export function currentNames(found, lookUp) {
  const byId = new Map(found.map(({ id, name }) => [id, name]));
  const byName = new Map(found.map(({ name }) => [name.toLowerCase(), name]));
  const looked = new Map();
  return ({ id, name }) => {
    if (id != null) return byId.get(id) ?? null;
    const key = name.toLowerCase();
    if (byName.has(key)) return byName.get(key);
    if (!looked.has(key)) looked.set(key, byId.get(lookUp(name)) ?? null);
    return looked.get(key);
  };
}

/**
 * What the new snapshot lost compared with an older one. `explained` holds the keys ("owner/repo#1") of pull requests
 * that are closed on GitHub and not confirmed: those leave the page on purpose. Anything else that vanished, or a star
 * count that collapsed, is more likely a bad answer from GitHub. A renamed project is no loss:
 * `renamed` lists those. `dropped` are the explained ones, `added` the new ones.
 */
export function suspiciousLosses(previous, next, { explained = new Set(), currentName = ({ name }) => name } = {}) {
  const problems = [];
  const keys = new Set(next.pullRequests.map(({ url }) => keyOfUrl(url)));
  const ids = new Map((previous?.repositories ?? []).map(({ id, name }) => [name.toLowerCase(), id]));
  const renamed = new Map();
  const dropped = [];
  const kept = new Set();
  const lost = (previous?.pullRequests ?? []).filter(({ url }) => {
    const [before, number] = keyOfUrl(url).split("#");
    const name = currentName({ id: ids.get(before), name: before });
    if (!name) return true;
    const key = `${name}#${number}`.toLowerCase();
    if (name.toLowerCase() !== before) renamed.set(before, name);
    if (keys.has(key)) {
      kept.add(key);
      return false;
    }
    if (explained.has(key)) dropped.push(url);
    return !explained.has(key);
  });
  if (lost.length) problems.push(`${lost.length} pull request(s) are missing from the new list: ${lost.map(({ url }) => url).join(" ")}`);
  const [before, after] = [previous?.own?.totalStars, next.own.totalStars];
  if (before >= 50 && after < before * 0.7) problems.push(`stars on my own repositories fell from ${before} to ${after}`);
  return { problems, renamed: [...renamed], dropped, added: next.pullRequests.filter(({ url }) => !kept.has(keyOfUrl(url))) };
}

export const keyOfUrl = (url) => url.toLowerCase().replace("https://github.com/", "").replace("/pull/", "#");
