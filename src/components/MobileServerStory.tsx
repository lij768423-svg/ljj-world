import type { TopologyService } from "../pages/SystemsPage";
import { mayFetchAhead } from "../lib/lineSpeed";
import { primeAhead, primeStill, warmFilm } from "../lib/assemblyStage";
import { AssemblyMotion } from "./AssemblyMotion";
import { ArrowUpRight } from "@phosphor-icons/react/ArrowUpRight";
import { motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { usePortfolioLanguage } from "../i18n/PortfolioLanguage";
import { MachineDrawing } from "./ServerExplodedStory";
import { ServiceAssembly, approachService, prefetchServices, warmService } from "./ServiceAssembly";
import { serverPartImages } from "../assets/serverParts";
import "./MobileFlight.css";

type PartId = "network" | "hardware" | "agent" | "data" | "containers";

type MobileServerCategory = {
  id: PartId;
  label: string;
  shortLabel: string;
  description: string;
  icon: ReactNode;
  services: TopologyService[];
};

type MobileServerFact = {
  label: string;
  value: string;
};

const categoryVisuals: Record<PartId, { src: string; alt: string }> = {
  network: { src: serverPartImages["nic-line"], alt: "双口 2.5 GbE 网卡" },
  hardware: { src: serverPartImages["cpu-line"], alt: "Ryzen 9 9950X 处理器与插座" },
  agent: { src: serverPartImages["gpu-line"], alt: "RTX 4090 与 3080 双显卡" },
  data: { src: serverPartImages["nvme-line"], alt: "三条 2 TB NVMe 固态硬盘" },
  containers: { src: serverPartImages["container-line"], alt: "三风扇托架" },
};

export function MobileServerStory({
  categories,
  facts,
  capturedAt,
}: {
  categories: MobileServerCategory[];
  facts: readonly MobileServerFact[];
  /** When the numbers in facts were read from the server (YYYY-MM-DD). */
  capturedAt: string;
}) {
  const reduceMotion = useReducedMotion() ?? false;
  const en = usePortfolioLanguage().language === "en";
  const [activeCategoryId, setActiveCategoryId] = useState<PartId | null>(null);
  const [activeServiceId, setActiveServiceId] = useState("");
  const [replay, setReplay] = useState(0);
  const [visibleServiceId, setVisibleServiceId] = useState("");
  const [blendingTo, setBlendingTo] = useState("");
  const [closing, setClosing] = useState(false);
  const [arrived, setArrived] = useState(false);
  const [switching, setSwitching] = useState(false);
  // On a slow line the first service below waits for the chapter's own model, so the two do not share the line.
  const [oneByOne, setOneByOne] = useState(false);
  const next = useRef<PartId | null>(null);
  const intro = useRef<HTMLElement>(null);
  const tabs = useRef<HTMLElement>(null);
  const detail = useRef<HTMLElement>(null);
  const activeCategory = categories.find(category => category.id === activeCategoryId);
  const activeService = activeCategory?.services.find(service => service.id === activeServiceId)
    ?? activeCategory?.services[0];
  const visual = activeCategoryId ? categoryVisuals[activeCategoryId] : null;

  // Only keep the last displayed assembly. If another service is picked
  // mid-load, discard the pending one without replacing the visible model.
  const previous = reduceMotion || visibleServiceId === activeService?.id
    ? undefined
    : activeCategory?.services.find(service => service.id === visibleServiceId);

  useEffect(() => {
    if (!previous || !blendingTo || blendingTo !== activeService?.id) return;
    const timer = window.setTimeout(() => {
      setVisibleServiceId(blendingTo);
      setBlendingTo("");
    }, 370);
    return () => window.clearTimeout(timer);
  }, [activeService?.id, previous, blendingTo]);

  // The description and facts can sit below the fold. Start each entrance
  // when that row reaches the screen, including on the first default service.
  const reveal = (delay: number, distance = 13) => reduceMotion ? {} : {
    initial: { opacity: 0, y: distance },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true, amount: 0.12 },
    transition: { duration: 0.36, delay, ease: [0.18, 0.78, 0.22, 1] as const },
  };

  // Reserve the exact home positions even when the chapter strip is docked at
  // the top. The hidden header is still measured after rotation or translation.
  useLayoutEffect(() => {
    const header = intro.current, nav = tabs.current;
    const shell = header?.parentElement;
    if (!header || !nav || !shell) return;
    const measure = () => {
      shell.style.setProperty("--intro-height", header.getBoundingClientRect().height + "px");
      shell.style.setProperty("--nav-height", nav.getBoundingClientRect().height + "px");
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    observer.observe(nav);
    return () => observer.disconnect();
  }, []);

  // A tap on another tab replaces the destination, keeping the current part mounted
  // all the way through the reverse flight.
  const choose = (id: PartId | null) => {
    if (id) primeStill(id);
    setOneByOne(!mayFetchAhead());
    if (!activeCategoryId) {
      setActiveCategoryId(id);
    } else {
      next.current = id === activeCategoryId ? null : id;
      setSwitching(next.current !== null);
      setClosing(true);
    }
    // The tabs remain sticky when reading the service details far down the page.
    window.scrollTo({ top: 0, behavior: "instant" });
  };

  const handleRest = useCallback(() => { setArrived(true); setSwitching(false); }, []);
  const handleClosed = useCallback(() => {
    const destination = next.current;
    next.current = null;
    setClosing(false);
    setArrived(false);
    setActiveServiceId("");
    setReplay(0);
    setVisibleServiceId("");
    setBlendingTo("");
    setActiveCategoryId(destination);
    if (!destination && document.activeElement === document.body) {
      tabs.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
    }
  }, []);

  useEffect(() => {
    if (!activeCategory || closing || !arrived) return;
    prefetchServices(activeCategory.services.map(({id})=>id));
  }, [activeCategory, closing, arrived]);

  useEffect(() => {
    if (!activeCategoryId) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || document.querySelector("dialog[open]")) return;
      next.current = null;
      setSwitching(false);
      setClosing(true);
      window.scrollTo({ top: 0, behavior: "instant" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeCategoryId]);

  return (
    <section
      className="server-mobile-story mobile-flight"
      aria-labelledby="server-mobile-title"
      data-story-stage={activeCategoryId ?? "overview"}
      data-switching={switching || undefined}
      data-story-exploded={!!activeCategory}
      data-flight={!activeCategory ? "overview" : closing ? "closing" : arrived ? "ready" : "opening"}
    >
      <div className="server-mobile-shell section-shell">
        <header ref={intro} className="server-mobile-header">
          <p className="server-mobile-kicker">HOME-SERVE / PERSONAL INFRASTRUCTURE</p>
          <h1 id="server-mobile-title">我的服务器</h1>
          <p className="server-mobile-intro">
            一台自己组装、自己维护，也真正承载项目与生活的 Linux 主机。
          </p>
        </header>

        <nav className="server-mobile-categories" aria-label="服务器结构章节" ref={tabs}>
          {categories.map((category) => {
            const isActive = category.id === activeCategoryId;
            return (
              <button
                key={category.id}
                type="button"
                className={isActive ? "is-active" : ""}
                aria-pressed={isActive}
                aria-controls="mobile-machine-stage"
                onPointerDown={() => warmFilm(category.id)}
                onFocus={() => primeAhead([category.id])}
                onClick={() => choose(category.id)}
              >
                <span aria-hidden="true">{category.icon}</span>
                <span>{category.shortLabel}</span>
              </button>
            );
          })}
        </nav>

        {activeCategory && visual && activeService && (
          <>
            <div className="server-mobile-category" id="mobile-machine-stage"
              onClick={event => {
                if (!(event.target instanceof Element) ||
                    event.target.closest("button, input, a, dialog, .assembly-controls, .server-mobile-category-copy")) return;
                choose(null);
              }}
            >
              <figure className="server-mobile-visual" key={activeCategory.id}>
                <img src={visual.src} alt={visual.alt} loading="eager" decoding="async" />
                <AssemblyMotion
                  key={activeCategory.id}
                  part={activeCategory.id}
                  closing={closing}
                  onRest={handleRest}
                  onClosed={handleClosed}
                />
              </figure>
              <div className="server-mobile-category-copy" aria-live="polite">
                <span>{activeCategory.shortLabel}</span>
                <h2>{activeCategory.label}</h2>
                <p>{activeCategory.description}</p>
              </div>
              <button className="mobile-machine-back" type="button" onClick={() => choose(null)}
                data-no-translate="" aria-label={en ? "Back to server overview" : "返回主机总览"}>
                <span aria-hidden="true">←</span> {en ? "Back" : "主机"}
              </button>
            </div>

            <section className="server-mobile-services" aria-labelledby="server-mobile-services-title">
              <div className="server-mobile-section-heading">
                <div>
                  <span>SERVICE INDEX</span>
                  <h2 id="server-mobile-services-title" data-no-translate="">{en ? "Deployment records" : "服务与部署记录"}</h2>
                </div>
                <small data-no-translate="">{activeCategory.services.length}{en ? " nodes" : " 个节点"}</small>
              </div>
              <ul>
                {activeCategory.services.map((service, index) => {
                  const isActive = service.id === activeService.id;
                  return (
                    <li key={service.id} className={isActive ? "is-active" : ""}>
                      <button
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => {
                          // Revisit the copy without restarting a turning fan.
                          if (isActive && !reduceMotion) setReplay(value => value + 1);
                          if (!isActive && blendingTo) {
                            // On a third tap, retain whichever model is still dominant.
                            const old = detail.current?.parentElement?.querySelector("[inert] > .service-figure");
                            if (service.id !== visibleServiceId && old && Number(getComputedStyle(old).opacity) < 0.5) {
                              setVisibleServiceId(activeService.id);
                            }
                            setBlendingTo("");
                          }
                          setActiveServiceId(service.id);
                          detail.current?.scrollIntoView({block:"start", behavior:reduceMotion ? "instant" : "smooth"});
                        }}
                        onPointerEnter={() => approachService(service.id)}
                        onFocus={() => approachService(service.id)}
                        onTouchStart={() => warmService(service.id)}
                      >
                        {!reduceMotion && service.id === activeServiceId && <i className="mobile-service-stroke" key={replay} aria-hidden="true" />}
                        <span className="server-mobile-service-index">{String(index + 1).padStart(2, "0")}</span>
                        <span className="server-mobile-service-name">
                          <strong>{service.name}</strong>
                          <small>{service.archived ? service.entryLabel : service.kind}</small>
                        </span>
                        <span className="server-mobile-service-mark" aria-hidden="true">↗</span>
                      </button>
                    </li>
                  );
                })}
              </ul>

              <div className="mobile-service-panels">
                {(previous ? [activeService, previous] : [activeService]).map(item => {
                  const current = item.id === activeService.id;
                  return (
                    <article
                      key={`${activeCategory.id}-${item.id}`}
                      ref={current ? detail : undefined}
                      className="server-mobile-service-detail"
                      aria-live={current ? "polite" : undefined}
                      inert={!current}
                      data-receding={!current && blendingTo === activeService.id}
                    >
                      <motion.span key={`kind-${replay}`} {...reveal(0, 8)}>{item.kind}</motion.span>
                      <motion.h3 key={`name-${replay}`} {...reveal(0.055, 19)}>{item.name}</motion.h3>
                      {oneByOne && !arrived ? <div className="service-figure"><div className="service-model" /></div> : <ServiceAssembly
                        id={item.id}
                        name={item.name}
                        onFilmReady={current ? () => {
                          if (previous) setBlendingTo(item.id);
                          else setVisibleServiceId(item.id);
                        } : undefined}
                      />}
                      <motion.p key={`description-${replay}`} {...reveal(0.115)}>{item.description}</motion.p>
                      <dl key={`facts-${replay}`}>
                        <motion.div {...reveal(0.165)}>
                          <dt>连接关系</dt>
                          <dd>{item.connection}</dd>
                        </motion.div>
                        <motion.div {...reveal(0.215)}>
                          <dt>部署记录</dt>
                          <dd>{item.deployment}</dd>
                        </motion.div>
                      </dl>
                      <motion.div className="server-mobile-entry" key={`entry-${replay}`} {...reveal(0.265, 10)}>
                        {item.entryUrl ? (
                          <a href={item.entryUrl} target="_blank" rel="noreferrer">
                            {item.entryLabel} <ArrowUpRight size={16} weight="bold" aria-hidden="true" />
                          </a>
                        ) : (
                          <span>{item.entryLabel}</span>
                        )}
                      </motion.div>
                    </article>
                  );
                })}
              </div>
            </section>
          </>
        )}

        {/* Keep the same SVG and labels on both sides of the transition.
            The active figure stays first in DOM order for hit testing. */}
        <div className="mobile-home-layer" inert={!!activeCategory} aria-hidden={!!activeCategory}>
          <div className="server-mobile-category" id={activeCategory ? undefined : "mobile-machine-stage"}>
            <div className="server-mobile-visual mobile-overview">
              <div className="mobile-machine-frame">
                <MachineDrawing
                  activeCategoryId="network"
                  isExploded={false}
                  returningToOverview={true}
                  reduceMotion={reduceMotion}
                  visualOnly={true}
                  onSelectCategory={choose}
                />
                {/* Compact labels share the drawing's coordinates and pass taps to its SVG buttons. */}
                <svg className="mobile-machine-tags" viewBox="0 0 1000 640" aria-hidden="true">
                  <text x="254" y="308">NETWORK</text>
                  <text x="516" y="166">CPU + RAM</text>
                  <text x="779" y="231">NVMe</text>
                  <text x="781" y="390">GPU / AI</text>
                  <text x="536" y="583">DOCKER</text>
                </svg>
              </div>
            </div>
          </div>
          <dl className="server-mobile-facts" aria-label="服务器历史快照">
            {facts.map(fact => (
              <div key={fact.label}>
                <dt>{fact.label}</dt>
                <dd>{fact.value}</dd>
              </div>
            ))}
          </dl>
          <p className="server-facts-captured">{`主机快照 · ${capturedAt}`}</p>
        </div>
      </div>
    </section>
  );
}
