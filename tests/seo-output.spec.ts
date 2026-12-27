import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test } from "@playwright/test";
import { blogPosts } from "../src/blog";
import { retiredProjectPaths } from "../src/seo/retiredProjects";

// Checks the files `npm run build` (vite build + scripts/generate-seo.mjs) leaves in dist/.
// CI builds before running the suite; locally run `npm run build` first.
const dist = path.resolve(import.meta.dirname, "../dist");
const read = (relative: string) => readFileSync(path.join(dist, relative), "utf8");
/** The page's text in the HTML itself, as a reader without JavaScript gets it. */
const pageText = (html: string) => /<div id="root"><div class="page-text">\n([\s\S]*?)\n<\/div><div class="boot-loader/.exec(html)?.[1] ?? "";
const plain = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const meta = (html: string, attribute: string, name: string) =>
  new RegExp(`<meta\\s+${attribute}="${name}"\\s+content="([^"]*)"`).exec(html)?.[1];

test.describe("SEO build output", () => {
  test.skip(!existsSync(path.join(dist, "sitemap.xml")), "dist/ is missing; run `npm run build` first");

  test("every route gets its own HTML entry with route-specific metadata", () => {
    const home = read("index.html");
    const article = read("blog/grok-register-panel/index.html");
    const project = read("projects/index.html");
    const systems = read("systems/index.html");

    expect(home).toContain('<link rel="canonical" href="https://ljj.world/" />');
    expect(home).toContain('"@type": "Person"');
    expect(meta(home, "property", "og:url")).toBe("https://ljj.world/");

    expect(article).toMatch(/<title>Grok Register Panel：哪些失败值得重试 \| lij768423-svg<\/title>/);
    expect(meta(article, "property", "og:type")).toBe("article");
    expect(meta(article, "property", "og:url")).toBe("https://ljj.world/blog/grok-register-panel");
    expect(meta(article, "property", "og:image")).toMatch(/^https:\/\/ljj\.world\/assets\//);
    expect(meta(article, "property", "article:published_time")).toBe("2026-08-07T00:00:00+08:00");
    expect(article).toContain('"@type": "BlogPosting"');
    expect(article).not.toContain('"@type": "Person",\n        "name"');

    expect(project).toMatch(/<title>项目索引 \| lij768423-svg<\/title>/);
    expect(meta(project, "name", "description")).not.toBe(meta(home, "name", "description"));
    expect(meta(systems, "property", "og:url")).toBe("https://ljj.world/systems");

    // The route entries must boot the same app bundle as the home page.
    const scripts = (html: string) => html.match(/<script type="module"[^>]*src="[^"]+"/g);
    expect(scripts(article)).toEqual(scripts(home));
    expect(scripts(project)).toEqual(scripts(home));
  });

  test("every route also has an English entry under /en with hreflang links", () => {
    const zh = read("blog/grok-register-panel/index.html");
    const en = read("en/blog/grok-register-panel/index.html");
    const home = read("en/index.html");

    expect(en).toContain('<html lang="en">');
    expect(zh).toContain('<html lang="zh-CN">');
    expect(en).toMatch(/<title>Grok Register Panel: which failures are worth retrying\? \| lij768423-svg<\/title>/);
    expect(meta(en, "property", "og:locale")).toBe("en_US");
    expect(meta(en, "property", "og:url")).toBe("https://ljj.world/en/blog/grok-register-panel");
    expect(en).toContain('<link rel="canonical" href="https://ljj.world/en/blog/grok-register-panel" />');
    for (const html of [zh, en]) {
      expect(html).toContain('<link rel="alternate" hreflang="zh-CN" href="https://ljj.world/blog/grok-register-panel" />');
      expect(html).toContain('<link rel="alternate" hreflang="en" href="https://ljj.world/en/blog/grok-register-panel" />');
      expect(html).toContain('<link rel="alternate" hreflang="x-default" href="https://ljj.world/blog/grok-register-panel" />');
    }
    expect(en).toContain('"inLanguage": "en"');
    expect(home).toContain('<link rel="canonical" href="https://ljj.world/en/" />');
    expect(home).toContain('"@type": "Person"');
    const scripts = (html: string) => html.match(/<script type="module"[^>]*src="[^"]+"/g);
    expect(scripts(en)).toEqual(scripts(zh));
  });

  test("articles use a generated share card per language", () => {
    const zh = read("blog/pluggable-city-travel-agent/index.html");
    const en = read("en/blog/pluggable-city-travel-agent/index.html");
    expect(meta(zh, "property", "og:image")).toBe("https://ljj.world/assets/share/pluggable-city-travel-agent-zh.jpg");
    expect(meta(en, "property", "og:image")).toBe("https://ljj.world/assets/share/pluggable-city-travel-agent-en.jpg");
    expect(meta(en, "name", "twitter:image")).toBe(meta(en, "property", "og:image"));
    expect(meta(zh, "property", "og:image:width")).toBe("1200");
    expect(meta(zh, "property", "og:image:height")).toBe("630");
    expect(meta(zh, "property", "og:image:alt")).toBe("一套代码接入十座城市：行记的可插拔城市设计");
    for (const post of blogPosts) {
      for (const language of ["zh", "en"]) {
        const card = path.join(dist, "assets", "share", `${post.slug}-${language}.jpg`);
        expect(existsSync(card), card).toBe(true);
        // JPEG, 1200x630: read the SOF0/SOF2 frame header.
        const bytes = readFileSync(card);
        expect(bytes.subarray(0, 2).toString("hex")).toBe("ffd8");
        let offset = 2;
        let size: [number, number] | undefined;
        while (offset < bytes.length && !size) {
          const marker = bytes[offset + 1];
          const length = bytes.readUInt16BE(offset + 2);
          if (marker === 0xc0 || marker === 0xc2) size = [bytes.readUInt16BE(offset + 7), bytes.readUInt16BE(offset + 5)];
          offset += 2 + length;
        }
        expect(size, card).toEqual([1200, 630]);
      }
    }
    // Pages without a card keep their own image and no card dimensions.
    expect(meta(read("projects/index.html"), "property", "og:image:width")).toBeUndefined();
  });

  test("every page carries its own text in the HTML", () => {
    const routes = [...read("sitemap.xml").matchAll(/<loc>https:\/\/ljj\.world([^<]*)<\/loc>/g)].map((match) => match[1]);
    const seen = new Map<string, string>();
    for (const route of routes) {
      const text = pageText(read(path.join(route, "index.html")));
      expect(text.match(/<h1>/g), route).toHaveLength(1);
      expect(plain(text).length, route).toBeGreaterThan(350);
      // Only what a reader needs: no controls, scripts, images, inline styles or leftover state.
      expect(text, route).not.toMatch(/<(script|style|button|svg|img|template)\b| (class|style|id)=/);
      expect(seen.get(text), route).toBeUndefined();
      seen.set(text, route);
      // English pages are translated; code samples and pull request titles keep their own language.
      if (route.startsWith("/en/")) {
        expect(text.replace(/<pre>[\s\S]*?<\/pre>|<a href="https:\/\/github\.com\/[^"]+\/pull\/\d+">[\s\S]*?<\/a>/g, ""), route).not.toMatch(/[\u3400-\u9fff]/u);
        expect(text, route).not.toMatch(/href="\/(?!en\/)/);
      }
    }
    expect(pageText(read("404.html"))).toContain("<h1>这个页面不存在。</h1>");
    expect(pageText(read("en/404.html"))).toContain("<h1>");
  });

  test("article text in the HTML is complete, code included", () => {
    for (const post of blogPosts) {
      const text = plain(pageText(read(`blog/${post.slug}/index.html`)));
      const expected = [post.title, post.intro, ...post.sections.flatMap((section) => [
        section.title,
        ...section.content.flatMap((block) => {
          if (typeof block === "string") return [block];
          if (block.type === "code") return [block.code];
          return block.type === "list" ? block.items : [];
        }),
      ])];
      for (const part of expected) expect(text, post.slug).toContain(part);
    }
  });

  test("project and server pages include what the live page keeps behind a click", () => {
    const list = pageText(read("projects/index.html"));
    expect(list).toContain("把刷题、错题复盘、间隔复习、AI 讲题和 Markdown 知识库串成一条学习路径。");
    expect(list).toContain('<a href="https://github.com/lij768423-svg/408-">GitHub</a>');
    const server = pageText(read("systems/index.html"));
    expect(server).toContain("<strong>Immich</strong>");
    // Ports and private entry points stay out of the crawlable text.
    expect(server).not.toMatch(/vault\.hermesjj\.com|Tailnet \d{4}/);
  });

  test("server figures and archived services stay historical in both languages", () => {
    const { capturedAt, docker } = JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../src/data/serverSnapshot.json"), "utf8"));
    for (const prefix of ["", "en/"]) {
      const systems = plain(pageText(read(prefix + "systems/index.html")));
      const about = plain(pageText(read(prefix + "about/index.html")));
      expect(about).toContain(prefix ? "Server snapshot" : "服务器快照");
      expect(about).toContain(capturedAt);
      expect(systems).toContain(prefix ? "Containers at capture" : "当时运行容器");
      expect(systems).toContain(prefix
        ? `The ${capturedAt} snapshot recorded ${docker.runningContainers} running containers and ${docker.composeProjects} Compose projects.`
        : `${capturedAt} 的快照记录了 ${docker.runningContainers} 个运行容器和 ${docker.composeProjects} 个 Compose 项目。`);
      expect(systems).toContain(prefix ? "I used it to merge" : "我曾用它在本地合并");
      expect(systems).toContain(prefix ? "I used it to give my editor" : "我曾用它为编辑器");
      expect(about + systems).not.toMatch(/\bONLINE\b|vLLM|常驻/);
    }
  });

  test("without JavaScript the text shows instead of the boot screen", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    for (const file of ["index.html", "en/index.html", "blog/grok-register-panel/index.html"]) {
      await page.goto(pathToFileURL(path.join(dist, file)).href);
      await expect(page.locator(".boot-loader"), file).toBeHidden();
      await expect(page.locator(".page-text h1"), file).toBeVisible();
    }
    await context.close();
  });

  test("only the home pages boot on the dark first frame of the home intro", () => {
    expect(read("index.html")).toContain('<div class="boot-loader is-home"');
    expect(read("en/index.html")).toContain('<div class="boot-loader is-home"');
    for (const page of ["systems/index.html", "blog/index.html", "en/systems/index.html", "404.html", "en/404.html"]) {
      expect(read(page)).toContain('<div class="boot-loader"');
      expect(read(page)).not.toContain('<div class="boot-loader is-home"');
    }
  });

  test("404.html is noindex and keeps the app shell", () => {
    const notFound = read("404.html");
    expect(meta(notFound, "name", "robots")).toBe("noindex");
    expect(notFound).not.toContain('rel="canonical"');
    expect(notFound).toContain('id="root"');
    expect(notFound).toContain('<html lang="zh-CN">');
  });

  test("en/404.html is the English not-found page", () => {
    const notFound = read("en/404.html");
    expect(notFound).toContain('<html lang="en">');
    expect(notFound).toMatch(/<title>Page not found \| lij768423-svg<\/title>/);
    expect(meta(notFound, "name", "robots")).toBe("noindex");
    expect(meta(notFound, "property", "og:locale")).toBe("en_US");
    expect(notFound).not.toContain('rel="canonical"');
    expect(notFound).toContain('id="root"');
  });

  test("the GitHub numbers are a file of their own that can be replaced between releases", () => {
    const committed = JSON.parse(readFileSync(new URL("../src/data/githubSnapshot.json", import.meta.url), "utf8")) as object;
    expect(JSON.parse(read("data/github.json"))).toEqual(committed);
  });

  test("sitemap lists every indexable route exactly once", () => {
    const sitemap = read("sitemap.xml");
    const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
    expect(new Set(locs).size).toBe(locs.length);
    expect(locs).toContain("https://ljj.world/");
    expect(locs).toContain("https://ljj.world/projects");
    // Eight sections and the articles, in two languages.
    expect(locs).toHaveLength((8 + blogPosts.length) * 2);
    expect(locs).toContain("https://ljj.world/en/resume");
    expect(sitemap).not.toContain("/projects/");
    expect(locs).toContain("https://ljj.world/blog/grok-register-panel");
    expect(locs).toContain("https://ljj.world/en/");
    expect(locs).toContain("https://ljj.world/en/blog/grok-register-panel");
    expect(sitemap).toContain('<xhtml:link rel="alternate" hreflang="en" href="https://ljj.world/en/blog/grok-register-panel" />');
    expect(locs.some((loc) => loc.includes("404"))).toBe(false);
    expect(sitemap).toContain("<lastmod>2026-08-07</lastmod>");
    for (const loc of locs) {
      const relative = loc.replace("https://ljj.world", "");
      expect(existsSync(path.join(dist, ...relative.split("/").filter(Boolean), "index.html")), loc).toBe(true);
    }
  });

  test("retired project addresses are static redirects to the index", () => {
    expect(retiredProjectPaths).toHaveLength(12);
    for (const prefix of ["", "/en"]) {
      for (const retired of retiredProjectPaths) {
        const html = read(path.join(prefix, retired, "index.html").replace(/^\//, ""));
        expect(html).toContain(`<meta http-equiv="refresh" content="0; url=${prefix}/projects">`);
        expect(html).toContain(`<link rel="canonical" href="https://ljj.world${prefix}/projects">`);
        expect(html).toContain('<meta name="robots" content="noindex">');
        expect(html).not.toContain("<script");
      }
    }
    expect(read("rss.xml")).not.toContain("ljj.world/projects/");
  });

  test("rss.xml carries the blog posts with full content", () => {
    const feed = read("rss.xml");
    expect(feed).toContain('<rss version="2.0"');
    expect(feed).toContain('<atom:link href="https://ljj.world/rss.xml" rel="self"');
    const items = feed.match(/<item>/g) ?? [];
    expect(items.length).toBeGreaterThanOrEqual(5);
    expect(feed).toContain("<link>https://ljj.world/blog/grok-register-panel</link>");
    expect(feed).toContain("<content:encoded><![CDATA[");
    expect(feed).toContain("<pubDate>Fri, 07 Aug 2026 00:00:00 +0800</pubDate>");
  });
});
