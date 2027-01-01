import { expect, test, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const snapshot = JSON.parse(readFileSync(path.join(root, "src/data/githubSnapshot.json"), "utf8")) as {
  pullRequests: Array<{ repository: string; release: string | null; commit: string | null }>;
  capturedAt: string;
  repositories: Array<{ id: number; name: string }>;
  own: { totalStars: number };
};
const email = "lij768423@gmail.com";

async function open(page: Page, route: string, language = "zh") {
  await page.addInitScript((lang) => {
    localStorage.setItem("portfolio-color-mode", "light");
    localStorage.setItem("portfolio-language", lang);
    localStorage.setItem("portfolio-pointer-trail", "off");
  }, language);
  await page.goto(route, { waitUntil: "networkidle" });
}

for (const [route, language, prefix] of [["/about", "zh", ""], ["/en/about", "en", "/en"]] as const) {
  test(`${route} leads to the resume, the open-source page and the email`, async ({ page }, testInfo) => {
    const desktop = testInfo.project.name === "desktop";
    for (const [width, height] of desktop ? [[1440, 900], [1280, 720]] : [[390, 844], [320, 640]]) {
      await page.setViewportSize({ width, height });
      await page.goto("about:blank");
      await open(page, route, language);
      const links = page.locator(".about-console-links a");
      expect(await links.evaluateAll((items) => items.map((item) => item.getAttribute("href")))).toEqual([`${prefix}/resume`, `${prefix}/open-source`, `mailto:${email}`]);
      await expect(links.nth(2)).toContainText(email);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
      const state = await page.evaluate(() => {
        const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
        return {
          gap: box(".about-console-links").top - box(".about-console-portrait").bottom,
          below: box(".about-console-links").bottom - window.innerHeight,
          clipped: [...document.querySelectorAll<HTMLElement>(".about-console-links strong")].filter((text) => text.scrollWidth > text.clientWidth).length,
        };
      });
      expect(state.gap, `${width}x${height}`).toBeGreaterThanOrEqual(8);
      expect(state.clipped).toBe(0);
      if (desktop) expect(state.below).toBeLessThanOrEqual(0);
    }
    await page.locator(".about-console-links a").first().click();
    await expect(page).toHaveURL(new RegExp(`${prefix}/resume$`));
    if (desktop) await expect(page.locator('.desktop-nav a[aria-current="page"]')).toHaveText(language === "en" ? "About" : "关于");
    await page.locator(".sub-back").click();
    await expect(page).toHaveURL(new RegExp(`${prefix}/about$`));
  });
}

test("the resume names a way to write and takes its counts from the snapshot", async ({ page }) => {
  await open(page, "/resume");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("ljj");
  await expect(page.locator(".resume-contact").getByRole("link", { name: email })).toHaveAttribute("href", `mailto:${email}`);
  const text = await page.locator(".resume-page").innerText();
  const takenIn = snapshot.pullRequests.filter(({ release, commit }) => release || commit).length;
  expect(text).toContain(`${snapshot.pullRequests.length} 个 PR 被 ${snapshot.repositories.length} 个外部仓库采用`);
  expect(text).toContain(`${snapshot.pullRequests.length - takenIn} 个直接合并，${takenIn} 个由维护者收下代码后关闭`);
  expect(text).toContain(`${snapshot.own.totalStars.toLocaleString("en-US")} star`);
  expect(text).toContain(`Strata 官方采用 ${snapshot.pullRequests.filter(({ repository }) => repository === "Niko1221/Strata").length} 个 PR`);
  // The résumé I send out has a phone number; the public page must not.
  expect(text.replace(/[\s-]/g, "")).not.toMatch(/(?<!\d)1[3-9]\d{9}(?!\d)/);
  // It goes by a handle, so nothing may lead to the papers: their pages name the authors.
  expect(await page.locator(".resume-page").innerHTML()).not.toMatch(/doi\.org|\bissn\b|proceedings/iu);
  for (const link of await page.locator(".resume-page a[href^='http']").all()) {
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", /noreferrer/);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});

test("the counts of each project follow its id when it is renamed, and never fall to zero", async ({ page }) => {
  const count = (name: string) => snapshot.pullRequests.filter(({ repository }) => repository === name).length;
  const maya = count("mw00/MayaEngine");
  const grok2api = count("chenyme/grok2api");
  expect(Math.min(maya, grok2api)).toBeGreaterThan(0);
  const rename = (value: unknown, from: string, to: string) => JSON.parse(JSON.stringify(value).replaceAll(from, to)) as typeof snapshot;
  const tomorrow = { ...snapshot, capturedAt: "2099-01-02", updatedAt: "2099-01-02T12:40:00Z" };
  const without = (name: string) => ({ ...tomorrow, pullRequests: tomorrow.pullRequests.filter(({ repository }) => repository !== name), repositories: tomorrow.repositories.filter((repository) => repository.name !== name) });
  for (const [why, data] of Object.entries({
    "as it is": tomorrow,
    renamed: rename(tomorrow, "mw00/MayaEngine", "someone/NextEngine"),
    "a file without ids": { ...tomorrow, repositories: tomorrow.repositories.map(({ id: _id, ...rest }) => rest) },
    "a file without the project": without("mw00/MayaEngine"),
  })) {
    await page.unroute("**/data/github.json");
    await page.route("**/data/github.json", (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify(data) }));
    await open(page, "/resume");
    const text = await page.locator(".resume-page").innerText();
    expect(text, why).toContain(`MayaEngine 采用 ${maya} 个`);
    expect(text, why).toContain(`上游采用了 ${grok2api} 个 PR`);
    expect(text, why).toContain(`${data.pullRequests.length} 个 PR 被 ${data.repositories.length} 个外部仓库采用`);
  }
});

test("the English resume has no Chinese", async ({ page }) => {
  await open(page, "/en/resume", "en");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("ljj");
  expect(await page.locator("main").innerText()).not.toMatch(/[\u3400-\u9fff]/u);
});

test("the running lights stay in the margins, clear of the words", async ({ page }) => {
  await open(page, "/resume");
  const crossed = await page.evaluate(() => {
    const rails = [...document.querySelectorAll(".global-flow-light-rail")].map((rail) => rail.getBoundingClientRect());
    const words = [...document.querySelectorAll(".resume-page :is(h1, h2, h3, p, li, dt, dd, a, button)")].map((item) => item.getBoundingClientRect());
    // The bottom one lies along the lower edge of the window, where a longer page scrolls past.
    return rails.filter(({ bottom }) => bottom < innerHeight - 1).flatMap((rail) => words.filter((word) =>
      word.width > 1 && word.left < rail.right && word.right > rail.left && word.top < rail.bottom && word.bottom > rail.top)).length;
  });
  expect(crossed).toBe(0);
});

test("a 1440×900 window holds the whole resume", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "The desktop layout only.");
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "/resume");
  // The words fit whatever the fonts of the machine; the frame around them may go a few pixels over.
  expect(await page.locator(".resume-body").evaluate((body) => body.getBoundingClientRect().bottom)).toBeLessThanOrEqual(900);
});

