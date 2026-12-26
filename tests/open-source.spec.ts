import { expect, test, type Page } from "@playwright/test";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const snapshotFile = path.join(root, "src/data/githubSnapshot.json");
const snapshot = JSON.parse(readFileSync(snapshotFile, "utf8")) as {
  capturedAt: string;
  pullRequests: Array<{ repository: string; number: number; title: string; url: string; acceptedAt: string; release: string | null; additions: number; deletions: number }>;
  repositories: Array<{ name: string; stars: number; forkOf: string | null }>;
  own: { totalStars: number; repositories: Array<{ name: string; url: string; stars: number }> };
};
const count = (value: number) => value.toLocaleString("en-US");
const day = (value: string) => value.slice(0, 10).replaceAll("-", ".");
const pullsOf = (repository: string) => snapshot.pullRequests.filter((pull) => pull.repository === repository);

async function open(page: Page, route = "/open-source", language = "zh") {
  await page.addInitScript((lang) => {
    localStorage.setItem("portfolio-color-mode", "light");
    localStorage.setItem("portfolio-language", lang);
    localStorage.setItem("portfolio-pointer-trail", "off");
  }, language);
  await page.goto(route, { waitUntil: "networkidle" });
}

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("every number and link comes from the snapshot", async ({ page }) => {
  await open(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("开源贡献");
  await expect(page.locator(".oss-totals dd")).toHaveText([
    count(snapshot.pullRequests.length), count(snapshot.repositories.length), count(snapshot.own.totalStars),
  ]);
  await expect(page.locator(".about-topline-status")).toContainText(snapshot.capturedAt);

  const lanes = await page.locator(".oss-lanes > li").evaluateAll((items) => items.map((item) => ({
    name: item.querySelector("h3")!.textContent!,
    fork: item.querySelector(".oss-fork")?.textContent ?? null,
    stars: item.querySelector(".oss-repo-stars")!.textContent!,
    count: item.querySelector(".oss-repo-count")!.textContent!,
    links: [...item.querySelectorAll<HTMLAnchorElement>(".oss-pulls a")].map((link) => ({
      href: link.getAttribute("href"), target: link.target, rel: link.rel, title: link.querySelector(".oss-pull-title")!.textContent, meta: link.querySelector(".oss-pull-meta")!.textContent,
    })),
  })));
  expect(lanes.map(({ name }) => name).sort()).toEqual(snapshot.repositories.map(({ name }) => name).sort());
  for (const lane of lanes) {
    const repository = snapshot.repositories.find(({ name }) => name === lane.name)!;
    const pulls = pullsOf(lane.name);
    // A fork says whose fork it is, so nothing reads as merged into the original project.
    expect(lane.fork).toBe(repository.forkOf ? `${repository.forkOf} 的分支` : null);
    expect(lane.stars).toContain(count(repository.stars));
    expect(lane.count).toBe(`${pulls.length} 个 PR`);
    expect(lane.links).toEqual([...pulls].reverse().map((pull) => ({
      href: pull.url,
      target: "_blank",
      rel: "noreferrer",
      title: pull.title,
      meta: `#${pull.number} ${day(pull.acceptedAt)} +${count(pull.additions)} −${count(pull.deletions)}${pull.release ? ` 随 ${pull.release} 发布` : ""}`,
    })));
  }

  const own = [...snapshot.own.repositories].sort((first, second) => second.stars - first.stars).slice(0, 6);
  expect(await page.locator(".oss-own li a").evaluateAll((links) => links.map((link) => link.getAttribute("href")))).toEqual(own.map(({ url }) => url));
  for (const [index, { name, stars }] of own.entries()) {
    await expect(page.locator(".oss-own li").nth(index)).toContainText(name);
    await expect(page.locator(".oss-own li").nth(index).locator(".oss-own-stars")).toContainText(count(stars));
  }
});

test("the rail fits one screen and a line names its pull request", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Phones get the list.");
  for (const [width, height] of [[1440, 900], [1280, 720]]) {
    await page.setViewportSize({ width, height });
    await open(page);
    expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight), `${width}x${height}`).toBeLessThanOrEqual(0);
    expect(await overflow(page)).toBeLessThanOrEqual(1);
  }

  // Every pull request has a column of its own, wide enough to point at.
  const columns = await page.locator(".oss-pulls > li").evaluateAll((items) => items
    .map((item) => item.getBoundingClientRect()).map(({ left, right }) => ({ left, right })).sort((first, second) => first.left - second.left));
  expect(columns).toHaveLength(snapshot.pullRequests.length);
  for (const [index, column] of columns.entries()) {
    expect(column.right - column.left).toBeGreaterThan(12);
    if (index) expect(column.left).toBeGreaterThanOrEqual(columns[index - 1].right - 0.5);
  }

  const card = page.locator(".oss-card");
  const latest = snapshot.pullRequests[snapshot.pullRequests.length - 1];
  await expect(card).toHaveAttribute("href", latest.url);
  await expect(card).toContainText("最近采用");

  const pull = snapshot.pullRequests[0];
  const line = page.locator(`.oss-pulls a[href="${pull.url}"]`);
  await line.hover();
  await expect(card).toHaveAttribute("href", pull.url);
  await expect(card.locator("strong")).toHaveText(pull.title);
  for (const part of [pull.repository, `#${pull.number}`, day(pull.acceptedAt)]) await expect(card).toContainText(part);
  await expect(card).not.toContainText("最近采用");
  // The marker comes to rest on the line.
  const centre = async (selector: string) => { const box = (await page.locator(selector).boundingBox())!; return box.x + box.width / 2; };
  const target = await centre(`.oss-pulls a[href="${pull.url}"]`);
  await expect.poll(async () => Math.abs(await centre(".oss-marker") - target)).toBeLessThan(1.5);

  // One that shipped in a release and was closed says so, and is drawn hollow.
  const shipped = snapshot.pullRequests.find(({ release }) => release)!;
  await page.locator(`.oss-pulls a[href="${shipped.url}"]`).hover();
  await expect(card).toHaveAttribute("href", shipped.url);
  await expect(card).toContainText(`随 ${shipped.release} 发布`);
  await expect(page.locator('.oss-pulls > [data-shipped="true"]')).toHaveCount(snapshot.pullRequests.filter(({ release }) => release).length);

  // Every column works from every lane.
  const missed = await page.evaluate(() => {
    const rows = [...document.querySelectorAll(".oss-lanes > li")].map((lane) => lane.getBoundingClientRect());
    return [...document.querySelectorAll<HTMLAnchorElement>(".oss-pulls a")].flatMap((link) => {
      const { left, width } = link.getBoundingClientRect();
      return rows.flatMap(({ top, height }, row) => [2, height / 2, height - 2]
        .filter((y) => document.elementFromPoint(left + width / 2, top + y)?.closest("a") !== link)
        .map((y) => `${link.pathname} from lane ${row} at ${y}`));
    });
  });
  expect(missed).toEqual([]);
  const other = snapshot.pullRequests[1];
  const x = await centre(`.oss-pulls a[href="${other.url}"]`);
  const lanes = (await page.locator(".oss-lanes").boundingBox())!;
  for (const y of [lanes.y + 6, lanes.y + lanes.height - 6]) {
    await page.mouse.move(x, y);
    await expect(card).toHaveAttribute("href", other.url);
    expect(await page.evaluate(([left, top]) => document.elementFromPoint(left, top)?.closest("a")?.getAttribute("href"), [x, y])).toBe(other.url);
  }
});

