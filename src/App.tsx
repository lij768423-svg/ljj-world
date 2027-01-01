import { ArrowRight } from "@phosphor-icons/react/ArrowRight";
import { GithubLogo } from "@phosphor-icons/react/GithubLogo";
import { Moon } from "@phosphor-icons/react/Moon";
import { MouseSimple } from "@phosphor-icons/react/MouseSimple";
import { SquaresFour } from "@phosphor-icons/react/SquaresFour";
import { Sun } from "@phosphor-icons/react/Sun";
import { Translate } from "@phosphor-icons/react/Translate";
import { X } from "@phosphor-icons/react/X";
import { animate, AnimatePresence, motion, useReducedMotion } from "motion/react";
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Link, Redirect, Route, Router as BrowserRouter, Switch as Routes, useLocation as useWouterLocation } from "wouter";
import { GlobalFlowingLights } from "./components/effects/GlobalFlowingLights";
import { GlobalPixelTrail } from "./components/effects/GlobalPixelTrail";
import { Magnetic } from "./components/effects/Magnetic";
import { switchThemeWithCircle } from "./lib/themeTransition";
import type { FlowingMenuItemData } from "./components/FlowingMenu";
import { ENGLISH_PREFIX, withLanguagePrefix } from "./i18n/languageRouting";
import { loadEnglish, PortfolioLanguageProvider, translatePortfolioText, usePortfolioLanguage } from "./i18n/PortfolioLanguage";
import { blogIndex, findBlogSummary } from "./blogIndex";
import { withLiveGitHub } from "./lib/liveGitHub";
import { shareCardPath } from "./seo/shareCards";

const loadProjectHelix = () => import("./components/ProjectHelix").then((module) => ({ default: module.ProjectHelix }));
export const ProjectHelix = lazy(loadProjectHelix);
const FlowingMenu = lazy(() => import("./components/FlowingMenu").then((module) => ({ default: module.FlowingMenu })));
const loadCircularGallery = () => import("./components/CircularGallery");
let homeModule: typeof import("./pages/HomePage") | undefined;
/** main.tsx waits for this before the first render of the home page. */
export const loadHomePage = () => import("./pages/HomePage").then((module) => (homeModule = module));
const loadProjectPages = () => import("./pages/ProjectPages");
const loadSystemsPage = () => import("./pages/SystemsPage");
const loadAboutPage = () => withLiveGitHub(import("./pages/AboutPage"));
const loadDeskArchivePage = () => import("./pages/DeskArchivePage");
const loadBlogPages = () => import("./components/BlogPages");
const loadOpenSourcePage = () => withLiveGitHub(import("./pages/OpenSourcePage"));
const loadResumePage = () => withLiveGitHub(import("./pages/ResumePage"));
// The home boot screen is the first frame of the intro, so nothing may show between the two. lazy() waits a tick even
// for a finished import and would draw the empty fallback; handing it a loaded module synchronously skips that.
const HomePage = lazy(() => {
  if (!homeModule) return loadHomePage().then((module) => ({ default: module.HomePage }));
  const page = { default: homeModule.HomePage };
  return { then: (resolve: (module: typeof page) => void) => resolve(page) } as Promise<typeof page>;
});
const ProjectsPage = lazy(() => loadProjectPages().then((module) => ({ default: module.ProjectsPage })));
const SystemsPage = lazy(() => loadSystemsPage().then((module) => ({ default: module.SystemsPage })));
const AboutPage = lazy(() => loadAboutPage().then((module) => ({ default: module.AboutPage })));
const DeskArchivePage = lazy(() => loadDeskArchivePage().then((module) => ({ default: module.DeskArchivePage })));
const BlogPage = lazy(() => loadBlogPages().then((module) => ({ default: module.BlogPage })));
const BlogArticlePage = lazy(() => loadBlogPages().then((module) => ({ default: module.BlogArticlePage })));
const OpenSourcePage = lazy(() => loadOpenSourcePage().then((module) => ({ default: module.OpenSourcePage })));
const ResumePage = lazy(() => loadResumePage().then((module) => ({ default: module.ResumePage })));
const routeChunkLoaders = [loadHomePage, loadProjectPages, loadSystemsPage, loadAboutPage, loadDeskArchivePage, loadBlogPages, loadOpenSourcePage, loadResumePage];
const prefetchRoute = (load: () => Promise<unknown>) => { void load().catch(() => undefined); };
const blogImagePreloads = new Map<string, HTMLImageElement>();

