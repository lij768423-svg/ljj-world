import "../styles/blog.css"; // before the component styles below, which build on it
import { ArrowLeft } from "@phosphor-icons/react/ArrowLeft";
import { ArrowRight } from "@phosphor-icons/react/ArrowRight";
import { ArrowUpRight } from "@phosphor-icons/react/ArrowUpRight";
import { Check } from "@phosphor-icons/react/Check";
import { Copy } from "@phosphor-icons/react/Copy";
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  useScroll,
  useSpring,
} from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useParams } from "wouter";
import { blogPosts, blogSectionText, getBlogPost, type BlogBlock, type BlogContent, type BlogPost } from "../blog";
import { BlogCoverStack, prefersSavingData } from "./BlogCoverStack";
import { useBlogDeck } from "./blogDeck";
import { BlogWheel } from "./BlogWheel";

const easeOut = [0.16, 1, 0.3, 1] as const;
// How long the pointer must rest on a post in the list before the cover switches: long enough to ignore a pointer just
// passing over, short enough that the cover seems to follow it.
const HOVER_INTENT_MS = 40;
export const coverPreviewSizes = "(max-width: 760px) calc(100vw - 32px), (max-width: 980px) max(44vw, 640px), max(32vw, calc(160vh - 420px))";

function sectionId(slug: string, title: string) {
  return `${slug}-${title}`;
}

function shortDate(date: string) {
  const parts = date.split(".");
  return parts.length >= 3 ? `${parts[1]}.${parts[2]}` : date;
}

// The copy icon shrinks and turns away while the check pops in on a bouncy spring.
const copyIconSpring = { type: "spring", stiffness: 420, damping: 18 } as const;

function CodeBlock({ block }: { block: Extract<BlogBlock, { type: "code" }> }) {
  const [copied, setCopied] = useState(false);
  const reduceMotion = useReducedMotion();
  const iconTransition = (opacityDelay: number) => (
    reduceMotion ? { duration: 0 } : { ...copyIconSpring, opacity: { duration: 0.12, delay: opacityDelay } }
  );
  useEffect(() => {
    if (!copied) return;
    const reset = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(reset);
  }, [copied]);

  return (
    <figure className="blog-code">
      <figcaption className="blog-code-bar">
        <span className="blog-code-language" data-no-translate>{block.language}</span>
        {block.caption ? <span className="blog-code-caption">{block.caption}</span> : null}
        <button
          type="button"
          className="blog-code-copy"
          onClick={() => {
            void navigator.clipboard?.writeText(block.code).then(() => setCopied(true), () => undefined);
          }}
          aria-label={copied ? "已复制" : "复制代码"}
          title={copied ? "已复制" : "复制代码"}
        >
          <motion.span
            className="blog-code-copy-icon"
            aria-hidden="true"
            initial={false}
            animate={copied ? { opacity: 0, scale: 0.5, rotate: -40 } : { opacity: 1, scale: 1, rotate: 0 }}
            transition={iconTransition(0)}
          >
            <Copy size={15} weight="bold" />
          </motion.span>
          <motion.span
            className="blog-code-copy-icon"
            aria-hidden="true"
            initial={false}
            animate={copied ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.4 }}
            transition={iconTransition(copied ? 0.04 : 0)}
          >
            <Check size={15} weight="bold" />
          </motion.span>
        </button>
      </figcaption>
      <pre tabIndex={0} data-no-translate><code>{block.code}</code></pre>
    </figure>
  );
}

function BlogBlockView({ block }: { block: BlogContent }) {
  if (typeof block === "string") return <p>{block}</p>;
  if (block.type === "code") return <CodeBlock block={block} />;
  if (block.type === "list") {
    const List = block.ordered ? "ol" : "ul";
    return (
      <List className="blog-list">
        {block.items.map((item) => <li key={item}>{item}</li>)}
      </List>
    );
  }
  return (
    <figure className="blog-figure">
      <img src={block.src} alt={block.alt} width={block.width} height={block.height} loading="lazy" decoding="async" />
      {block.caption ? <figcaption>{block.caption}</figcaption> : null}
    </figure>
  );
}

function blockKey(block: BlogContent, index: number) {
  if (typeof block === "string") return block;
  if (block.type === "code") return `code-${index}-${block.code.slice(0, 24)}`;
  if (block.type === "list") return `list-${index}-${block.items[0] ?? ""}`;
  return `figure-${block.src}`;
}

