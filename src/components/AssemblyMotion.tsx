import { useLayoutEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import { flightParts } from "../assets/flightParts";
import { ASSEMBLE_MS, RELEASE_MS, CLEAR_MS, exchangeTracks } from "../lib/sceneExchange";
import { area, constrained, filmKey } from "../lib/assemblyStage";
import { mayFetchAhead } from "../lib/lineSpeed";
import { usePortfolioLanguage } from "../i18n/PortfolioLanguage";
import { createMotorBank } from "../lib/rotors";
import { activityPlate, observeActivity } from "./AssemblyActivity";
import "./Backdrop.css";
import "./AssemblyMotion.css";

type Props = {
  part: string;
  closing?: boolean;
  onFilmReady?: () => void;
  onRest?: () => void;
  onClosed?: () => void;
  suspended?: boolean;
};
// How long a model may take before the still takes its place. On a slow line that is the normal case, so there it waits
// for the model and shows how far it is.
const PATIENCE_MS = 1400;
const SLOW_PATIENCE_MS = 60_000;
const clamp = (v:number) => Math.max(0,Math.min(1,v));
const ramp = (v:number) => { const q=clamp(v);return q*q*(3-2*q) };
function cluster(part:string,name:string,index:number) {
  if(part==="detail-gpu")return name.slice(0,4);
  if(part==="detail-nvme")return String(index+1);
  if(part==="detail-cpu")return index===0?"board":index===1?"cpu":"ram";
  return "assembly";
}

export function AssemblyMotion({part,closing=false,onRest,onClosed,onFilmReady,suspended=false}:Props) {
  const root=useRef<HTMLDivElement>(null);
  const driver=useRef<{close:()=>void;pause:(value:boolean)=>void}|null>(null);
  const en=usePortfolioLanguage().language==="en";
  const [loading,setLoading]=useState<number|null>(null);
  const handlers=useRef({onRest,onClosed,onFilmReady});
  const reduced=useReducedMotion();
  const detail=part.startsWith("detail-");
  const fromDetailSet=detail && filmKey(part)===part;
  const IN=detail?ASSEMBLE_MS:570, INK=detail?0:170, OUT=detail?RELEASE_MS:520;
  const pieces=flightParts[filmKey(part)];
  const paused=useRef(suspended);
  useLayoutEffect(()=>{
    // The old fan stays in motion until its last visible frame.
    const suspend=()=>{paused.current=suspended;driver.current?.pause(suspended)};
    if(!suspended){suspend();return}
    const timer=window.setTimeout(suspend,CLEAR_MS+18);
    return ()=>window.clearTimeout(timer);
  },[suspended]);
  const still=!!reduced || !!constrained() || !pieces?.length;
  useLayoutEffect(()=>{handlers.current={onRest,onClosed,onFilmReady}});
  useLayoutEffect(()=>{
    const plane=root.current;
    const host=plane?.parentElement;
    if(!plane||!host)return;
    const focus=host.closest<HTMLElement>(".server-story-focus-copy");
    const stage=focus?.closest<HTMLElement>(".server-story-stage");
    const machine=stage?.querySelector<HTMLElement>(".server-story-visual");
    const summary=stage?.querySelector<HTMLElement>(".server-story-overview-copy");
    const ornaments=stage?.querySelector<SVGSVGElement>(".scene-line-ornaments");
    const heading=focus?.querySelector<HTMLElement>(".server-story-focus-heading");
    const list=focus?.querySelector<HTMLElement>(".server-story-module-list");
    const lines=focus?.querySelector<SVGSVGElement>(".server-story-service-connectors");
    const poster=host.querySelector<HTMLElement>(":scope > img, :scope > .service-art");
    const mobile=detail ? null : host.closest<HTMLElement>(".mobile-flight");
    const desktopDetail=detail && !!host.closest(".server-story-service-page");
    const elements=Array.from(plane.querySelectorAll<HTMLElement>("[data-piece]"));
    const imgs=Array.from(plane.querySelectorAll<HTMLImageElement>("img[data-piece], img[data-needle]"));
    const manual=false;
    const mounts=elements.flatMap((el,i)=>el instanceof HTMLCanvasElement ? [{canvas:el,piece:pieces[i]}] : []);
    const bank=createMotorBank(mounts,manual);
    const rotors=mounts.length?[bank]:[];
    const shadow=plane.querySelector<HTMLImageElement>(".assembly-shadow");
    const overview=[machine,summary,ornaments];
    let coastingFrom=-1;
    let tracks:Animation[]=[];
    let cancelled=false,back=false,rest=false,closed=false,fallback=still,started=false;
    let frame=0, fraction=0, ink=0, turn=1, inkAtTurn=1, start=0, readiness=0;
    const now=()=>Number(document.timeline.currentTime ?? performance.now());

    // Give the compositor one start time per journey. Returning uses a
    // forward-running clock on a reversed effect, including a mid-air turn.
    // The original texture stays mounted throughout the change of direction.
    const runTrack=(track: Animation)=>{
      const timing={duration: back ? OUT : IN, direction: back ? "reverse" as const : "normal" as const};
      track.effect?.updateTiming(timing);
      track.startTime=back ? start-(1-turn)*OUT : start;
    };
    const run=()=>{for(const track of tracks)runTrack(track)};

    // Film coordinates are relative to the square Blender camera gate.
    // Transform each original texture around its own pivot, including the last frame.
    let width=-1,height=-1;
    const arrange=()=>{
      const w=host.clientWidth,h=host.clientHeight;
      if(width===w && height===h)return;
      width=w;height=h;
      const {x,y,side}=area(part,w,h,innerWidth<768);
      host.style.setProperty("--film-x",x+"px");
      host.style.setProperty("--film-y",y+"px");
      host.style.setProperty("--film-side",side+"px");
      const ratio=side/(fromDetailSet ? 2448 : 2560);
      // The main SVG still launches from outside the viewport. Each service
      // takes over from the seated model with a shorter radial assembly.
      const serviceDistance=side*(fromDetailSet ? .80 : .285);
      const previous=tracks;
      tracks=detail?exchangeTracks(host,side):[];
      for(const [i,asset] of elements.entries()){
        const el=asset.closest<HTMLElement>("[data-mount]") ?? asset;
        const {box:[l,t,bw,bh],path:[mx,my,a,b,angle]}=pieces[i];
        const cx=x+ratio*(l+bw/2),cy=y+ratio*(t+bh/2);
        const rad=Math.abs(angle)*Math.PI/180;
        const dx=detail ? mx*serviceDistance : w/2-cx + mx*(w/2+ratio*(Math.cos(rad)*bw+Math.sin(rad)*bh)/2+3);
        const dy=detail ? my*serviceDistance : h/2-cy + my*(h/2+ratio*(Math.cos(rad)*bh+Math.sin(rad)*bw)/2+3);
        // Rasterize straight into the display-sized layer. Scaling a 2000px
        // texture as a CSS transform otherwise makes a very large Retina tile.
        const targetW=bw*ratio,targetH=bh*ratio;
        el.style.width=targetW+"px";el.style.height=targetH+"px";
        const keys: Keyframe[]=[];
        // Ease into the flight, then shed speed continuously until the part seats.
        // All channels share a document timeline so JS work cannot split the group.
        for(let j=0;j<=32;j++){
          const u=j/32,s=1-u;
          const distance=s*s*s*(1+2.25*u);
          const tx=cx-targetW/2+dx*distance,ty=cy-targetH/2+dy*distance;
          const roll=angle*(detail ? .58 : 1)*s*s*s*(1+1.8*u);
          const transform='translate3d('+tx+'px,'+ty+'px,0) rotate('+roll+'deg)';
          const offset=(a*(1-u)+b*u)/100;
          const pose=detail?{transform,opacity:ramp(u*5)}:{transform};
          if(j===0 && a>0)keys.push({offset:0,...pose});
          keys.push({offset,...pose});
          if(j===32 && b<100)keys.push({offset:1,...pose});
        }
        const effect=new KeyframeEffect(el,keys,{duration:IN,easing:"linear",fill:"both"});
        const track=new Animation(effect,document.timeline);
        tracks.push(track);
      }
      for(const track of tracks){
        if(started && !manual && !reduced)runTrack(track);
        else track.currentTime=fraction*IN;
      }
      for(const track of previous)track.cancel();
    };

    const paint=(t:number,stroke:number,seconds=0)=>{
      fraction=clamp(t);ink=clamp(stroke);
      if(manual || (reduced && detail))for(const track of tracks)track.currentTime=fraction*IN;
      if(back && coastingFrom<0)coastingFrom=seconds;
      const coast=back?Math.max(0,seconds-coastingFrom):0;
      const spinTime=back ? coastingFrom + (1-Math.exp(-3*coast))/3 : seconds;
      for(const rotor of rotors)rotor.update(spinTime,manual);
      const home=1-ramp((fraction-.04)/.39);
      mobile?.style.setProperty("--home-opacity",String(home));
      for(const layer of overview)if(layer)layer.style.opacity=String(home);
      if(heading)heading.style.opacity=String(ramp((fraction-.51)/.36));
      if(list){
        list.style.opacity=String(ramp((ink-.04)/.88));
        list.style.visibility=ink>0?"visible":"hidden";
      }
      if(lines && (stroke>0 || lines.style.visibility!=="hidden")){
        lines.style.setProperty("--ink",String(-((1-ink)**2)));
        lines.style.setProperty("--pin",String(clamp(ink*7)));
        lines.style.setProperty("--tip",String(ramp((ink-.62)/.3)));
        lines.style.visibility=ink>0?"visible":"hidden";
      }
      // A poster is used only if animation is unavailable. Never exchange it for the
      // moving layers during docking, on the first reverse frame, or on a resize.
      if(poster)poster.style.opacity=fallback?String(desktopDetail ? 1 : ramp(fraction/.8)):"0";
      plane.style.opacity=fallback?"0":"1";
      if(shadow)shadow.style.opacity=String(.17*ramp((fraction-.45)/.46));
      const state=back?"leaving":t<1?"arriving":ink<1?"drawing":"ready";
      if(plane.dataset.phase!==state)plane.dataset.phase=state;
      if(!back && !rest && t>=1 && ink>=1){rest=true;handlers.current.onRest?.()}
      if(back && !closed && t<=0){closed=true;handlers.current.onClosed?.()}
    };

    function step(){
      if(cancelled)return;
      const elapsed=Math.max(0,now()-start);
      const seconds=back ? coastingFrom+elapsed/1000 : elapsed/1000;
      if(back){
        paint(turn-elapsed/OUT,inkAtTurn*(1-clamp(elapsed/95)),seconds);
        if(!closed)frame=requestAnimationFrame(step);
      }else{
        if(!rest)paint(elapsed/IN,INK?(elapsed-IN)/INK:1,seconds);
        else if(!paused.current)for(const rotor of rotors)rotor.update(seconds);
        if(!rest || (bank.mainThread && !fallback))frame=requestAnimationFrame(step);
      }
    }
    const close=()=>{
      if(back||closed||cancelled)return;
      cancelAnimationFrame(frame);clearTimeout(readiness);loaded();
      const pivot=now();
      turn=started?clamp((pivot-start)/IN):fraction;
      inkAtTurn=ink;back=true;
      if(manual)return;
      if(!turn || reduced || (still && !detail)){paint(0,0);return}
      coastingFrom=Math.max(0,(pivot-start)/1000);
      bank.coast(coastingFrom);
      start=pivot;
      run();
      frame=requestAnimationFrame(step);
    };
    driver.current={close,pause:bank.pause};
    arrange();
    // On a fast line the model is here before this would show.
    const slow=!mayFetchAhead();
    const loaded=()=>setLoading(null);
    if(slow){
      const waits:Promise<unknown>[]=still
        ? (poster instanceof HTMLImageElement ? [poster.decode()] : [])
        : [...imgs.map(im=>im.decode()),bank.ready];
      let here=0;
      setLoading(0);
      for(const wait of waits)wait.then(()=>{here+=1;if(!cancelled&&!started)setLoading(here/waits.length)},()=>undefined);
      // A model further down the page waits for the visitor to reach it, with nothing left to load.
      void Promise.allSettled(waits).then(()=>{if(!cancelled)loaded()});
    }
    let viewport:IntersectionObserver|undefined;
    const disconnectActivity=observeActivity(plane);
    const observer=new ResizeObserver(arrange);
    observer.observe(host);
    let waitForStill:MutationObserver|undefined;
    if(!manual && still && !detail) {
      start=now();started=true;
      paint(1,1);
    }else{
      paint(0,0);
      if(!manual){
        const begin=(failed:boolean)=>{
          if(started||cancelled||back)return;
          clearTimeout(readiness);
          // A still can arrive later than the layers (or be the only
          // available representation). Do not fade a ready model to white.
          if(failed && detail && poster?.dataset.imageState==="loading"){
            waitForStill??=new MutationObserver(()=>begin(true));
            waitForStill.observe(poster,{attributes:true,attributeFilter:["data-image-state"]});
            return;
          }
          waitForStill?.disconnect();
          fallback=failed;
          start=now();started=true;
          loaded();
          if(detail)handlers.current.onFilmReady?.();
          if(reduced){paint(1,1);return}
          if(!failed)bank.launch(start);
          if(!failed || detail)run();
          frame=requestAnimationFrame(step);
        };
        const prepare=()=>{
          if(cancelled || back || started)return;
          if(still){begin(true);return}
          void Promise.all([...imgs.map(im=>im.decode()),...rotors.map(rotor=>rotor.ready)]).then(()=>begin(false),()=>begin(true));
          readiness=window.setTimeout(()=>begin(true),slow?SLOW_PATIENCE_MS:PATIENCE_MS);
        };
        // On a phone the first service sits below the list. Keep its first pose
        // until the viewer reaches the model, including when scrolling by hand.
        if(detail && !still && host.closest(".mobile-flight") && "IntersectionObserver" in window) {
          viewport=new IntersectionObserver(([entry])=>{
            if(entry.intersectionRatio<.22)return;
            viewport?.disconnect();
            prepare();
          }, {threshold:.22});
          viewport.observe(host);
        } else prepare();
      }
    }
    return ()=>{
      cancelled=true;cancelAnimationFrame(frame);clearTimeout(readiness);loaded();
      waitForStill?.disconnect();viewport?.disconnect();observer.disconnect();driver.current=null;
      disconnectActivity?.();
      bank.release();
      mobile?.style.removeProperty("--home-opacity");
      for(const track of tracks)track.cancel();
      for(const layer of overview)if(layer)layer.style.opacity="";
    };
  },[part,pieces,still,fromDetailSet,detail,IN,INK,OUT,reduced]);
  useLayoutEffect(()=>{if(closing)driver.current?.close()},[closing,part,still]);
  // Composite a whole card or DIMM bank before adjusting its opacity. The
  // back plates must not show through a highlighted front plate.
  const groups=new Map<string,typeof pieces>();
  if(!still)pieces.forEach((piece,index)=>{
    const label=cluster(part,piece.name,index);
    if(!groups.has(label))groups.set(label,[]);
    groups.get(label)!.push(piece);
  });
  return <><div className="assembly" ref={root} aria-hidden="true" data-phase="arriving" data-covered={suspended || undefined} data-no-translate="" data-theme-live="">
    {!still && pieces[0].shadow && <img className="assembly-shadow" src={pieces[0].shadow} alt="" draggable={false} />}
    {[...groups].map(([label,batch])=><div key={label} data-component={label}>
      {batch.map(piece=>piece.rotor ?
      <canvas key={piece.name} data-piece={piece.name} data-rotor="0" width={piece.box[2]} height={piece.box[3]} /> :
      activityPlate(filmKey(part), pieces.indexOf(piece), piece))}
    </div>)}
  </div>
  {loading===null ? null : <div className="assembly-loading" role="status" data-no-translate="">
    <span>{en ? "Loading model" : "正在加载模型"}</span>
    <i aria-hidden="true"><b style={{transform:`scaleX(${Math.max(.04,loading)})`}} /></i>
    <span aria-hidden="true">{Math.round(loading*100)}%</span>
  </div>}</>;
}