const preloadProjectsPage = () => {
  prefetchRoute(() => loadProjectPages().then((module) => module.preloadProjectCardImages()));
  void loadProjectHelix();
};

function preloadBlogImages() {
  prefetchRoute(loadBlogPages);
  if (typeof Image === "undefined") return;
  blogIndex.slice(0, 1).forEach((post) => {
    if (blogImagePreloads.has(post.image)) return;
    const image = new Image();
    image.decoding = "async";
    image.fetchPriority = "low";
    if (post.srcSet) image.srcset = post.srcSet;
    image.sizes = "(max-width: 760px) calc(100vw - 32px), (max-width: 980px) max(44vw, 640px), max(32vw, calc(160vh - 420px))";
    image.src = post.image;
    void image.decode().catch(() => undefined);
    blogImagePreloads.set(post.image, image);
  });
}

const preloadCircularGallery = () => {
  prefetchRoute(() => loadDeskArchivePage().then((module) => module.preloadDeskGalleryImages()));
  void loadCircularGallery().then((module) => module.prewarmCircularGallery());
};
export const CircularGallery = lazy(loadCircularGallery);

// Each menu row scrolls its own set: generated still lifes plus the original photo for that page.
const flowingMenuImages = (section: string, original?: string) => [
  ...[1, 2, 3, 4].map((index) => `/assets/flowing-menu/${section}-${index}.webp`),
  ...(original ? [original] : []),
];

const flowingMenuItems: FlowingMenuItemData[] = [
  { href: "/", label: "Home", ariaLabel: "Home - 首页", images: flowingMenuImages("home", "/assets/flowing-menu/home.webp") },
  { href: "/projects", label: "Projects", ariaLabel: "Projects - 全部项目", images: flowingMenuImages("projects", "/assets/flowing-menu/projects.webp") },
  { href: "/systems", label: "Server", ariaLabel: "Server - 我的服务器", images: flowingMenuImages("server", "/assets/flowing-menu/server.webp") },
  { href: "/desk", label: "Desk setup", ariaLabel: "Desk setup - 桌搭展示", images: flowingMenuImages("desk", "/assets/flowing-menu/desk.webp") },
  { href: "/blog", label: "Blog", ariaLabel: "Blog - 文章与笔记", images: flowingMenuImages("blog") },
  { href: "/about", label: "About", ariaLabel: "About - 关于", images: flowingMenuImages("about", "/assets/flowing-menu/about.webp") },
];

export type ThemeMode = "light" | "dark";

function useLocation() {
  const [pathname] = useWouterLocation();
  return { pathname };
}

// Reached from /about, which stays marked in the navigation while they are open.
const aboutSubPages = ["/resume", "/open-source"];

function NavLink({ to, end = false, children }: { to: string; end?: boolean; children: ReactNode }) {
  const { pathname } = useLocation();
  const warmTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const active = end ? pathname === to : pathname === to || pathname.startsWith(`${to}/`) || (to === "/about" && aboutSubPages.includes(pathname));
  const warmRoute = to === "/projects"
    ? preloadProjectsPage
    : to === "/desk"
      ? preloadCircularGallery
      : to === "/blog"
        ? preloadBlogImages
        : to === "/about"
          ? () => prefetchRoute(loadAboutPage)
          : to === "/systems"
            ? () => prefetchRoute(loadSystemsPage)
            : undefined;
  const cancelWarmup = () => {
    if (warmTimeout.current !== null) clearTimeout(warmTimeout.current);
    warmTimeout.current = null;
  };
  useEffect(() => cancelWarmup, []);
  const requestWarmup = () => {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string; downlink?: number } }).connection;
    if (active || connection?.saveData || /^(slow-2g|2g|3g)$/.test(connection?.effectiveType ?? "") || (connection?.downlink !== undefined && connection.downlink < 2)) return;
    cancelWarmup();
    warmTimeout.current = setTimeout(() => {
      warmTimeout.current = null;
      warmRoute?.();
    }, 140);
  };
  return (
    <Link
      to={to}
      aria-current={active ? "page" : undefined}
      onPointerEnter={(event) => { if (event.pointerType !== "touch") requestWarmup(); }}
      onPointerLeave={cancelWarmup}
      onPointerCancel={cancelWarmup}
      onFocus={requestWarmup}
      onBlur={cancelWarmup}
    >
      {children}
    </Link>
  );
}