test("the keyboard reaches every pull request", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Keyboard use is checked on the rail.");
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  await page.locator(".oss-lanes h3 a").first().focus();
  const reached: Array<string | null> = [];
  for (let index = 0; index < snapshot.pullRequests.length + snapshot.repositories.length; index += 1) {
    await page.keyboard.press("Tab");
    reached.push(await page.evaluate(() => document.activeElement!.getAttribute("href")));
    if (index === 2) {
      const focused = page.locator(":focus");
      await expect(focused).toHaveCSS("outline-style", "solid");
      await expect(page.locator(".oss-card")).toHaveAttribute("href", reached[index]!);
    }
  }
  for (const { url } of snapshot.pullRequests) expect(reached).toContain(url);
  // The card repeats a link that is already in the list, so it is not a stop of its own.
  expect(reached).not.toContain(null);
  await expect(page.locator(".oss-card")).toHaveAttribute("tabindex", "-1");
  const pull = snapshot.pullRequests[0];
  await expect(page.getByRole("link", { name: `${pull.title} #${pull.number} ${day(pull.acceptedAt)}` })).toHaveCount(1);
});

test("a phone gets a plain list without sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [route, language] of [["/open-source", "zh"], ["/en/open-source", "en"]]) {
    await page.goto("about:blank");
    await open(page, route, language);
    expect(await overflow(page)).toBeLessThanOrEqual(1);
    await expect(page.locator(".oss-readout")).toBeHidden();
    const titles = page.locator(".oss-pull-title");
    await expect(titles).toHaveCount(snapshot.pullRequests.length);
    const boxes = await titles.evaluateAll((items) => items.map((item) => item.getBoundingClientRect()).map(({ width, height, right }) => ({ width, height, right })));
    for (const box of boxes) {
      expect(box.width).toBeGreaterThan(200);
      expect(box.height).toBeGreaterThan(14);
      expect(box.right).toBeLessThanOrEqual(390);
    }
  }
});

