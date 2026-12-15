import { expect, test } from "@playwright/test";

for (const theme of ["light", "dark"] as const) {
  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    test(`server overview returns smoothly in ${theme} with ${reducedMotion} motion`, async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== "desktop", "This covers the desktop exploded server overview.");
      test.setTimeout(45_000);
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.emulateMedia({ reducedMotion });
      await page.addInitScript((savedTheme) => {
        localStorage.setItem("portfolio-language", "zh");
        localStorage.setItem("portfolio-color-mode", savedTheme);
        localStorage.setItem("portfolio-pointer-trail", "off");
      }, theme);
      await page.goto("/systems", { waitUntil: "networkidle" });
      const story = page.locator(".server-story");
      const overview = story.locator(".server-story-overview-copy");
      await expect(overview).toHaveCSS("opacity", "1");

      // The overview fade is driven by document.timeline, not a CSS transition.
      // Slow just the return trip so the short fade is observable on software-rendered CI.
      const timeline = await page.context().newCDPSession(page);
      await timeline.send("Animation.enable");
      for (const trigger of [
        "聚焦 GPU 与 AI 模块",
        "聚焦 CPU 与内存模块",
        "聚焦 NVMe 数据模块",
        "聚焦 Docker 容器模块",
        "聚焦网络与入口模块",
      ]) {
        await story.getByRole("button", { name: trigger }).locator(".machine-module-action").click();
        await expect(story).toHaveAttribute("data-story-exploded", "true");
        // The overview copy stays mounted under the chapter, hidden and out of the tab order.
        await expect(overview).toHaveAttribute("inert", "");
        await expect(overview).toHaveCSS("opacity", "0");
        await expect(story.locator(".server-story-focus-heading")).toHaveCSS("opacity", "1");

        await expect(story.locator(".server-story-focus-visual .assembly")).toHaveAttribute("data-phase", "ready");
        if (reducedMotion !== "reduce") await timeline.send("Animation.setPlaybackRate", { playbackRate: 0.25 });

        // Start before the click and stop when React has restored the overview.
        const sampledFrames = story.evaluate((element) => new Promise<Array<{ time: number; opacity: number; y: number }>>((resolve) => {
          const copy = element.querySelector<HTMLElement>(".server-story-overview-copy")!;
          const startedAt = performance.now();
          const frames: Array<{ time: number; opacity: number; y: number }> = [];
          const sample = () => {
            const style = getComputedStyle(copy);
            frames.push({
              time: performance.now() - startedAt,
              opacity: Number.parseFloat(style.opacity),
              y: new DOMMatrixReadOnly(style.transform).m42,
            });
            const restored = element.getAttribute("data-story-exploded") === "false" && frames.at(-1)!.opacity === 1;
            if (restored || performance.now() - startedAt > 5000) {
              resolve(frames);
            } else requestAnimationFrame(sample);
          };
          sample();
        }));

        await story.locator(".server-story-stage").click({ position: { x: 720, y: 24 } });
        const frames = await sampledFrames;
        if (reducedMotion !== "reduce") await timeline.send("Animation.setPlaybackRate", { playbackRate: 1 });
        await testInfo.attach(`${trigger}-${theme}-${reducedMotion}`, {
          body: JSON.stringify(frames),
          contentType: "application/json",
        });
        expect(frames[0].opacity).toBeLessThan(0.15);
        const between = frames.filter((frame) => frame.opacity > 0.1 && frame.opacity < 0.95);
        // Reduced motion swaps straight back; otherwise the copy fades in as the parts fly out.
        if (reducedMotion === "reduce") expect(between).toHaveLength(0);
        else expect(between.length).toBeGreaterThan(2);
        expect(frames.every((frame) => frame.y === 0)).toBe(true);
        expect(frames.at(-1)!.opacity).toBe(1);
        await expect(story).toHaveAttribute("data-story-exploded", "false");
        await expect(overview).not.toHaveAttribute("inert", "");
        await expect(story).toHaveAttribute("data-story-overview-entry", "return");
        await expect(story.locator(".machine-load-shell")).toHaveCSS("animation-name", "none");
        await expect(overview.getByRole("heading", { name: "我的服务器" })).toBeVisible();
        await expect(overview.locator(".server-story-overview-facts > div")).toHaveCount(6);
      }
    });
  }
}