export function ExternalLink({ href, children, className = "" }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a className={className} href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

function Header({
  theme,
  trailEnabled,
  onThemeChange,
  onTrailChange,
}: {
  theme: ThemeMode;
  trailEnabled: boolean;
  onThemeChange: () => void;
  onTrailChange: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const reduceMotion = useReducedMotion();
  const location = useLocation();
  const isDark = theme === "dark";
  const { language, toggleLanguage } = usePortfolioLanguage();

  useEffect(() => {
    document.body.classList.toggle("menu-is-open", menuOpen);
    return () => document.body.classList.remove("menu-is-open");
  }, [menuOpen]);

  // Where the menu is the only navigation, the page under it holds still. iOS Safari can still drag a locked page, so
  // a touch that starts outside the menu, or would carry on past its top or bottom, is stopped as well.
  useEffect(() => {
    if (!menuOpen || !window.matchMedia("(max-width: 860px)").matches) return;
    const root = document.documentElement;
    let startY = 0;
    const onTouchStart = (event: TouchEvent) => { startY = event.touches[0].clientY; };
    const onTouchMove = (event: TouchEvent) => {
      if (!event.cancelable) return;
      const menu = (event.target as Element).closest(".site-menu");
      const pull = event.touches[0].clientY - startY;
      const canScroll = menu && (pull > 0 ? menu.scrollTop > 0 : menu.scrollTop + menu.clientHeight < menu.scrollHeight - 1);
      if (!canScroll) event.preventDefault();
    };
    root.classList.add("menu-scroll-lock");
    document.addEventListener("touchstart", onTouchStart, { passive: true });
    document.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => {
      root.classList.remove("menu-scroll-lock");
      document.removeEventListener("touchstart", onTouchStart);
      document.removeEventListener("touchmove", onTouchMove);
    };
  }, [menuOpen]);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  const closeMenu = () => setMenuOpen(false);

  return (
    <header className="site-header">
      <div className="nav-shell">
        <Magnetic strength={0.14}>
          <Link className="brand" to="/" title="ljj.world 首页" aria-label="ljj.world 首页">
            <span>ljj.world</span>
          </Link>
        </Magnetic>

        <nav className="desktop-nav" aria-label="主要导航">
          <NavLink to="/" end>首页</NavLink>
          <NavLink to="/projects">项目</NavLink>
          <NavLink to="/systems">服务器</NavLink>
          <NavLink to="/desk">桌搭</NavLink>
          <NavLink to="/blog">博客</NavLink>
          <NavLink to="/about">关于</NavLink>
        </nav>

        <div className="nav-actions">
          <Magnetic strength={0.12}>
            <a
              className="icon-link github-link"
              href="https://github.com/lij768423-svg"
              target="_blank"
              rel="noreferrer"
              aria-label="在 GitHub 查看 lij768423-svg"
              title="GitHub"
            >
              <GithubLogo size={19} weight="fill" aria-hidden="true" />
            </a>
          </Magnetic>
          <Magnetic strength={0.12}>
            <button
              className="language-switch"
              type="button"
              data-no-translate
              aria-pressed={language === "en"}
              aria-label={language === "zh" ? "Switch to English" : "切换为中文"}
              title={language === "zh" ? "Switch to English" : "切换为中文"}
              onPointerEnter={() => prefetchRoute(loadEnglish)}
              onFocus={() => prefetchRoute(loadEnglish)}
              onClick={toggleLanguage}
            >
              <Translate size={16} weight="bold" aria-hidden="true" />
              <span>{language === "zh" ? "EN" : "中"}</span>
            </button>
          </Magnetic>
          <Magnetic strength={0.12}>
            <button
              className="theme-switch trail-switch"
              type="button"
              role="switch"
              aria-checked={trailEnabled}
              onClick={onTrailChange}
              title={trailEnabled ? "关闭鼠标拖影" : "开启鼠标拖影"}
              aria-label="鼠标拖影"
            >
              <MouseSimple size={16} weight="bold" aria-hidden="true" />
              <span className="theme-switch-track" aria-hidden="true"><span /></span>
            </button>
          </Magnetic>
          <Magnetic strength={0.12}>
            <button
              className="theme-switch"
              type="button"
              role="switch"
              aria-checked={isDark}
              onClick={onThemeChange}
              title={isDark ? "关闭深色模式" : "开启深色模式"}
              aria-label="深色模式"
            >
              <Sun className="theme-switch-sun" size={15} weight="bold" aria-hidden="true" />
              <span className="theme-switch-track" aria-hidden="true"><span /></span>
              <Moon className="theme-switch-moon" size={15} weight="bold" aria-hidden="true" />
            </button>
          </Magnetic>
          <Magnetic strength={0.12}>
            <button
              className="menu-toggle"
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              aria-expanded={menuOpen}
              aria-controls="site-navigation"
              aria-label={menuOpen ? "Close - 关闭导航" : "Menu - 打开导航"}
            >
              <span>{menuOpen ? "Close" : "Menu"}</span>
              {menuOpen ? <X size={19} weight="bold" /> : <SquaresFour size={19} weight="fill" />}
            </button>
          </Magnetic>
        </div>
      </div>

      <AnimatePresence>
        {menuOpen ? (
          <motion.nav
            id="site-navigation"
            className="site-menu"
            aria-label="移动端导航"
            initial={reduceMotion ? false : { clipPath: "inset(0 0 100% 0)" }}
            animate={{ clipPath: "inset(0 0 0% 0)" }}
            exit={reduceMotion ? undefined : { clipPath: "inset(0 0 100% 0)" }}
            transition={reduceMotion ? { duration: 0 } : { duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
          >
            <div className="site-menu-inner section-shell">
              <Suspense
                fallback={(
                  <div className="flowing-menu flowing-menu-fallback" role="list">
                    {flowingMenuItems.map((item) => (
                      <div className="flowing-menu-item" role="listitem" key={item.href}>
                        <Link className="flowing-menu-link" to={item.href} aria-label={item.ariaLabel} onClick={closeMenu}>
                          <strong>{item.label}</strong>
                        </Link>
                      </div>
                    ))}
                  </div>
                )}
              >
                <FlowingMenu items={flowingMenuItems} onSelect={closeMenu} speed={13} />
              </Suspense>
            </div>
          </motion.nav>
        ) : null}
      </AnimatePresence>
    </header>
  );
}

export function usePhoneLayout() {
  const [isPhone, setIsPhone] = useState(() => window.matchMedia("(max-width: 767px)").matches);

  useEffect(() => {
    const query = window.matchMedia("(max-width: 767px)");
    const update = () => setIsPhone(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  return isPhone;
}

export function NotFoundPage() {
  return (
    <section className="page-lead not-found section-shell" aria-labelledby="page-title">
      <h1 id="page-title">这个页面不存在。</h1>
      <p>地址可能已经变化，可以回到项目索引继续查看。</p>
      <Link className="button button-primary" to="/projects">
        <span>查看项目</span><span className="button-arrow"><ArrowRight size={18} weight="bold" /></span>
      </Link>
    </section>
  );
}

const pageMetadata: Record<string, { title: string; description: string; image: string }> = {
  "/": {
    title: "lij768423-svg | 独立开发者",
    description: "学习产品、AI 客户端、客户项目与个人基础设施作品集。",
    image: "/assets/virtual-developer-avatar-light.webp",
  },
  "/projects": {
    title: "项目索引 | lij768423-svg",
    description: "查看公开产品、客户交付、开发者工具与自托管系统。",
    image: "/assets/agent-console-branches.webp",
  },
  "/systems": {
    title: "我的服务器 | lij768423-svg",
    description: "了解我的自建 Linux 服务器如何承载开发、AI、个人数据、公开服务、监控与备份。",
    image: "/assets/tailscale-latency.webp",
  },
  "/about": {
    title: "关于 | lij768423-svg",
    description: "计算机专业本科生、独立开发者，持续构建学习产品、AI 客户端与个人基础设施。",
    image: "/assets/virtual-developer-avatar-light.webp",
  },
  "/desk": {
    title: "我的桌搭 | lij768423-svg",
    description: "两套独立桌搭：学校的暖色学习开发工位，以及家里的冷色影音与硬件空间。",
    image: "/assets/desk-setup/desk-2026-current-1600.webp",
  },
  "/blog": {
    title: "文章与笔记 | lij768423-svg",
    description: "关于产品、学习、自建基础设施和独立交付的文章与实践笔记。",
    image: "/assets/project-covers/home-lab.webp",
  },
  "/resume": {
    title: "简历 | lij768423-svg",
    description: "Agent 研发与 AI 应用开发方向的简历：项目经历、开源贡献、论文、技术能力和联系邮箱。",
    image: "/assets/virtual-developer-avatar-light.webp",
  },
  "/open-source": {
    title: "开源贡献 | lij768423-svg",
    description: "我提交给其他开源项目并被采用的 PR，以及我自己公开仓库的 star 数。",
    image: "/assets/project-covers/local-inference-lab.webp",
  },
};

export function getPageMetadata(pathname: string) {
  const exact = pageMetadata[pathname];
  if (exact) return exact;

  if (pathname.startsWith("/blog/")) {
    const post = findBlogSummary(pathname.slice("/blog/".length));
    if (post) {
      return {
        title: `${post.title} | lij768423-svg`,
        description: post.excerpt,
        image: post.image,
      };
    }
  }

  return {
    title: "页面不存在 | lij768423-svg",
    description: "返回作品集项目索引继续浏览。",
    image: "/assets/408-quiz.webp",
  };
}

function PageMeta() {
  const location = useLocation();
  const { language } = usePortfolioLanguage();

  useEffect(() => {
    // "/blog/slug/" and "/blog/slug" are the same page; the prerendered entry and sitemap use the latter.
    const pathname = location.pathname.replace(/\/+$/, "") || "/";
    const metadata = getPageMetadata(pathname);
    const title = language === "en" ? translatePortfolioText(metadata.title) : metadata.title;
    const description = language === "en" ? translatePortfolioText(metadata.description) : metadata.description;
    document.title = title;
    document.querySelector<HTMLMetaElement>('meta[name="description"]')?.setAttribute("content", description);
    document.querySelector<HTMLMetaElement>('meta[property="og:title"]')?.setAttribute("content", title);
    document.querySelector<HTMLMetaElement>('meta[property="og:description"]')?.setAttribute("content", description);
    const blogSlug = /^\/blog\/([^/]+)$/.exec(pathname)?.[1];
    const image = blogSlug && findBlogSummary(blogSlug) ? shareCardPath(blogSlug, language) : metadata.image;
    document.querySelector<HTMLMetaElement>('meta[property="og:image"]')?.setAttribute("content", new URL(image, window.location.origin).href);
    // The build writes canonical/og:url/hreflang per route; keep them in step during client-side navigation.
    const pageUrl = `${window.location.origin}${withLanguagePrefix(pathname, language)}`;
    document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.setAttribute("href", pageUrl);
    document.querySelector<HTMLMetaElement>('meta[property="og:url"]')?.setAttribute("content", pageUrl);
    document.querySelectorAll<HTMLLinkElement>('link[rel="alternate"][hreflang]').forEach((link) => {
      const target = link.hreflang === "en" ? "en" : "zh";
      link.setAttribute("href", `${window.location.origin}${withLanguagePrefix(pathname, target)}`);
    });
  }, [language, location.pathname]);

  return null;
}

// While a page's code is still loading, hold its place and show only the page background. A loader,
// however small, breaks the continuity of the page change.
function RouteLoading() {
  return <div className="route-loading" role="status" aria-label="Loading" aria-busy="true" />;
}

function ScrollToTop() {
  const location = useLocation();

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      let target: HTMLElement | null = null;
      try {
        target = document.getElementById(decodeURIComponent(window.location.hash.slice(1)));
      } catch {
        target = null;
      }
      if (target) target.scrollIntoView({ behavior: "instant", block: "start" });
      else window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [location.pathname]);

  return null;
}

function PortfolioRoutes({
  theme,
  trailEnabled,
  onThemeChange,
  onTrailChange,
}: {
  theme: ThemeMode;
  trailEnabled: boolean;
  onThemeChange: () => void;
  onTrailChange: () => void;
}) {
  const { pathname } = useLocation();
  // Projects had a page each until their papers replaced them; old links land on the index.
  const isRetiredProject = /^\/projects\/[^/]+\/?$/.test(pathname);
  const location = { pathname: isRetiredProject ? "/projects" : pathname };
  const reduceMotion = useReducedMotion();
  const isAbout = location.pathname === "/about";
  const isDesk = location.pathname === "/desk";
  const isSystems = location.pathname === "/systems";
  const isBlog = location.pathname === "/blog" || location.pathname.startsWith("/blog/");

  useEffect(() => {
    document.body.classList.toggle("systems-page", location.pathname === "/systems");
    return () => {
      document.body.classList.remove("systems-page");
    };
  }, [location.pathname]);

  return (
    <>
      {isRetiredProject ? <Redirect to="/projects" replace /> : null}
      <PageMeta />
      <GlobalPixelTrail enabled={trailEnabled} />
      <GlobalFlowingLights key={location.pathname} deferred={isAbout} />
      <Header
        theme={theme}
        trailEnabled={trailEnabled}
        onThemeChange={onThemeChange}
        onTrailChange={onTrailChange}
      />
      <AnimatePresence mode="wait" initial={isBlog}>
        <motion.main
          key={location.pathname}
          className={`route-main${isSystems ? " is-systems-route" : ""}${isDesk ? " is-desk-route" : ""}${isBlog ? " is-blog-route" : ""}`}
          initial={reduceMotion || isAbout
            ? false
            : isBlog
              ? { opacity: 0, y: 18, scale: 0.985, filter: "blur(3px)" }
              : { opacity: 0, y: isSystems ? 0 : 10 }}
          animate={{
            opacity: 1,
            y: 0,
            ...(isBlog ? { scale: 1, filter: "blur(0px)" } : {}),
            transition: reduceMotion || isAbout || isDesk
              ? { duration: 0 }
              : isSystems
                ? { duration: 0.72, ease: [0.16, 1, 0.3, 1] }
                : isBlog
                  ? { duration: 0.52, ease: [0.16, 1, 0.3, 1] }
                  : { duration: 0.28, ease: [0.16, 1, 0.3, 1] },
          }}
          exit={reduceMotion || isAbout
            ? undefined
            : isDesk
              ? {
                  opacity: 0,
                  y: 0,
                  transition: { duration: 0.12, delay: 1.04, ease: [0.16, 1, 0.3, 1] },
                }
              : {
                  opacity: 0,
                  y: isBlog ? -10 : -8,
                  ...(isBlog ? { scale: 0.995, filter: "blur(2px)" } : {}),
                  transition: {
                    duration: isBlog ? 0.4 : 0.28,
                    ease: [0.16, 1, 0.3, 1],
                  },
                }}
        >
          <Suspense fallback={<RouteLoading />}>
            <ScrollToTop />
            <Routes location={location.pathname}>
              <Route path="/"><HomePage /></Route>
              <Route path="/projects"><ProjectsPage /></Route>
              <Route path="/systems"><SystemsPage /></Route>
              <Route path="/about"><AboutPage theme={theme} /></Route>
              <Route path="/desk"><DeskArchivePage theme={theme} /></Route>
              <Route path="/blog/:slug"><BlogArticlePage /></Route>
              <Route path="/blog"><BlogPage /></Route>
              <Route path="/open-source"><OpenSourcePage /></Route>
              <Route path="/resume"><ResumePage /></Route>
              <Route><NotFoundPage /></Route>
            </Routes>
          </Suspense>
        </motion.main>
      </AnimatePresence>
    </>
  );
}

function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    return window.localStorage.getItem("portfolio-color-mode") === "dark" ? "dark" : "light";
  });
  const [trailEnabled, setTrailEnabled] = useState(() => {
    return window.localStorage.getItem("portfolio-pointer-trail") !== "off";
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem("portfolio-color-mode", theme);
  }, [theme]);

  useEffect(() => {
    window.localStorage.setItem("portfolio-pointer-trail", trailEnabled ? "on" : "off");
  }, [trailEnabled]);

  useEffect(() => {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (connection?.saveData || /^(slow-2g|2g)$/.test(connection?.effectiveType ?? "")) return;
    const hasIdleCallback = "requestIdleCallback" in window;
    let idleId: number | undefined;
    let timer: number | undefined;
    const prefetch = () => {
      // The English copy is the largest and least likely to be needed, so it goes last.
      void Promise.allSettled(routeChunkLoaders.map((load) => load())).then(() => prefetchRoute(loadEnglish));
    };
    // On a slow line these downloads would hold up what the visitor is looking at, so the pictures and fonts of this
    // page go first, including the ones the desk galleries draw on a canvas. The limit is for a picture that never finishes.
    const deadline = performance.now() + 20_000;
    const settled = () => document.fonts?.status !== "loading"
      && !document.querySelector('.desk-gallery-loading, .circular-gallery:not([data-photos-ready="true"])')
      && Array.from(document.images).every((image) => image.complete || image.loading === "lazy");
    const schedule = () => {
      timer = window.setTimeout(() => {
        if (!settled() && performance.now() < deadline) schedule();
        else if (hasIdleCallback) idleId = window.requestIdleCallback(prefetch, { timeout: 5000 });
        else timer = window.setTimeout(prefetch, 1500);
      }, 500);
    };
    if (document.readyState === "complete") schedule();
    else window.addEventListener("load", schedule, { once: true });
    return () => {
      window.removeEventListener("load", schedule);
      window.clearTimeout(timer);
      if (idleId !== undefined) window.cancelIdleCallback(idleId);
    };
  }, []);

  const themeRef = useRef(theme);
  themeRef.current = theme;

  function toggleTheme() {
    const next: ThemeMode = themeRef.current === "light" ? "dark" : "light";
    switchThemeWithCircle(next, () => {
      // The circle reveal snapshots the page right after this runs, so the new theme has to be on the page by then.
      flushSync(() => setTheme(next));
      themeRef.current = next;
      document.documentElement.dataset.theme = next;
    });
  }

  function toggleTrail() {
    setTrailEnabled((current) => !current);
  }

  return (
    <PortfolioLanguageProvider>
      <LocalizedRouter>
        <PortfolioRoutes
          theme={theme}
          trailEnabled={trailEnabled}
          onThemeChange={toggleTheme}
          onTrailChange={toggleTrail}
        />
      </LocalizedRouter>
    </PortfolioLanguageProvider>
  );
}

// English pages live under /en; the router strips that prefix so routes and links stay neutral.
function LocalizedRouter({ children }: { children: ReactNode }) {
  const { language } = usePortfolioLanguage();
  return <BrowserRouter base={language === "en" ? ENGLISH_PREFIX : ""}>{children}</BrowserRouter>;
}

export default App;