test("the English page has no Chinese", async ({ page }) => {
  await open(page, "/en/open-source", "en");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Open source");
  const chinese = await page.evaluate(() => {
    const found: string[] = [];
    const walker = document.createTreeWalker(document.querySelector("main")!, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      // A pull request keeps the title it has on GitHub.
      if (/[\u3400-\u9fff]/u.test(node.textContent!) && !node.parentElement!.closest(".oss-pull-title, .oss-card strong")) found.push(node.textContent!);
    }
    for (const element of document.querySelectorAll("main [aria-label], main [title]")) found.push(...[element.getAttribute("aria-label"), element.getAttribute("title")].filter((value) => /[\u3400-\u9fff]/u.test(value ?? "")) as string[]);
    return found;
  });
  expect(chinese).toEqual([]);
  for (const { name, forkOf } of snapshot.repositories) {
    if (forkOf) await expect(page.locator(".oss-lanes > li").filter({ hasText: name }).locator(".oss-fork")).toHaveText(`Fork of ${forkOf}`);
  }
  const shipped = snapshot.pullRequests.find(({ release }) => release)!;
  await expect(page.locator(`.oss-pulls a[href="${shipped.url}"] .oss-pull-meta`)).toContainText(`Shipped in ${shipped.release}`);
});

test("reduced motion shows the finished drawing", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Phones have no rail.");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  expect(await page.locator(".oss-pulls i, .oss-readout").evaluateAll((items) => items.every((item) => getComputedStyle(item).animationName === "none"))).toBe(true);
  const pull = snapshot.pullRequests[0];
  await page.locator(`.oss-pulls a[href="${pull.url}"]`).focus();
  await expect(page.locator(".oss-card strong")).toHaveText(pull.title);
});

test("the project index and the about page lead here and keep their layout", async ({ page }, testInfo) => {
  const desktop = testInfo.project.name === "desktop";
  await open(page, "/projects");
  await expect(page.locator(".project-index .index-item")).toHaveCount(12);
  const row = await page.locator(".project-dna-heading > *").evaluateAll((items) => items.map((item) => item.getBoundingClientRect()).map(({ top, bottom }) => (top + bottom) / 2));
  expect(row).toHaveLength(3);
  expect(Math.max(...row) - Math.min(...row)).toBeLessThan(4);
  if (desktop) {
    // The helix still fills the page; the line above it takes no room.
    const [stage, section] = await page.evaluate(() => [".project-helix", ".project-dna-page"].map((selector) => {
      const { top, height } = document.querySelector(selector)!.getBoundingClientRect();
      return { top, height };
    }));
    expect(stage).toEqual(section);
    // An open project sheet still covers the line.
    const layer = () => page.locator(".project-dna-heading").evaluate((heading) => getComputedStyle(heading).zIndex);
    expect(await layer()).toBe("50");
    await page.locator(".project-card-link").first().focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(".project-paper-sheet")).toBeVisible();
    expect(await layer()).toBe("42");
    await page.keyboard.press("Escape");
    await expect(page.locator(".project-paper-sheet")).toHaveCount(0);
  }
  await page.locator(".project-dna-link").click();
  await expect(page).toHaveURL(/\/open-source$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("开源贡献");
  // The page belongs to /about: the navigation says so and the way back leads there.
  if (desktop) await expect(page.locator('.desktop-nav a[aria-current="page"]')).toHaveText("关于");
  await page.locator(".sub-back").click();
  await expect(page).toHaveURL(/\/about$/);

  await page.goto("/about", { waitUntil: "networkidle" });
  if (desktop) expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0);
  const link = page.getByRole("link", { name: `开源贡献 ${snapshot.pullRequests.length} 个被采用的 PR` });
  await link.click();
  await expect(page).toHaveURL(/\/open-source$/);
});