function ReadingProgress({ targetRef }: { targetRef: React.RefObject<HTMLElement | null> }) {
  const { scrollYProgress } = useScroll({
    target: targetRef,
    offset: ["start start", "end end"],
  });
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 120,
    damping: 28,
    restDelta: 0.001,
  });

  return (
    <div className="blog-progress" aria-hidden="true">
      <motion.div className="blog-progress-bar" style={{ scaleX }} />
    </div>
  );
}

function ArticleCover({ post, reduceMotion }: { post: BlogPost; reduceMotion: boolean | null }) {
  return (
    <motion.figure
      className="blog-article-cover"
      initial={reduceMotion ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: reduceMotion ? 0 : 0.78, delay: 0.12, ease: easeOut }}
    >
      <div className="blog-article-cover-frame">
        <img
          src={post.image}
          srcSet={post.srcSet}
          sizes="(max-width: 760px) calc(100vw - 32px), (max-width: 980px) 360px, min(40vw, 460px)"
          alt={post.imageAlt}
          width={1600}
          height={1000}
          loading="eager"
          decoding="async"
          fetchPriority="high"
          style={{
            objectPosition: post.imagePosition ?? "center center",
          }}
        />
      </div>
      <figcaption className="blog-article-cover-caption">
        <span>{post.imageAlt}</span>
      </figcaption>
    </motion.figure>
  );
}

