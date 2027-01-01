import { expect, test, type Page } from "@playwright/test";

// The photos are drawn on a canvas, so what is on show is read from the opacity each of them is drawn with.
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    localStorage.setItem("portfolio-language", "zh");
    const shown = new Map<WebGLProgram, number>();
    const owner = new WeakMap<WebGLUniformLocation, WebGLProgram>();
    for (const { prototype } of [WebGLRenderingContext, WebGL2RenderingContext]) {
      const { getUniformLocation, uniform1f } = prototype;
      prototype.getUniformLocation = function (program, name) {
        const location = getUniformLocation.call(this, program, name);
        if (location && name === "uIntro") owner.set(location, program);
        return location;
      };
      prototype.uniform1f = function (location, value) {
        const program = location && owner.get(location);
        if (program) shown.set(program, value);
        uniform1f.call(this, location, value);
      };
    }
    Object.assign(window, { photosShown: () => [...shown.values()].filter((opacity) => opacity === 1).length });
  });
});

const photosShown = (page: Page) => page.evaluate(() => (window as unknown as { photosShown(): number }).photosShown());
const galleries = ".circular-gallery";
const middlePhoto = /\/desk-2026-blue-\d+\.webp/;

test("a photo that takes long does not hold up the others, and enters when it arrives", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(middlePhoto, async (route) => { await held; await route.continue(); });
  await page.goto("/desk");
  const home = page.locator(galleries).first();
  await expect(home).toHaveAttribute("data-intro-state", "complete", { timeout: 20_000 });
  await expect(home).not.toHaveAttribute("data-photos-ready", "true");
  const before = await photosShown(page);
  expect(before).toBeGreaterThan(0);
  const box = await home.boundingBox();
  release();
  await expect(home).toHaveAttribute("data-photos-ready", "true");
  await expect.poll(() => photosShown(page)).toBeGreaterThan(before);
  expect(await home.boundingBox()).toEqual(box);
});

test("a photo that cannot be loaded leaves the others alone", async ({ page }) => {
  await page.route(middlePhoto, (route) => route.abort());
  await page.goto("/desk");
  await expect(page.locator(galleries)).toHaveCount(2);
  for (const gallery of await page.locator(galleries).all()) {
    await expect(gallery).toHaveAttribute("data-photos-ready", "true", { timeout: 20_000 });
    await expect(gallery).toHaveAttribute("data-intro-state", "complete");
  }
  await expect.poll(() => photosShown(page)).toBeGreaterThan(0);
});

test("photos that arrive quickly still enter together", async ({ page }) => {
  await page.addInitScript(() => {
    const order: string[] = [];
    Object.assign(window, { order });
    new MutationObserver((records) => records.forEach(({ attributeName }) => order.push(attributeName!)))
      .observe(document, { subtree: true, attributes: true, attributeFilter: ["data-photos-ready", "data-resources-ready"] });
  });
  // Cached by the first visit, so the second one does not depend on how busy this computer is.
  await page.goto("/desk");
  await expect(page.locator(galleries).first()).toHaveAttribute("data-photos-ready", "true", { timeout: 20_000 });
  await page.reload();
  await expect(page.locator(`${galleries}[data-resources-ready="true"]`)).toHaveCount(2, { timeout: 20_000 });
  const order = await page.evaluate(() => (window as unknown as { order: string[] }).order);
  expect(order.lastIndexOf("data-photos-ready")).toBeLessThan(order.lastIndexOf("data-resources-ready"));
  expect(order[0]).toBe("data-photos-ready");
});