test.describe("scripts/snapshot-github.mjs", () => {
  // A stand-in for the GitHub CLI, first on PATH.
  function withFakeGh(script: string, check: (env: NodeJS.ProcessEnv) => void) {
    const folder = mkdtempSync(path.join(os.tmpdir(), "fake-gh-"));
    try {
      writeFileSync(path.join(folder, "gh"), `#!${process.execPath}\n${script}`);
      chmodSync(path.join(folder, "gh"), 0o755);
      check({ ...process.env, PATH: `${folder}${path.delimiter}${process.env.PATH}` });
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  }

  test("leaves the committed file alone when GitHub cannot be reached", async ({}, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "No page involved.");
    const before = readFileSync(snapshotFile, "utf8");
    withFakeGh('console.error("could not connect"); process.exit(1);', (env) => {
      const result = spawnSync(process.execPath, ["scripts/snapshot-github.mjs"], { cwd: root, env, encoding: "utf8" });
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain("could not connect");
    });
    expect(readFileSync(snapshotFile, "utf8")).toBe(before);
  });

  const pageInfo = { hasNextPage: false, endCursor: null };
  const pull = (number: number, extra: object = {}) => ({
    number, title: "t", url: `https://github.com/a/b/pull/${number}`, mergedAt: "2026-01-01T00:00:00Z", closedAt: "2026-01-02T00:00:00Z", additions: 1, deletions: 1, comments: { nodes: [] },
    repository: { nameWithOwner: "a/b", isPrivate: false, stargazerCount: 1, owner: { login: "a" }, parent: null }, ...extra,
  });
  const hidden = { repository: { nameWithOwner: "a/hidden", isPrivate: true, stargazerCount: 1, owner: { login: "a" }, parent: null } };
  const own = (name: string, isPrivate: boolean) => ({ name, url: "https://github.com/x", isPrivate, stargazerCount: 5, pushedAt: "2026-01-01T00:00:00Z", primaryLanguage: null });
  function dryRun(merged: object[], closed: object[], notes: Record<string, string>) {
    const search = (nodes: object[]) => ({ data: { search: { issueCount: nodes.length, pageInfo, nodes } } });
    const replies = { merged: search(merged), closed: search(closed), notes, user: { data: { user: { repositories: { totalCount: 2, pageInfo, nodes: [own("open", false), own("hidden", true)] } } } } };
    let output = "";
    withFakeGh(`const r = ${JSON.stringify(replies)}; const args = process.argv.join(" "); const tag = /tag=(\\S+)/.exec(args)?.[1];
      const reply = tag ? { data: { repository: { release: r.notes[tag] === undefined ? null : { description: r.notes[tag] } } } } : args.includes("is:unmerged") ? r.closed : args.includes("is:merged") ? r.merged : r.user;
      console.log(JSON.stringify(reply));`, (env) => {
      output = execFileSync(process.execPath, ["scripts/snapshot-github.mjs", "--dry-run"], { cwd: root, env, encoding: "utf8" });
    });
    return output;
  }

  test("drops private repositories even if GitHub returns them", async ({}, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "No page involved.");
    expect(dryRun([pull(1), pull(2, hidden)], [], {})).toContain("1 merged and 0 shipped pull requests in 1 repositories, 5 stars on 1 own repositories");
  });

  test("counts a closed pull request only when the release a maintainer names lists it", async ({}, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "No page involved.");
    const said = (body: string, authorAssociation = "OWNER") => ({ comments: { nodes: [{ authorAssociation, body }] } });
    const notes = { "v1.2.0": "Thanks for #10 and https://github.com/a/b/pull/11, and #130.", "v1.3.0": "Nothing of note." };
    const run = (...closed: object[]) => dryRun([pull(1)], closed, notes);
    expect(run(pull(10, said("Shipped in `v1.2.0`.")), pull(11, said("Integrated into v1.2.0", "MEMBER")))).toContain("1 merged and 2 shipped");
    for (const [why, closed] of Object.entries({
      "no comment": pull(10),
      "someone else's word": pull(10, said("This is in v1.2.0", "NONE")),
      "notes without it": pull(10, said("Shipped in v1.3.0")),
      "a longer number in the notes": pull(13, said("Shipped in v1.2.0")),
      "no such release": pull(10, said("Shipped in v9.9.9")),
      "a version to retest on": pull(10, said("Closing as stale, reopen if it still happens on `v1.2.0+`")),
      "a private repository": pull(10, { ...said("Shipped in v1.2.0"), ...hidden }),
    })) expect(run(closed), why).toContain("1 merged and 0 shipped");
  });
});
