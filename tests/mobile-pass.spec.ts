import { expect, test, type Page } from "@playwright/test";

const SIZES = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
];
const ROUTES = ["/", "/projects", "/systems", "/desk", "/blog", "/about", "/resume", "/open-source", "/blog/spa-crawlable-pages"];
const LANGUAGES = ["zh", "en"] as const;

async function prepare(page: Page, language: "zh" | "en" = "zh") {
  await page.addInitScript((value) => {
    localStorage.setItem("portfolio-language", value);
    localStorage.setItem("portfolio-color-mode", "light");
    localStorage.setItem("portfolio-pointer-trail", "off");
  }, language);
}

const address = (route: string, language: "zh" | "en") => (language === "en" ? `/en${route === "/" ? "/" : route}` : route);

/** Resizes and waits until the page has been laid out at the new size. */
async function resize(page: Page, size: { width: number; height: number }) {
  await page.setViewportSize(size);
  await page.waitForFunction((width) => innerWidth === width, size.width);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
}

/** Text that the screen or a clipping box cuts off sideways, and text under `smallest` pixels. */
function readText(page: Page, smallest: number) {
  return page.evaluate((limit) => {
    const cut: string[] = [];
    const small: string[] = [];
    const walker = document.createTreeWalker(document.querySelector("#root")!, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent!.trim();
      const parent = node.parentElement!;
      if (!text || parent.closest(".sr-only, svg") || !parent.checkVisibility({ visibilityProperty: true })) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const box = range.getBoundingClientRect();
      if (box.width < 2) continue;
      if (parseFloat(getComputedStyle(parent).fontSize) < limit) small.push(`${parent.className || parent.tagName}: ${text.slice(0, 30)}`);
      let left = 0;
      let right = document.documentElement.clientWidth;
      for (let box: HTMLElement | null = parent; box && box !== document.body; box = box.parentElement) {
        const overflow = getComputedStyle(box).overflowX;
        if (overflow === "auto" || overflow === "scroll") { left = -Infinity; right = Infinity; break; }
        if (overflow === "visible") continue;
        const edge = box.getBoundingClientRect();
        left = Math.max(left, edge.left);
        right = Math.min(right, edge.right);
      }
      if (box.left < left - 1.5 || box.right > right + 1.5) cut.push(`${text.slice(0, 30)} [${Math.round(box.left)}, ${Math.round(box.right)}]`);
    }
    return { cut, small, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  }, smallest);
}

test.describe("phones", () => {
  test.beforeEach(({}, testInfo) => test.skip(testInfo.project.name !== "mobile", "Phone layout only."));

  for (const language of LANGUAGES) {
    for (const route of ROUTES) {
      test(`${address(route, language)} cuts no text off and sets none too small`, async ({ page }) => {
        await page.emulateMedia({ reducedMotion: "reduce" });
        await prepare(page, language);
        await page.goto(address(route, language), { waitUntil: "networkidle" });
        await expect(page.locator("h1").first()).toBeAttached();
        for (const size of SIZES) {
          await resize(page, size);
          // The five server tabs share one row, so theirs are 11px.
          const text = await readText(page, route === "/systems" ? 11 : 12);
          expect(text, `${size.width}px`).toEqual({ cut: [], small: [], overflow: 0 });
        }
      });
    }
  }

  test("what opens with a tap is as readable as the page it opens from", async ({ page }) => {
    test.setTimeout(90_000);
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const language of LANGUAGES) {
      await prepare(page, language);
      const check = async (state: string, smallest = 12) => {
        for (const size of SIZES) {
          await resize(page, size);
          expect(await readText(page, smallest), `${language}, ${state}, ${size.width}px`).toEqual({ cut: [], small: [], overflow: 0 });
        }
      };
      await page.goto(address("/systems", language), { waitUntil: "networkidle" });
      await page.locator(".server-mobile-categories button").nth(1).tap();
      await expect(page.locator(".server-mobile-services")).toBeVisible();
      await check("server group", 11);
      await page.locator(".server-mobile-services > ul button").nth(1).tap();
      const detail = page.locator(".server-mobile-service-detail");
      await expect(detail).toBeVisible();
      await check("service", 11);
      await resize(page, { width: 360, height: 800 });
      const gaps = await detail.locator("dl > div").evaluateAll((rows) => rows.map((row) => {
        const range = document.createRange();
        range.selectNodeContents(row.querySelector("dt")!);
        return row.querySelector("dd")!.getBoundingClientRect().left - range.getBoundingClientRect().right;
      }));
      expect(Math.min(...gaps), `${language}: a label ends before its value`).toBeGreaterThanOrEqual(8);

      await page.goto(address("/projects", language), { waitUntil: "networkidle" });
      await page.locator(".project-card-link").nth(1).tap();
      await expect(page.locator(".project-paper-sheet")).toBeVisible();
      await check("project paper");

      await page.goto(address("/open-source", language), { waitUntil: "networkidle" });
      await page.locator(".oss-toggle").first().tap();
      await page.locator(".oss-unfold").tap();
      await check("open-source list");
    }
  });

  test("the twelve projects sit two to a row, whole, in about two screens", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const language of LANGUAGES) {
      await prepare(page, language);
      await page.goto(address("/projects", language), { waitUntil: "networkidle" });
      for (const size of SIZES) {
        await resize(page, size);
        const where = `${language}, ${size.width}px`;
        const cards = await page.locator(".project-card-surface").evaluateAll((surfaces) => surfaces.map((surface) => {
          const card = surface.getBoundingClientRect();
          const words = Array.from(surface.querySelectorAll("h2, .helix-poster-caption > span")).map((text) => {
            const range = document.createRange();
            range.selectNodeContents(text);
            return range.getBoundingClientRect();
          });
          return {
            left: card.left, right: card.right, top: card.top + scrollY, bottom: card.bottom + scrollY,
            inside: words.every((word) => word.left >= card.left && word.right <= card.right && word.bottom <= card.bottom - 6),
          };
        }));
        expect(cards, where).toHaveLength(12);
        for (let index = 0; index < 12; index += 2) {
          const [first, second] = [cards[index], cards[index + 1]];
          expect(second.left, where).toBeGreaterThanOrEqual(first.right + 8);
          expect(second.top, where).toBeCloseTo(first.top, 0);
          expect(second.bottom, where).toBeCloseTo(first.bottom, 0);
        }
        expect(cards.every((card) => card.inside), `${where}: words stay inside their card`).toBe(true);
        expect(Math.max(...cards.map((card) => card.right)), where).toBeLessThanOrEqual(size.width - 15);
        expect(cards[11].bottom, `${where}: all in about two screens`).toBeLessThanOrEqual(size.height * 2.1);
        await expect(page.locator(".project-dna-link")).toBeInViewport({ ratio: 1 });
      }
    }
  });

  test("the link to all repositories shows whole in English", async ({ page }) => {
    await prepare(page, "en");
    await page.goto("/en/open-source", { waitUntil: "networkidle" });
    for (const size of SIZES) {
      await resize(page, size);
      const box = (await page.locator(".oss-more").boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(size.width - 15);
    }
  });

  test("the home portrait stands clear of the buttons at the bottom of the first screen", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const language of LANGUAGES) {
      await prepare(page, language);
      await page.goto(address("/", language), { waitUntil: "networkidle" });
      for (const size of SIZES) {
        await resize(page, size);
        const actions = (await page.locator(".hero-actions").boundingBox())!;
        const portrait = (await page.locator(".hero-portrait").boundingBox())!;
        const hero = (await page.locator(".hero-intro").boundingBox())!;
        expect(portrait.y).toBeGreaterThanOrEqual(actions.y + actions.height);
        expect(Math.abs(portrait.y + portrait.height - hero.y - hero.height)).toBeLessThanOrEqual(1);
      }
    }
  });

  test("the life photos and the featured cards stay on the screen, and the cards hold still", async ({ page }) => {
    await prepare(page, "en");
    await page.goto("/en/", { waitUntil: "networkidle" });
    await expect(page.locator("body")).not.toHaveClass(/home-intro-active/, { timeout: 8_000 });
    for (const size of SIZES) {
      await resize(page, size);
      const edges = await page.locator(".about-sticker, .favorite-project").evaluateAll((items) => items.map((item) => {
        const box = item.getBoundingClientRect();
        return [box.left, box.right];
      }));
      expect(edges).toHaveLength(8);
      for (const [left, right] of edges) {
        expect(left).toBeGreaterThanOrEqual(8);
        expect(right).toBeLessThanOrEqual(size.width - 8);
      }
    }
    const shown = () => page.locator("[data-featured-project]").evaluateAll((cards) => cards.map((card) => card.getAttribute("data-featured-project")));
    await page.locator(".favorite-projects-grid").scrollIntoViewIfNeeded();
    const before = await shown();
    await page.waitForTimeout(7_000); // longer than one swap (6 s)
    expect(await shown()).toEqual(before);
  });

  test("the header and the menu stay in view on a scrolled page, and the page keeps its place", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await prepare(page);
    await resize(page, { width: 390, height: 460 });
    // A plain tap: locator.tap() scrolls the page itself before it touches anything.
    const tapToggle = async () => {
      const box = (await page.locator(".menu-toggle").boundingBox())!;
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    };
    for (const route of ["/", "/projects", "/systems", "/blog", "/about", "/resume", "/open-source"]) {
      await page.goto(route, { waitUntil: "networkidle" });
      await page.evaluate(() => window.scrollTo({ top: 300, behavior: "instant" }));
      const header = page.locator(".site-header");
      expect((await header.boundingBox())!.y, route).toBe(0);
      await tapToggle();
      const menu = page.locator(".site-menu");
      await expect(menu).toBeVisible();
      expect((await header.boundingBox())!.y, `${route}, menu open`).toBe(0);
      expect((await menu.boundingBox())!.y, route).toBe(64);
      const offCentre = await menu.locator(".flowing-menu-item").evaluateAll((items) => items.map((item) => {
        const label = item.querySelector(".flowing-menu-link")!.getBoundingClientRect();
        const row = item.getBoundingClientRect();
        return Math.abs(label.top + label.height / 2 - (row.top + row.height / 2));
      }));
      expect(Math.max(...offCentre), `${route}: labels sit in the middle of their rows`).toBeLessThanOrEqual(2);
      // Six rows do not fit 396px: the last one is reached by scrolling the menu, not the page.
      const last = menu.getByRole("link").last();
      await menu.evaluate((element) => element.scrollTo({ top: element.scrollHeight, behavior: "instant" }));
      await expect(last).toBeInViewport({ ratio: 0.9 });
      const stopped = await page.evaluate(() => {
        const touch = new Touch({ identifier: 1, target: document.querySelector("main")!, clientX: 100, clientY: 300 });
        const move = new TouchEvent("touchmove", { cancelable: true, bubbles: true, touches: [touch] });
        document.querySelector("main")!.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: [touch] }));
        document.querySelector("main")!.dispatchEvent(move);
        return move.defaultPrevented;
      });
      expect(stopped, `${route}: a drag on the page behind is stopped`).toBe(true);
      await tapToggle();
      await expect(menu).toHaveCount(0);
      expect(await page.evaluate(() => window.scrollY), route).toBe(300);
      expect((await header.boundingBox())!.y, `${route}, menu closed`).toBe(0);
    }
  });

  test("the desk photo opens at full width with the arrows clear of the words", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await prepare(page, "en");
    await page.goto("/en/desk", { waitUntil: "networkidle" });
    await expect(page.locator(".circular-gallery").first()).toHaveAttribute("data-intro-state", "complete", { timeout: 8_000 });
    await page.touchscreen.tap(195, 260);
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    for (const size of SIZES) {
      await resize(page, size);
      await expect.poll(async () => (await dialog.locator("img").boundingBox())?.width).toBeGreaterThanOrEqual(size.width - 33);
      const words = (await dialog.locator("figcaption").boundingBox())!;
      for (const arrow of await dialog.locator(".desk-lightbox-arrow").all()) {
        expect((await arrow.boundingBox())!.y).toBeGreaterThanOrEqual(words.y + words.height);
      }
    }
    await dialog.locator(".desk-lightbox-arrow.is-next").tap();
    await expect(dialog.locator(".desk-lightbox-count")).toContainText("02 /");
  });

  test("a long caption under the blog pile stays below it", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await prepare(page, "en");
    await resize(page, SIZES[0]);
    await page.goto("/en/blog", { waitUntil: "networkidle" });
    const pile = (await page.locator(".blog-cover-sheet.is-active").boundingBox())!;
    const caption = (await page.locator(".blog-console-caption > :first-child").boundingBox())!;
    expect(caption.y).toBeGreaterThanOrEqual(pile.y + pile.height + 12); // clear of the shadow as well
    const whole = (await page.locator(".blog-console-caption").boundingBox())!;
    const next = (await page.locator(".blog-console-signal").boundingBox())!;
    expect(whole.y + whole.height).toBeLessThanOrEqual(next.y + 1);
  });

  test("small links answer to a finger-sized area", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await prepare(page);
    const targets = {
      "/about": [".brand", ".about-topline-status", ".about-desk-link"],
      "/projects": [".project-dna-link"],
      "/open-source": [".sub-back", ".oss-more", ".oss-repo h3 > a", ".oss-unfold"],
      "/resume": [".resume-print", ".resume-contact dd a", ".resume-links a"],
      "/blog/spa-crawlable-pages": [".blog-back-link", ".blog-code-copy"],
    };
    for (const [route, selectors] of Object.entries(targets)) {
      await page.goto(route, { waitUntil: "networkidle" });
      for (const selector of selectors) {
        const target = page.locator(selector).first();
        await target.evaluate((element) => element.scrollIntoView({ block: "center", behavior: "instant" }));
        // 21px above and below the middle still belongs to the link.
        const hit = await target.evaluate((element) => {
          const box = element.getBoundingClientRect();
          const x = box.left + Math.min(box.width / 2, 20);
          const y = box.top + box.height / 2;
          return [-21, 0, 21].map((offset) => element.contains(document.elementFromPoint(x, y + offset)));
        });
        expect(hit, `${route} ${selector}`).toEqual([true, true, true]);
      }
    }
  });
});

test("the navigation never runs under the buttons beside it", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Window widths only.");
  for (const language of LANGUAGES) {
    await prepare(page, language);
    await page.goto(address("/about", language), { waitUntil: "networkidle" });
    for (const width of [768, 820, 861, 900, 960, 1024, 1080, 1100, 1180, 1184, 1219, 1220, 1280, 1440]) {
      await resize(page, { width, height: 800 });
      const gaps = await page.evaluate(() => {
        const nav = document.querySelector(".desktop-nav")!;
        if (getComputedStyle(nav).display === "none") return null;
        const links = [...nav.querySelectorAll("a")].map((link) => link.getBoundingClientRect());
        return [
          links[0].left - document.querySelector(".brand")!.getBoundingClientRect().right,
          document.querySelector(".github-link")!.getBoundingClientRect().left - links.at(-1)!.right,
        ];
      });
      if (width <= 860) {
        expect(gaps).toBeNull();
        await expect(page.locator(".menu-toggle")).toBeVisible();
      } else {
        expect(Math.min(...gaps!), `${language} at ${width}px`).toBeGreaterThanOrEqual(12);
      }
    }
  }
});