export function BlogPage() {
  const reduceMotion = useReducedMotion();
  // The one moving value behind the cover deck and the list wheel (blogDeck.ts).
  const deck = useBlogDeck(blogPosts.length, Boolean(reduceMotion));
  const activePost = blogPosts[deck.active] ?? blogPosts[0];
  // The words about the post (the summary on the left, the caption under the cover) follow the post the deck has come
  // to rest on, not every post it passes, so a fast scroll doesn't flicker them.
  const shownPost = blogPosts[deck.resting] ?? blogPosts[0];
  const [readySlugs, setReadySlugs] = useState<Set<string>>(() => new Set());
  const [, navigate] = useLocation();

  // Decodes a cover once. Sheets show their picture as soon as it has loaded, and plain paper until then; this keeps
  // the skeleton up until the first cover is ready and fetches the others ahead of the reader.
  const mounted = useRef(true);
  const loadingCovers = useRef(new Set<string>());
  useEffect(() => {
    // Set on every mount: React's development double-mount runs the cleanup once in between.
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const prepareCover = useCallback((slug: string) => {
    if (loadingCovers.current.has(slug)) return;
    const post = getBlogPost(slug);
    if (!post) return;
    loadingCovers.current.add(slug);
    const image = new Image();
    image.fetchPriority = "high";
    if (post.srcSet) image.srcset = post.srcSet;
    image.sizes = coverPreviewSizes;
    image.src = post.image;
    void image.decode().then(() => {
      if (mounted.current) setReadySlugs((ready) => new Set(ready).add(post.slug));
    }).catch(() => {
      loadingCovers.current.delete(slug); // let a later request try again
    });
  }, []);
  // Someone browsing the list will move through several posts: fetch the (small) covers now, unless data saver is on.
  const prepareAllCovers = useCallback(() => {
    if (!prefersSavingData()) blogPosts.forEach((post) => prepareCover(post.slug));
  }, [prepareCover]);

  useEffect(() => {
    prepareCover(activePost.slug);
  }, [activePost.slug, prepareCover]);

  const reveal = reduceMotion ? false : { opacity: 0, y: 14 };
  const introStagger = { hidden: {}, shown: { transition: { staggerChildren: 0.075, delayChildren: 0.06 } } };
  const introItem = {
    hidden: { opacity: 0, y: 18, filter: "blur(6px)" },
    shown: { opacity: 1, y: 0, filter: "blur(0px)", transition: { duration: 0.62, ease: easeOut } },
  };
  // The skeleton is for the first cover only; later covers fade in on their sheet as they arrive.
  const coverReady = readySlugs.has(blogPosts[0].slug) || readySlugs.has(activePost.slug);
  // When the deck comes to rest on another post, its words fade out and the new ones fade up in their place (not on
  // first load: AnimatePresence's initial={false}).
  const textSwap = reduceMotion ? false : { opacity: 0, y: 6 };
  const textSwapTransition = { duration: reduceMotion ? 0 : 0.34, ease: easeOut };
  const textLeave = { opacity: 0, transition: { duration: reduceMotion ? 0 : 0.16, ease: [0.4, 0, 1, 1] as const } };
  const noteCount = blogPosts.length;
  const latestYear = blogPosts[0]?.date.slice(0, 4) ?? "2026";

  return (
    <section className="blog-index" aria-labelledby="blog-title">
      <div className="blog-console section-shell">
        <div className="blog-console-field" aria-hidden="true">
          <span className="blog-field-track blog-field-track-top" />
          <span className="blog-field-track blog-field-track-bottom" />
          <span className="blog-field-pulse blog-field-pulse-top" />
          <span className="blog-field-pulse blog-field-pulse-bottom" />
          <div className="blog-console-topline">
            <span className="blog-topline-index">02 / BLOG</span>
            <motion.span
              className="blog-topline-rule"
              initial={reduceMotion ? false : { scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: reduceMotion ? 0 : 0.9, delay: 0.12, ease: easeOut }}
            />
            <span className="blog-topline-copy">WORKING NOTES</span>
            <span className="blog-topline-status">
              <i />
              {noteCount} / {latestYear}
            </span>
          </div>
        </div>

        <motion.div
          className="blog-console-intro"
          variants={introStagger}
          initial={reduceMotion ? false : "hidden"}
          animate="shown"
        >
          <motion.p className="blog-console-kicker" variants={introItem}>写给还要继续维护的自己</motion.p>
          <motion.h1 id="blog-title" variants={introItem}>文章与笔记</motion.h1>
          <motion.p className="blog-console-lead" variants={introItem}>产品、学习和自建里真正卡住的地方。</motion.p>
          <motion.p className="blog-console-summary" variants={introItem}>
            记录我把东西做出来、跑起来、再维护下去时实际碰到的问题，而不是功能清单。
          </motion.p>

          <motion.div className="blog-console-story" variants={introItem}>
            {/* Keyed by post: the old words fade out, then the new ones fade up instead of jumping. */}
            <AnimatePresence mode="wait" initial={false}>
              <motion.span key={`${shownPost.slug}-category`} initial={textSwap} animate={{ opacity: 1, y: 0 }} exit={textLeave} transition={textSwapTransition}>{shownPost.category}</motion.span>
            </AnimatePresence>
            <AnimatePresence mode="wait" initial={false}>
              <motion.strong key={`${shownPost.slug}-title`} initial={textSwap} animate={{ opacity: 1, y: 0 }} exit={textLeave} transition={{ ...textSwapTransition, delay: reduceMotion ? 0 : 0.04 }}>{shownPost.title}</motion.strong>
            </AnimatePresence>
            <AnimatePresence mode="wait" initial={false}>
              <motion.p key={`${shownPost.slug}-excerpt`} initial={textSwap} animate={{ opacity: 1, y: 0 }} exit={textLeave} transition={{ ...textSwapTransition, delay: reduceMotion ? 0 : 0.08 }}>{shownPost.excerpt}</motion.p>
            </AnimatePresence>
            <Link className="blog-console-read" to={`/blog/${shownPost.slug}`}>
              <span>阅读这篇文章</span>
              <ArrowRight size={16} weight="bold" aria-hidden="true" />
            </Link>
          </motion.div>
        </motion.div>

        <motion.div
          className="blog-console-visual"
          initial={reduceMotion ? false : { opacity: 0, scale: 1.018 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: reduceMotion ? 0 : 0.64, delay: 0.06, ease: easeOut }}
        >
          <BlogCoverStack
            posts={blogPosts}
            deck={deck}
            coverReady={coverReady}
            reduceMotion={Boolean(reduceMotion)}
            sizes={coverPreviewSizes}
            onPrepare={prepareCover}
            onOpen={(slug) => navigate(`/blog/${slug}`)}
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.p className="blog-console-caption" key={shownPost.slug} initial={reduceMotion ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={textLeave} transition={{ duration: reduceMotion ? 0 : 0.32 }}>
                <span>{shownPost.category}</span>
                <span aria-hidden="true">/</span>
                <time dateTime={shownPost.date.replaceAll(".", "-")}>{shownPost.date}</time>
                <span aria-hidden="true">/</span>
                <span>{shownPost.readingTime}</span>
              </motion.p>
            </AnimatePresence>
          </BlogCoverStack>
          <div className="blog-console-signal" aria-hidden="true">
            <span className="blog-signal-rail blog-signal-rail-top" />
            <span className="blog-signal-rail blog-signal-rail-middle" />
            <span className="blog-signal-rail blog-signal-rail-bottom" />
            <span className="blog-signal-pulse blog-signal-pulse-a" />
            <span className="blog-signal-pulse blog-signal-pulse-b" />
            <span className="blog-signal-node blog-signal-node-left" />
            <span className="blog-signal-node blog-signal-node-center" />
            <span className="blog-signal-node blog-signal-node-right" />
          </div>
        </motion.div>

        <motion.div
          className="blog-console-detail"
          initial={reveal}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.56, delay: reduceMotion ? 0 : 0.08, ease: easeOut }}
        >
          <div className="blog-console-heading">
            <h2 id="blog-index-heading">最近写下的</h2>
            <span className="blog-count"><b>{noteCount}</b>篇笔记</span>
          </div>

          <BlogWheel
            posts={blogPosts}
            deck={deck}
            reduceMotion={Boolean(reduceMotion)}
            formatDate={shortDate}
            onEngage={prepareAllCovers}
            introDelay={(index) => (reduceMotion ? 0 : 0.2 + index * 0.06)}
          />
        </motion.div>
      </div>
    </section>
  );
}

export function BlogArticlePage() {
  const reduceMotion = useReducedMotion();
  const params = useParams<{ slug: string }>();
  const post = getBlogPost(params.slug);
  const articleRef = useRef<HTMLElement>(null);
  const [activeSection, setActiveSection] = useState(0);
  const [contentsOpen, setContentsOpen] = useState(() => window.matchMedia("(min-width: 981px)").matches);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 981px)");
    const updateContents = () => setContentsOpen(desktop.matches);
    updateContents();
    desktop.addEventListener("change", updateContents);
    return () => desktop.removeEventListener("change", updateContents);
  }, [post]);

  const postIndex = useMemo(
    () => (post ? blogPosts.findIndex((item) => item.slug === post.slug) : -1),
    [post],
  );
  const prevPost = postIndex > 0 ? blogPosts[postIndex - 1] : null;
  const nextPost =
    postIndex >= 0 && postIndex < blogPosts.length - 1 ? blogPosts[postIndex + 1] : null;

  useEffect(() => {
    if (!post) return;
    const nodes = post.sections
      .map((section) => document.getElementById(sectionId(post.slug, section.anchor ?? section.title)))
      .filter((node): node is HTMLElement => Boolean(node));
    if (!nodes.length) return;

    let frame = 0;
    const updateSection = () => {
      frame = 0;
      const scrollPadding = Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      const scrollMargin = Number.parseFloat(getComputedStyle(nodes[0]).scrollMarginTop) || 0;
      const readingLine = Math.max(120, scrollPadding + scrollMargin + 2);
      let currentIndex = 0;
      nodes.forEach((node, index) => {
        if (node.getBoundingClientRect().top <= readingLine) currentIndex = index;
      });
      if (window.scrollY > 0 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2) {
        currentIndex = nodes.length - 1;
      }
      setActiveSection(currentIndex);
    };
    const scheduleUpdate = () => {
      if (!frame) frame = window.requestAnimationFrame(updateSection);
    };
    scheduleUpdate();
    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate);
    const resizeObserver = new ResizeObserver(scheduleUpdate);
    if (articleRef.current) resizeObserver.observe(articleRef.current);
    return () => {
      resizeObserver.disconnect();
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
    };
  }, [post]);

  if (!post) {
    return (
      <section className="blog-missing section-shell" aria-labelledby="blog-missing-title">
        <h1 id="blog-missing-title">这篇文章还不存在。</h1>
        <p>它可能仍在整理，也可能已经更换地址。</p>
        <Link className="button button-primary" to="/blog">
          <span>返回博客</span>
          <span className="button-arrow">
            <ArrowLeft size={18} weight="bold" />
          </span>
        </Link>
      </section>
    );
  }

  const githubMatch = post.sections
    .flatMap(blogSectionText)
    .join("\n")
    .match(/https:\/\/github\.com\/[^\s。]+/);

  return (
    <article className="blog-article" ref={articleRef}>
      <ReadingProgress targetRef={articleRef} />

      <div className="blog-article-shell section-shell">
        <motion.div
          className="blog-article-top"
          initial={reduceMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.45, ease: easeOut }}
        >
          <Link className="blog-back-link" to="/blog">
            <ArrowLeft size={17} weight="bold" aria-hidden="true" />
            <span>全部文章</span>
          </Link>

          <nav className="blog-breadcrumb" aria-label="文章路径">
            <Link to="/">首页</Link>
            <span aria-hidden="true">›</span>
            <Link to="/blog">博客</Link>
            <span aria-hidden="true">›</span>
            <span className="blog-breadcrumb-current" aria-current="page">{post.title}</span>
          </nav>
        </motion.div>

        <div className="blog-article-hero">
          <motion.header
          className="blog-article-header"
          initial={reduceMotion ? false : { opacity: 0, y: 22 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.62, ease: easeOut }}
        >
          <div className="blog-article-kicker">
            <span className="blog-article-badge">{post.category}</span>
            <span className="blog-article-index">
              Essay {String(Math.max(postIndex + 1, 1)).padStart(2, "0")}
            </span>
          </div>

          <h1>{post.title}</h1>
          <p className="blog-article-lede">{post.excerpt}</p>

          <div className="blog-article-meta">
            <span>
              <em>作者</em>
              ljj.world
            </span>
            <span>
              <em>发布</em>
              <time dateTime={post.date.replaceAll(".", "-")}>{post.date}</time>
            </span>
            <span>
              <em>阅读</em>
              {post.readingTime.replace("阅读", "").trim()}
            </span>
            <span>
              <em>章节</em>
              {post.sections.length} 节
            </span>
          </div>
          </motion.header>
          <ArticleCover post={post} reduceMotion={reduceMotion} />
        </div>

        <div className="blog-article-feature-grid">
          <div className="blog-article-body">
            <div className="blog-article-copy">
              <motion.p
              className="blog-article-intro"
              initial={reduceMotion ? false : { opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: reduceMotion ? 0 : 0.58, delay: 0.18, ease: easeOut }}
            >
              {post.intro}
              </motion.p>
              {post.sections.map((section, index) => (
                <motion.section
                  id={sectionId(post.slug, section.anchor ?? section.title)}
                  key={section.title}
                  initial={reduceMotion ? false : { opacity: 0, y: 18 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.12 }}
                  transition={{ duration: reduceMotion ? 0 : 0.48, ease: easeOut }}
                >
                  <div className="blog-section-heading">
                    <span className="blog-section-index" aria-hidden="true">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <h2>{section.title}</h2>
                  </div>
                  {section.content.map((block, blockIndex) => (
                    <BlogBlockView key={blockKey(block, blockIndex)} block={block} />
                  ))}
                </motion.section>
              ))}
            </div>
          </div>

          <motion.aside
            className="blog-article-aside"
            aria-label="文章目录"
            initial={reduceMotion ? false : { opacity: 0, x: 18 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.55, delay: 0.22, ease: easeOut }}
          >
            <details
              className="blog-article-aside-card"
              open={contentsOpen}
              onToggle={(event) => setContentsOpen(event.currentTarget.open)}
            >
              <summary>
                <span>本文内容</span>
                <span className="blog-toc-toggle" aria-hidden="true">+</span>
              </summary>
              <nav aria-label="文章目录">
                {post.sections.map((section, index) => (
                  <a
                    key={section.title}
                    href={`#${sectionId(post.slug, section.anchor ?? section.title)}`}
                    className={index === activeSection ? "is-active" : undefined}
                    aria-current={index === activeSection ? "true" : undefined}
                  >
                    <span className="blog-toc-index">{String(index + 1).padStart(2, "0")}</span>
                    <span className="blog-toc-label">{section.title}</span>
                  </a>
                ))}
              </nav>
              {githubMatch ? (
                <a
                  className="blog-article-repo"
                  href={githubMatch[0]}
                  target="_blank"
                  rel="noreferrer"
                >
                  <span>GitHub</span>
                  <ArrowUpRight size={13} weight="bold" aria-hidden="true" />
                </a>
              ) : null}
            </details>
          </motion.aside>
        </div>

        <motion.footer
          className="blog-article-footer"
          initial={reduceMotion ? false : { opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.4 }}
          transition={{ duration: reduceMotion ? 0 : 0.55, ease: easeOut }}
        >
          <div className="blog-article-footer-note">
            <span>继续阅读</span>
            <p>同一条工作流里，产品、运维和写作都是交付的一部分。</p>
          </div>
          <div className={`blog-article-pager${!prevPost || !nextPost ? " has-only-link" : ""}`}>
            {prevPost ? (
              <Link className="blog-pager-link is-prev" to={`/blog/${prevPost.slug}`}>
                <span className="blog-pager-label">
                  <ArrowLeft size={14} weight="bold" aria-hidden="true" />
                  上一篇
                </span>
                <strong>{prevPost.title}</strong>
              </Link>
            ) : (
              <div className="blog-pager-link is-empty" aria-hidden="true" />
            )}
            {nextPost ? (
              <Link className="blog-pager-link is-next" to={`/blog/${nextPost.slug}`}>
                <span className="blog-pager-label">
                  下一篇
                  <ArrowRight size={14} weight="bold" aria-hidden="true" />
                </span>
                <strong>{nextPost.title}</strong>
              </Link>
            ) : (
              <Link className="blog-pager-link is-next" to="/blog">
                <span className="blog-pager-label">
                  返回列表
                  <ArrowRight size={14} weight="bold" aria-hidden="true" />
                </span>
                <strong>文章与笔记</strong>
              </Link>
            )}
          </div>
        </motion.footer>
      </div>
    </article>
  );
}
