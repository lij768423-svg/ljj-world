import { AssemblyMotion } from "./AssemblyMotion";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import { SceneLineOrnaments } from "./effects/SceneLineOrnaments";
import { WeightWave } from "./effects/WeightWave";
import { ServicePassage } from "./ServicePassage";
import { ServiceLeaders } from "./ServiceLeaders";
import { ServiceAssembly, prefetchServices, primeService, warmService } from "./ServiceAssembly";
import { serverPartImages } from "../assets/serverParts";
import { BoardArt, ChassisArt, FanTrayArt, GraphicsArt, MachineBackdrop, MachineDefinitions, MemoryArt, NetworkArt, ProcessorArt, StorageArt } from "./ServerMachineParts";
import { annotations, primeStill, warmFilm, hoverFilm, cancelHover, prefetchFilms } from "../lib/assemblyStage";
import "./ServerMachineVisual.css";

type ServerCategoryId = "network" | "hardware" | "agent" | "data" | "containers";

type ServerService = {
  id: string;
  name: string;
  kind: string;
  description: string;
  connection: string;
  deployment: string;
  entryLabel: string;
  entryUrl?: string;
};

type ServerCategory = {
  id: ServerCategoryId;
  label: string;
  shortLabel: string;
  description: string;
  icon: ReactNode;
  services: ServerService[];
};

type ServerFact = {
  label: string;
  value: string;
};

type ServerExplodedStoryProps = {
  categories: ServerCategory[];
  facts: readonly ServerFact[];
  /** When the numbers in facts were read from the server (YYYY-MM-DD). */
  capturedAt: string;
  visualOnly?: boolean;
};

const categoryOrder: ServerCategoryId[] = ["network", "hardware", "agent", "data", "containers"];

const visualCameraFrames: Record<ServerCategoryId, { x: number; y: number; scale: number }> = {
  network: { x: 346, y: -266, scale: 1.4 },
  hardware: { x: -72, y: 200, scale: 1.05 },
  agent: { x: -384, y: -315, scale: 1.45 },
  data: { x: -666, y: 387, scale: 1.5 },
  containers: { x: -22, y: -505, scale: 1.35 },
};

const standardCameraFrames: Record<ServerCategoryId, { x: number; y: number; scale: number }> = {
  network: { x: 120, y: -62, scale: 1.34 },
  hardware: { x: 0, y: 0, scale: 1.08 },
  agent: { x: -95, y: -24, scale: 1.27 },
  data: { x: -180, y: 68, scale: 1.31 },
  containers: { x: 0, y: 0, scale: 1.02 },
};

const categoryVisuals: Record<ServerCategoryId, { src: string; alt: string }> = {
  network: { src: serverPartImages["nic-line"], alt: "双口 2.5 GbE 网卡" },
  hardware: { src: serverPartImages["cpu-line"], alt: "Ryzen 9 9950X 处理器与插座" },
  agent: { src: serverPartImages["gpu-line"], alt: "RTX 4090 与 3080 双显卡" },
  data: { src: serverPartImages["nvme-line"], alt: "三条 2 TB NVMe 固态硬盘" },
  containers: { src: serverPartImages["container-line"], alt: "三风扇托架" },
};