for (const [route, language] of [["/resume", "zh"], ["/en/resume", "en"]] as const) {
  test(`${route} prints on one A4 page, in ink on white, with nothing under 9pt`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Paper is the same from any device.");
    await page.addInitScript(() => { window.print = () => { document.title = "printed"; }; });
    await open(page, route, language);
    await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
    await page.locator(".resume-print").click();
    await expect(page).toHaveTitle("printed");

    const pdf = (await page.pdf({ preferCSSPageSize: true })).toString("latin1");
    expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
    const [, width, height] = pdf.match(/\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/)!.map(Number);
    // A4 is 595.28 × 841.89pt; Chromium rounds to whole pixels.
    expect(Math.abs(width - 595.28)).toBeLessThan(1.5);
    expect(Math.abs(height - 841.89)).toBeLessThan(1.5);

    // The width between the margins: 210mm less 14mm on either side.
    await page.setViewportSize({ width: 688, height: 1036 });
    await page.emulateMedia({ media: "print" });
    await expect(page.locator(".site-header")).toBeHidden();
    await expect(page.locator(".resume-print")).toBeHidden();
    const print = await page.evaluate(() => {
      const shown = [...document.querySelectorAll<HTMLElement>(".resume-page *")].filter((item) => item.checkVisibility() && !item.closest(".sr-only")
        && [...item.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim()));
      return {
        smallest: Math.min(...shown.map((item) => parseFloat(getComputedStyle(item).fontSize))) * 0.75,
        color: getComputedStyle(document.querySelector(".resume-page h1")!).color,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        roleOverBox: document.querySelector(".resume-lead > div")!.scrollWidth - document.querySelector(".resume-lead > div")!.clientWidth,
      };
    });
    expect(print.smallest).toBeGreaterThanOrEqual(8.99);
    expect(print.color).toBe("rgb(18, 18, 16)");
    expect(print.overflow).toBeLessThanOrEqual(0);
    expect(print.roleOverBox).toBeLessThanOrEqual(0);
  });
}

test("the email is in the HTML itself and Cloudflare is told to leave it", async ({}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "No page involved.");
  test.skip(!existsSync(path.join(root, "dist/resume/index.html")), "dist/ is missing; run `npm run build` first");
  for (const file of ["resume", "about", "en/resume", "en/about"]) {
    const html = readFileSync(path.join(root, "dist", file, "index.html"), "utf8");
    expect(html).toMatch(new RegExp(`<!--email_off--><a href="mailto:${email}">[\\s\\S]*?${email}[\\s\\S]*?</a><!--/email_off-->`));
  }
});
