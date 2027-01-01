import { expect, test, type Page } from "@playwright/test";
import { isFastLine, measuredMbps } from "../src/lib/lineSpeed";

const download = (from: number, to: number, bytes: number) => ({ responseStart: from, responseEnd: to, encodedBodySize: bytes, transferSize: bytes + 300 });
const fromCache = { responseStart: 10, responseEnd: 12, encodedBodySize: 900_000, transferSize: 0 };
// 250 KB in 2 s is 1 Mbps; in 0.1 s it is 20 Mbps.
const slow = [download(200, 2200, 250_000)];
const fast = [download(100, 200, 250_000)];

test.describe("line speed", () => {
  test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== "desktop", "Plain calculations."); });

  test("comes from what the page has downloaded", () => {
    expect(measuredMbps(slow)).toBeCloseTo(1, 1);
    expect(measuredMbps(fast)).toBeCloseTo(20, 0);
    // Two files side by side share the line.
    expect(measuredMbps([...slow, ...slow])).toBeCloseTo(2, 1);
    expect(measuredMbps([fromCache])).toBeNull();
    expect(measuredMbps([download(0, 1, 2_000)])).toBeNull();
  });

  test("counts as slow when saving data, and is unknown with everything cached", () => {
    expect(isFastLine(fast)).toBe(true);
    expect(isFastLine(slow)).toBe(false);
    // Long round trips make Chromium say 3g on a fast line.
    expect(isFastLine(fast, { effectiveType: "3g" })).toBe(true);
    expect(isFastLine(slow, { effectiveType: "4g" })).toBe(false);
    expect(isFastLine(fast, { saveData: true, effectiveType: "4g" })).toBe(false);
    expect(isFastLine(fast, { effectiveType: "2g" })).toBe(false);
    expect(isFastLine([fromCache])).toBeNull();
    expect(isFastLine([fromCache], { saveData: true })).toBe(false);
  });
});

const films = /\/assets\/flight[a-z-]*\//;

async function visit(page: Page, timings: object[], connection?: object) {
  const requests: string[] = [];
  page.on("request", (request) => { if (films.test(request.url())) requests.push(request.url()); });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(({ timings, connection }) => {
    localStorage.setItem("portfolio-language", "zh");
    const real = performance.getEntriesByType.bind(performance);
    performance.getEntriesByType = (type: string) => type === "resource" ? timings as PerformanceEntryList : real(type);
    Object.defineProperty(Navigator.prototype, "connection", { get: () => connection && Object.assign(new EventTarget(), connection) });
  }, { timings, connection });
  await page.goto("/systems", { waitUntil: "networkidle" });
  return requests;
}

test("models are downloaded ahead on a fast line only", async ({ page, context }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "The phone never downloaded them ahead.");
  const ahead = await visit(page, fast);
  await expect.poll(() => ahead.length, { timeout: 15_000 }).toBeGreaterThan(5);
  for (const [timings, connection] of [[slow, undefined], [fast, { saveData: true, effectiveType: "4g" }]] as const) {
    const other = await context.newPage();
    const requests = await visit(other, timings, connection);
    await other.waitForTimeout(4_000);
    expect(requests).toEqual([]);
    await other.close();
  }
});

test("with the page in the cache, one of the models tells the speed", async ({ page, context }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "The phone never downloaded them ahead.");
  // The page's own files say nothing; the first model file is timed as `trial`.
  const withTrial = async (target: Page, bytesPerMs: number) => {
    await target.addInitScript((rate) => {
      const entries = performance.getEntriesByType.bind(performance);
      const real = window.fetch;
      let trial: object | null = null;
      window.fetch = async (...request) => {
        const response = await real(...request);
        if (/\/assets\/flight/.test(String(request[0]))) trial ??= { responseStart: 0, responseEnd: 90_000 / rate, encodedBodySize: 90_000, transferSize: 90_300 };
        return response;
      };
      Object.defineProperty(performance, "getEntriesByType", { configurable: true, writable: false,
        value: (type: string) => type === "resource" ? (trial ? [trial] : []) : entries(type) });
    }, bytesPerMs);
    const requests: string[] = [];
    target.on("request", (request) => { if (films.test(request.url())) requests.push(request.url()); });
    await target.emulateMedia({ reducedMotion: "no-preference" });
    await target.goto("/systems", { waitUntil: "networkidle" });
    await target.waitForTimeout(3_000);
    return requests;
  };
  expect((await withTrial(page, 2_000)).length).toBeGreaterThan(5);
  // 100 bytes per ms is 0.8 Mbps. The two moments the page would download ahead share or repeat no more than the trial.
  expect((await withTrial(await context.newPage(), 100)).length).toBe(1);
});

test("a model opened on a slow line shows that it is loading", async ({ page }, testInfo) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(films, async (route) => { await held; await route.continue(); });
  await visit(page, slow);
  if (testInfo.project.name === "mobile") await page.locator(".server-mobile-categories button").nth(3).click();
  else await page.getByRole("button", { name: "聚焦 NVMe 数据模块" }).press("Enter");
  const loading = page.locator(".assembly-loading");
  await expect(loading).toBeVisible();
  await expect(loading).toContainText("正在加载模型");
  await expect(loading).toBeInViewport({ ratio: 1 });
  // Past the moment where a fast line would have given up on the film.
  await page.waitForTimeout(2_000);
  await expect(loading).toBeVisible();
  release();
  await expect(page.locator(".assembly").first()).toHaveAttribute("data-phase", "ready", { timeout: 20_000 });
  await expect(loading).toHaveCount(0);
});