export function MachineDrawing({
  activeCategoryId,
  isExploded,
  returningToOverview,
  reduceMotion,
  visualOnly,
  onSelectCategory,
}: {
  activeCategoryId: ServerCategoryId;
  isExploded: boolean;
  returningToOverview: boolean;
  reduceMotion: boolean;
  visualOnly: boolean;
  onSelectCategory: (categoryId: ServerCategoryId) => void;
}) {
  const cameraFrame = isExploded
    ? (visualOnly ? visualCameraFrames : standardCameraFrames)[activeCategoryId]
    : { x: 0, y: 0, scale: visualOnly ? 1.08 : 0.82 };
  const exploded = isExploded ? 1 : 0;
  // Only a focused module is highlighted; the overview starts and returns neutral.
  const activePart = isExploded ? activeCategoryId : null;
  const movementTransition = reduceMotion
    ? { duration: 0 }
    : returningToOverview
      ? { type: "spring" as const, stiffness: 168, damping: 22, mass: 0.7 }
      : { type: "spring" as const, stiffness: 128, damping: 24, mass: 0.78 };
  const handleModuleKeyDown = (event: KeyboardEvent<SVGGElement>, categoryId: ServerCategoryId) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    onSelectCategory(categoryId);
  };

  return (
    <motion.div className="server-machine-camera" animate={cameraFrame} transition={movementTransition}>
      <svg className="server-machine original-refined" viewBox="0 0 1000 640" role="img" aria-label="home-serve 主机分层爆炸结构图">
        <MachineDefinitions />
        <MachineBackdrop />

        <motion.g className="server-machine-part server-machine-shell" animate={{ x: exploded * -210, rotate: exploded * -5 }} transition={movementTransition}>
          <g className="machine-load-group machine-load-shell">
            <ChassisArt />
          </g>
        </motion.g>

        <motion.g className="server-machine-part server-machine-board" animate={{ x: exploded * -24 }} transition={movementTransition}>
          <g className="machine-load-group machine-load-board">
            <BoardArt />
          </g>
        </motion.g>

        <motion.g className={`server-machine-part server-machine-cpu${activePart === "hardware" ? " is-active" : ""}`} animate={{ y: exploded * -118 }} transition={movementTransition}>
          <g className="machine-wire machine-load-group machine-load-component">
            <ProcessorArt />
          </g>
          <g className="machine-real-layer">
            <image className="machine-real-image" href={!visualOnly || activePart === "hardware" ? serverPartImages["cpu-line"] : undefined} x="353" y="132" width="360" height="360" preserveAspectRatio="xMidYMid meet" />
          </g>
        </motion.g>

        <motion.g className={`server-machine-part server-machine-ram${activePart === "hardware" ? " is-active" : ""}`} animate={{ x: exploded * 112, y: exploded * -60 }} transition={movementTransition}>
          <g className="machine-wire machine-load-group machine-load-component">
            <MemoryArt />
          </g>
        </motion.g>

        <motion.g className={`server-machine-part server-machine-nic${activePart === "network" ? " is-active" : ""}`} animate={{ x: exploded * -155, y: exploded * 76 }} transition={movementTransition}>
          <g className="machine-wire machine-load-group machine-load-component">
            <NetworkArt />
          </g>
          <g className="machine-real-layer">
            <image className="machine-real-image" href={!visualOnly || activePart === "network" ? serverPartImages["nic-line"] : undefined} x="295" y="252" width="330" height="330" preserveAspectRatio="xMidYMid meet" />
          </g>
        </motion.g>

        <motion.g className={`server-machine-part server-machine-gpu${activePart === "agent" ? " is-active" : ""}`} animate={{ x: exploded * 178, y: exploded * 84 }} transition={movementTransition}>
          <g className="machine-wire machine-load-group machine-load-component">
            <GraphicsArt />
          </g>
          <g className="machine-real-layer">
            <image className="machine-real-image" href={!visualOnly || activePart === "agent" ? serverPartImages["gpu-line"] : undefined} x="343" y="265" width="400" height="300" preserveAspectRatio="xMidYMid meet" />
          </g>
        </motion.g>

        <motion.g className={`server-machine-part server-machine-storage${activePart === "data" ? " is-active" : ""}`} animate={{ x: exploded * 218, y: exploded * -112 }} transition={movementTransition}>
          <g className="machine-wire machine-load-group machine-load-component">
            <StorageArt />
          </g>
          <g className="machine-real-layer">
            <image className="machine-real-image" href={!visualOnly || activePart === "data" ? serverPartImages["nvme-line"] : undefined} x="431" y="110" width="420" height="300" preserveAspectRatio="xMidYMid meet" />
          </g>
        </motion.g>

        <motion.g className={`server-machine-part server-machine-fans${activePart === "containers" ? " is-active" : ""}`} animate={{ y: exploded * 146 }} transition={movementTransition}>
          <g className="machine-wire machine-load-group machine-load-component">
            <FanTrayArt />
          </g>
          <g className="machine-real-layer">
            <image className="machine-real-image" href={!visualOnly || activePart === "containers" ? serverPartImages["container-line"] : undefined} x="315" y="353" width="420" height="260" preserveAspectRatio="xMidYMid meet" />
          </g>
        </motion.g>

        {!isExploded ? (
          <g
            className={`machine-module-hotspots${returningToOverview ? " is-returning" : ""}`}
            aria-label="可查看的服务器模块"
          >
            <g
              className="machine-module-hotspot machine-load-group machine-load-hotspot"
              role="button"
              tabIndex={0}
              aria-label="聚焦网络与入口模块"
              onPointerEnter={() => hoverFilm("network")}
              onPointerLeave={cancelHover}
              onFocus={() => warmFilm("network")}
              onPointerDown={() => warmFilm("network")}
              onClick={() => onSelectCategory("network")}
              onKeyDown={(event) => handleModuleKeyDown(event, "network")}
            >
              <title>查看网络与入口模块</title>
              <rect className="machine-module-hit" x="368" y="292" width="120" height="66" />
              <path className="machine-module-leader" d="M368 326H310" />
              <circle className="machine-module-marker" cx="368" cy="326" r="4" />
              <rect className="machine-module-action" x="198" y="295" width="112" height="26" />
              <path className="machine-module-accent" d="M198 295H240" />
              <text className="machine-module-label" x="300" y="312" textAnchor="end">NETWORK / 网络</text>
            </g>

            <g
              className="machine-module-hotspot machine-load-group machine-load-hotspot"
              role="button"
              tabIndex={0}
              aria-label="聚焦 CPU 与内存模块"
              onPointerEnter={() => hoverFilm("hardware")}
              onPointerLeave={cancelHover}
              onFocus={() => warmFilm("hardware")}
              onPointerDown={() => warmFilm("hardware")}
              onClick={() => onSelectCategory("hardware")}
              onKeyDown={(event) => handleModuleKeyDown(event, "hardware")}
            >
              <title>查看 CPU 与内存模块</title>
              <rect className="machine-module-hit" x="456" y="256" width="224" height="136" />
              <path className="machine-module-leader" d="M516 256V186" />
              <circle className="machine-module-marker" cx="516" cy="256" r="4" />
              <rect className="machine-module-action" x="448" y="151" width="136" height="30" />
              <path className="machine-module-accent" d="M448 151H496" />
              <text className="machine-module-label" x="516" y="170" textAnchor="middle">CPU + RAM / 硬件</text>
            </g>

            <g
              className="machine-module-hotspot machine-load-group machine-load-hotspot"
              role="button"
              tabIndex={0}
              aria-label="聚焦 NVMe 数据模块"
              onPointerEnter={() => hoverFilm("data")}
              onPointerLeave={cancelHover}
              onFocus={() => warmFilm("data")}
              onPointerDown={() => warmFilm("data")}
              onClick={() => onSelectCategory("data")}
              onKeyDown={(event) => handleModuleKeyDown(event, "data")}
            >
              <title>查看 NVMe 数据模块</title>
              <rect className="machine-module-hit" x="546" y="204" width="152" height="52" />
              <path className="machine-module-leader" d="M698 246H722" />
              <circle className="machine-module-marker" cx="698" cy="246" r="4" />
              <rect className="machine-module-action" x="724" y="216" width="110" height="30" />
              <path className="machine-module-accent" d="M790 216H834" />
              <text className="machine-module-label" x="734" y="235">NVMe / 数据</text>
            </g>

            <g
              className="machine-module-hotspot machine-load-group machine-load-hotspot"
              role="button"
              tabIndex={0}
              aria-label="聚焦 GPU 与 AI 模块"
              onPointerEnter={() => hoverFilm("agent")}
              onPointerLeave={cancelHover}
              onFocus={() => warmFilm("agent")}
              onPointerDown={() => warmFilm("agent")}
              onClick={() => onSelectCategory("agent")}
              onKeyDown={(event) => handleModuleKeyDown(event, "agent")}
            >
              <title>查看 GPU 与 AI 模块</title>
              <rect className="machine-module-hit" x="394" y="354" width="310" height="118" />
              <path className="machine-module-leader" d="M704 405H726" />
              <circle className="machine-module-marker" cx="704" cy="405" r="4" />
              <rect className="machine-module-action" x="728" y="375" width="106" height="30" />
              <path className="machine-module-accent" d="M790 375H834" />
              <text className="machine-module-label" x="738" y="394">GPU / AI</text>
            </g>

            <g
              className="machine-module-hotspot machine-load-group machine-load-hotspot"
              role="button"
              tabIndex={0}
              aria-label="聚焦 Docker 容器模块"
              onPointerEnter={() => hoverFilm("containers")}
              onPointerLeave={cancelHover}
              onFocus={() => warmFilm("containers")}
              onPointerDown={() => warmFilm("containers")}
              onClick={() => onSelectCategory("containers")}
              onKeyDown={(event) => handleModuleKeyDown(event, "containers")}
            >
              <title>查看 Docker 容器模块</title>
              <rect className="machine-module-hit" x="386" y="474" width="300" height="68" />
              <path className="machine-module-leader" d="M536 542V566" />
              <circle className="machine-module-marker" cx="536" cy="542" r="4" />
              <rect className="machine-module-action" x="467" y="568" width="138" height="30" />
              <path className="machine-module-accent" d="M467 568H515" />
              <text className="machine-module-label" x="536" y="587" textAnchor="middle">DOCKER / 容器</text>
            </g>
          </g>
        ) : null}
      </svg>
    </motion.div>
  );
}

