import { useState } from "react";
import { serverSnapshot as system } from "../data/server";
import { usePortfolioLanguage } from "../i18n/PortfolioLanguage";
import { primeAhead, warmFilm, filmKey, prefetchFilms } from "../lib/assemblyStage";
import { mayFetchAhead } from "../lib/lineSpeed";
import { prefetchServiceImage } from "../lib/serviceImageLoader";
import { AssemblyMotion } from "./AssemblyMotion";
import { ServerServiceArt } from "./ServerServiceArt";
import "./ServiceAssembly.css";

// Fetch every service film of an open chapter, in list order, ahead of the click.
export function prefetchServices(ids: string[]) {
  primeAhead(ids.map(id => filmKey("detail-" + id)));
  prefetchFilms(ids.map(id => "detail-" + id), true);
}

export function warmService(id: string) {
  warmFilm(filmKey("detail-" + id));
  prefetchServiceImage(id);
}

// A pointer or the focus passing over a service is a hint, a press is a choice; on a slow line only the choice counts.
export function approachService(id: string) {
  if (mayFetchAhead()) warmService(id);
}

type View = [key: string, label: string, caption: string];

function selections(id: string, en: boolean): View[] {
  const all = en ? "All" : "全部";
  switch (id) {
    case "gpu":
      return [
        ["all", all, en ? "4090 above  ·  3080 below" : "上方 4090  ·  下方 3080"],
        ["4090", system.primaryGpu.name, system.primaryGpu.memoryGB + (en ? " GB VRAM" : " GB 显存")],
        ["3080", system.secondaryGpu.name, system.secondaryGpu.memoryGB + (en ? " GB VRAM" : " GB 显存")],
      ];
    case "nvme":
      return [
        ["all", all, en ? "3 × 2 TB  ·  NVMe" : "3 × 2 TB  ·  固态存储"],
        ["1", en ? "System" : "系统", "01  /  990 EVO Plus  ·  2 TB"],
        ["2", en ? "Apps" : "应用", "02  /  990 PRO  ·  2 TB"],
        ["3", en ? "Expansion" : "扩展", "03  /  Kingston  ·  2 TB"],
      ];
    case "cpu":
      return [
        ["all", all, "AM5  /  X870E  ·  " + system.memory + " DDR5"],
        ["cpu", "CPU", system.cpuModel + "  ·  " + system.cpuCores + "C  /  " + system.cpuThreads + "T"],
        ["ram", "DDR5", "4 × 32 GB  ·  3600 MT/s"],
      ];
    default:
      return [];
  }
}

// Targets follow the Blender camera, including the space between both cards.
// The labelled legend is the equivalent keyboard and screen-reader control.
const targets:Record<string,Record<string,string>>={
  gpu:{
    "4090":"7% 33%, 75% 7%, 89% 21%, 89% 35%, 26% 61%, 7% 43%",
    "3080":"21% 68%, 81% 45%, 92% 57%, 92% 72%, 36% 93%, 21% 81%"
  },
  cpu:{
    cpu:"12% 28%, 55% 28%, 55% 73%, 12% 73%",
    ram:"58% 24%, 84% 24%, 84% 77%, 58% 77%"
  },
  nvme:{
    "1":"5.5% 15.5%,94.5% 15.5%,94.5% 36%,5.5% 36%",
    "2":"5.5% 40%,94.5% 40%,94.5% 60%,5.5% 60%",
    "3":"5.5% 65%,94.5% 65%,94.5% 84.5%,5.5% 84.5%"
  }
};

type Props = { id: string; name: string; closing?: boolean; onFilmReady?: () => void; onClosed?: () => void };

export function ServiceAssembly({id, name, closing, onClosed, onFilmReady}: Props) {
  const en = usePortfolioLanguage().language === "en";
  const [active, setActive] = useState("all");
  const views = selections(id, en);
  const view = views.find(v => v[0] === active) ?? views[0];
  return (
    <div className="service-figure" data-detail={id} data-highlight={active}>
      <div className="service-model">
        <ServerServiceArt serviceId={id} name={name} />
        <AssemblyMotion part={"detail-"+id} closing={closing} onClosed={onClosed} onFilmReady={onFilmReady} />
        {targets[id] && <div className="service-inspect" aria-hidden="true">
          {Object.entries(targets[id]).map(([key,polygon])=>
            <button key={key} type="button" tabIndex={-1} aria-label={views.find(v=>v[0]===key)?.[1]}
              style={{clipPath:"polygon("+polygon+")"}}
              onClick={()=>setActive(active===key?"all":key)} />
          )}
        </div>}
      </div>
      {view && <div className="service-legend" data-no-translate="">
        <div role="group" aria-label={en ? "Highlight a component" : "高亮部件"}>
          {views.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={key === active}
              onClick={() => setActive(key)}>
              {label}
            </button>
          ))}
        </div>
        <output aria-live="polite"><span key={active}>{view[2]}</span></output>
      </div>}
    </div>
  );
}