const StationaryMachine = memo(MachineDrawing);

export function ServerExplodedStory({ categories, facts, capturedAt, visualOnly = false }: ServerExplodedStoryProps) {
  const reduceMotion = useReducedMotion() ?? false;
  const [activeCategoryId, setActiveCategoryId] = useState<ServerCategoryId>("network");
  const [selectedServiceId, setSelectedServiceId] = useState("tailscale");
  const [isExploded, setIsExploded] = useState(false);
  const [closing, setClosing] = useState(false);
  const [filmReady,setFilmReady]=useState(false);
  const [leavingService, setLeavingService] = useState(false);
  const [hasFocusedModule, setHasFocusedModule] = useState(false);
  const [openedServiceId, setOpenedServiceId] = useState<string | null>(null);

  const activeCategory = useMemo(
    () => categories.find((category) => category.id === activeCategoryId) ?? categories[0],
    [activeCategoryId, categories],
  );
  const selectedService = activeCategory.services.find((service) => service.id === selectedServiceId) ?? activeCategory.services[0];
  const openedService = activeCategory.services.find((service) => service.id === openedServiceId) ?? null;
  const activeVisual = categoryVisuals[activeCategory.id];
  const returningToOverview = hasFocusedModule && !isExploded;
  const connectorFrameRef = useRef<SVGSVGElement>(null);
  const [routes, setRoutes] = useState<ReturnType<typeof annotations>>([]);
  const showsFocusVisual = visualOnly && isExploded;
  useEffect(() => {
    const idle = window.setTimeout(() => { categoryOrder.forEach(primeStill); }, 120);
    // Once the overview has settled, fetch the five chapter films so the first click flies at once.
    const later = window.setTimeout(() => prefetchFilms(categoryOrder), 1500);
    return () => { window.clearTimeout(idle); window.clearTimeout(later); };
  }, []);
  useEffect(() => {
    const frame=connectorFrameRef.current;
    if(!showsFocusVisual||!frame)return;
    const fit=()=>{
      const next=annotations(activeCategoryId,frame);
      setRoutes(prev=>prev.length===next.length && prev.every((route,i)=>route.d===next[i].d) ? prev : next);
    };
    fit();
    const observer=new ResizeObserver(fit);
    observer.observe(frame);
    frame.parentElement?.querySelectorAll(".server-story-focus-heading, .server-story-module-list, .server-story-module-list li").forEach(el=>observer.observe(el));
    document.fonts.ready.then(()=>{ if (frame.isConnected) fit(); });
    return ()=>observer.disconnect();
  },[showsFocusVisual,activeCategoryId]);

  const selectCategory = useCallback((category: ServerCategory) => {
    primeStill(category.id);
    setHasFocusedModule(true);
    setIsExploded(true);
    setActiveCategoryId(category.id);
    setSelectedServiceId(category.services[0].id);
    setOpenedServiceId(null);
  }, []);
  const openChapter=useCallback((id: ServerCategoryId)=>{
    const category=categories.find(item=>item.id===id);
    if (category)selectCategory(category);
  },[categories,selectCategory]);
  useEffect(() => {
    if (!showsFocusVisual) return;
    const t = window.setTimeout(() => {
      activeCategory.services.forEach(({id})=>primeService(id));
      prefetchServices(activeCategory.services.map(({id})=>id));
    }, 880);
    return () => window.clearTimeout(t);
  }, [showsFocusVisual, activeCategory]);

  const returnFromService = () => {
    setFilmReady(false);
    setLeavingService(false);
    setOpenedServiceId(null);
  };
  const returnToMachine = () => {
    setIsExploded(false);
    setClosing(false);
  };
  const dismiss = () => {
    if (!isExploded || closing || leavingService) return;
    if (openedServiceId) {setLeavingService(true);return}
    if (!visualOnly) {returnToMachine();return}
    setClosing(true);
  };
  useEffect(()=>{
    if (!isExploded) return;
    const escape=(event:globalThis.KeyboardEvent)=>{
      if(event.key==="Escape" && !event.defaultPrevented) dismiss();
    };
    window.addEventListener("keydown",escape);
    return ()=>window.removeEventListener("keydown",escape);
  },[isExploded,openedServiceId,closing,leavingService,visualOnly]);
  const handleStageClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (!isExploded || !(event.target instanceof Element)) return;
    if (event.target.closest(".service-legend, .server-story-focus-heading, .server-story-module-list li, .server-story-service-page-copy, .server-story-service-details, button, a")) return;
    // Hit-test the rendered silhouette, including the gap between the two cards.
    const img=event.currentTarget.querySelector<HTMLImageElement>(".server-story-focus-visual:has(.assembly[data-phase=ready]) > img");
    if(!openedServiceId && img?.naturalWidth) {
      const r=img.getBoundingClientRect();
      const x=(event.clientX-r.x)*img.naturalWidth/r.width;
      const y=(event.clientY-r.y)*img.naturalHeight/r.height;
      if(x>=0 && y>=0 && x<img.naturalWidth && y<img.naturalHeight) {
        const mask=document.createElement("canvas");
        mask.width=mask.height=1;
        const ctx=mask.getContext("2d",{willReadFrequently:true});
        if(ctx) {
          ctx.drawImage(img,Math.floor(x),Math.floor(y),1,1,0,0,1,1);
          if(ctx.getImageData(0,0,1,1).data[3]>32)return;
        }
      }
    }
    dismiss();
  };

  return (
    <section
      className={`server-topology server-story${visualOnly ? " is-visual-only" : ""}`}
      aria-labelledby="server-page-title"
      data-story-stage={activeCategoryId}
      data-story-exploded={isExploded ? "true" : "false"}
      data-story-overview-entry={hasFocusedModule ? "return" : "initial"}
      data-reduced-motion={reduceMotion ? "true" : "false"}
    >
      <div className="server-story-stage" onClick={handleStageClick}>
        <SceneLineOrnaments variant="server" />
        {visualOnly ? <h1 id="server-page-title" className="sr-only">我的服务器</h1> : null}
        {visualOnly ? null : <header className="server-story-heading">
          <div>
            <h1 id="server-page-title">我的服务器</h1>
            <p>一台自己组装、自己维护，也真正承载项目与生活的 Linux 主机。</p>
          </div>
          <dl className="server-story-facts" aria-label="服务器历史快照">
            {facts.map((fact) => (
              <div key={fact.label}>
                <dt>{fact.label}</dt>
                <dd>{fact.value}</dd>
              </div>
            ))}
          </dl>
          <p className="server-facts-captured">{`主机快照 · ${capturedAt}`}</p>
        </header>}

        <div className="server-story-visual" inert={visualOnly && isExploded}>
          <StationaryMachine
            activeCategoryId={visualOnly ? "network" : activeCategoryId}
            isExploded={visualOnly ? false : isExploded}
            returningToOverview={returningToOverview && !visualOnly}
            reduceMotion={reduceMotion}
            visualOnly={visualOnly}
            onSelectCategory={openChapter}
          />
        </div>

        {visualOnly ? (
          <>
            <div className="server-story-overview-copy" inert={isExploded}>
                <div className="server-story-overview-heading">
                  <WeightWave paused={isExploded} className="server-story-overview-wave" text="home-serve" />
                  <h2>我的服务器</h2>
                  <p>自己组装、自己维护，也真正承载项目与生活的 Linux 主机。</p>
                </div>
                <dl className="server-story-overview-facts" aria-label="服务器历史快照">
                  {facts.map((fact) => (
                    <div key={fact.label}>
                      <dt>{fact.label}</dt>
                      <dd>{fact.value}</dd>
                    </div>
                  ))}
                </dl>
                <p className="server-facts-captured">{`主机快照 · ${capturedAt}`}</p>
            </div>
            {isExploded && openedService ? (
              <ServicePassage key={openedService.id} id={openedService.id} closing={leavingService} onClosed={returnFromService}>
                <button type="button" className="server-story-service-back" onClick={dismiss}>
                  <span aria-hidden="true">←</span>
                  返回 {activeCategory.label}
                </button>
                <ServiceLeaders id={openedService.id} />
                <div className="server-story-service-page-image">
                  <ServiceAssembly id={openedService.id} name={openedService.name} closing={leavingService} onFilmReady={()=>setFilmReady(true)} />
                </div>
                <div className="server-story-service-page-copy">
                  <span>{activeCategory.shortLabel} / {openedService.kind}</span>
                  <h2>{openedService.name}</h2>
                  <p>{openedService.description}</p>
                </div>
                <dl className="server-story-service-details" aria-label={`${openedService.name}部署详情`}>
                  <div data-service-detail="connection"><dt>连接关系</dt><dd>{openedService.connection}</dd></div>
                  <div data-service-detail="deployment"><dt>部署记录</dt><dd>{openedService.deployment}</dd></div>
                  <div data-service-detail="entry">
                    <dt>项目入口</dt>
                    <dd>
                      {openedService.entryUrl ? (
                        <a href={openedService.entryUrl} target="_blank" rel="noreferrer">
                          {openedService.entryLabel}
                        </a>
                      ) : (
                        <span>{openedService.entryLabel}</span>
                      )}
                    </dd>
                  </div>
                </dl>
              </ServicePassage>
            ) : null}
            {isExploded ? (
              <div key={`focus-${activeCategory.id}`} className="server-story-focus-copy" data-part={activeCategory.id}
                inert={!!openedService}>
                <header className="server-story-focus-heading">
                  <span className="server-module-key"><i aria-hidden="true" />{activeCategory.shortLabel}</span>
                  <h2>{activeCategory.label}</h2>
                  <p>{activeCategory.description}</p>
                </header>
                <div className="server-story-focus-visual">
                  <img src={activeVisual.src} alt={activeVisual.alt} />
                  <AssemblyMotion part={activeCategory.id} closing={closing} onClosed={returnToMachine} suspended={filmReady && !!openedService && !leavingService} />
                </div>

                <svg ref={connectorFrameRef} className="server-story-service-connectors" aria-hidden="true">
                  {routes.length === 5 && activeCategory.services.map((service, index) => {
                    const {ax, ay, bx, by, d} = routes[index];
                    return (
                      <g key={service.id} data-route={service.id}>
                        <path d={d} pathLength="1" />
                        <circle className="server-pin" cx={ax} cy={ay} r="4" />
                        <circle className="server-pin-dot" cx={ax} cy={ay} r="1.4" />
                        <circle className="route-signal" r="3" style={{offsetPath:'path("'+d+'")'}} />
                        <rect x={bx - 2.5} y={by - 2.5} width="5" height="5" />
                      </g>
                    );
                  })}
                </svg>

                <ul className="server-story-module-list" aria-label={`${activeCategory.label}模块`}>
                  {activeCategory.services.map((service, index) => (
                    <li key={service.id} data-service={service.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedServiceId(service.id);
                          setOpenedServiceId(service.id);
                        }}
                        aria-label={`查看 ${service.name} 介绍`}
                        onPointerEnter={() => warmService(service.id)}
                        onFocus={() => warmService(service.id)}
                        onTouchStart={() => warmService(service.id)}
                      >
                        <span className="server-story-module-index">{String(index + 1).padStart(2, "0")}</span>
                        <span className="server-story-module-copy">
                          <span>
                            <strong>{service.name}</strong>
                            <em>{service.kind}</em>
                          </span>
                          <small>{service.connection}</small>
                        </span>
                        <span className="server-story-module-arrow" aria-hidden="true">↗</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </>
        ) : null}

        {visualOnly ? null : <aside className="server-story-panel" aria-live="polite">
          <div className="server-story-panel-heading">
            <span aria-hidden="true">{activeCategory.icon}</span>
            <div>
              <small>{activeCategory.shortLabel}</small>
              <h2>{activeCategory.label}</h2>
            </div>
          </div>
          <p className="server-story-category-copy">{activeCategory.description}</p>

          <div className="server-story-services" aria-label={`${activeCategory.label}节点`}>
            {activeCategory.services.map((service) => {
              const isSelected = selectedService.id === service.id;
              return (
                <button
                  key={service.id}
                  type="button"
                  className={`topology-satellite${isSelected ? " is-selected" : ""}`}
                  aria-pressed={isSelected}
                  onClick={() => setSelectedServiceId(service.id)}
                  onPointerMove={() => setSelectedServiceId(service.id)}
                  onFocus={() => setSelectedServiceId(service.id)}
                >
                  <strong>{service.name}</strong>
                  <small>{service.kind}</small>
                </button>
              );
            })}
          </div>

          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={`${activeCategory.id}-${selectedService.id}`}
              className="server-story-service-detail"
              initial={reduceMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? undefined : { opacity: 0, y: -8 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            >
              <h3>{selectedService.name}</h3>
              <p>{selectedService.description}</p>
              <span>{selectedService.connection}</span>
            </motion.div>
          </AnimatePresence>
        </aside>}

        {visualOnly ? null : <nav className="server-story-nav" aria-label="服务器结构章节">
          {categoryOrder.map((categoryId) => {
            const category = categories.find((item) => item.id === categoryId);
            if (!category) return null;
            return (
              <button
                key={category.id}
                type="button"
                className={`topology-category${activeCategoryId === category.id ? " is-active" : ""}`}
                data-topology-connector={category.id}
                aria-pressed={activeCategoryId === category.id}
                aria-current={activeCategoryId === category.id ? "step" : undefined}
                onClick={() => selectCategory(category)}
              >
                <span aria-hidden="true">{category.icon}</span>
                {category.label}
              </button>
            );
          })}
        </nav>}
      </div>
    </section>
  );
}
