import BladeWorker from "./blade.worker?worker&inline";
import { bladePhase, bladeTick, drawStarter } from "./bladeClock";
import type { FlightPiece } from "../assets/flightParts";

type Sheet = HTMLImageElement | ImageBitmap;

// Each small starter carries eight phases at the final resolution. Decode it
// once on approach, sharing the same bitmap with the canvas on click.
const starters = new Map<FlightPiece, Promise<Sheet>>();
export function primeRotor(piece: FlightPiece) {
  const cached=starters.get(piece);
  if (cached) return cached;
  if (starters.size >= 5) starters.delete(starters.keys().next().value!);
  const request=(async (): Promise<Sheet> => {
    try {
      const res=await fetch(piece.src);
      if(!res.ok) throw new Error("Missing starter");
      return await createImageBitmap(await res.blob());
    } catch {
      const img=new Image();
      img.decoding="async";
      img.src=piece.src;
      await img.decode();
      return img;
    }
  })();
  request.catch(()=>starters.delete(piece));
  starters.set(piece,request);
  return request;
}

// Six columns by four rows sample one complete blade pitch. Each cell is a
// Cycles render around the shaft axis, with a fixed centre cap and shroud.
export function createRotor(canvas:HTMLCanvasElement, piece:FlightPiece, index:number) {
  const w=canvas.width,h=canvas.height;
  const ctx=canvas.getContext("2d",{alpha:true})!;
  let first:Sheet;
  const period=piece.name.startsWith("3080") ? .42 : .4;
  const wait=piece.path[2]*.0057;
  let last=-1,blend=-1,disposed=false;
  let strip:ImageBitmap|HTMLImageElement|undefined;
  let source:CanvasImageSource|undefined;
  let scheduled=0;
  const stop=new AbortController();
  const draw=(img:CanvasImageSource,frame:number)=>{
    if(disposed)return;
    ctx.globalCompositeOperation="copy";
    const firstLoop=img===first;
    const tile=firstLoop ? frame/3 : frame;
    const cols=firstLoop ? 4 : 6;
    ctx.drawImage(img,w*(tile%cols),h*Math.floor(tile/cols),w,h,0,0,w,h);
    canvas.dataset.rotor=String(frame);
    source=img;
    last=frame;
  };
  const ready=primeRotor(piece).then(sheet=>{
    if (disposed)return;
    first=sheet;
    draw(first,0);
  });

  // Defer the much larger loops until the first layers are already in flight.
  // Stagger decoding so it cannot hold up the opening pose or the annotation lines.
  const load=async()=>{
    let image:ImageBitmap|HTMLImageElement;
    if(disposed)return false;
    try {
      const response=await fetch(piece.rotor!,{signal:stop.signal});
      if(!response.ok)throw new Error('Missing rotor sheet');
      image=await createImageBitmap(await response.blob());
    }catch{
      if(disposed)return false;
      const alternate=new Image();
      alternate.decoding="async";
      alternate.src=piece.rotor!;
      await alternate.decode();
      image=alternate;
    }
    if(disposed||image.width!==w*6||image.height!==h*4){
      if("close" in image)image.close();
      return false;
    }
    strip=image;
    return true;
  };
  let loading:Promise<boolean>|undefined;
  const preload=()=>loading??=load().catch(()=>false);
  const launch=()=>{scheduled=window.setTimeout(preload,25+index*32)};
  // The compact 4x2 strip contains every third phase of the 6x4 sheet.
  // The same shaft clock drives both sheets from the start of the part's flight.
  function update(seconds:number,_recording=false){
    if(disposed || last<0)return;
    if(strip){
      const phase=bladePhase(seconds,wait,period,true);
      if(phase!==last || source!==strip)draw(strip,phase);
      return;
    }
    // Until the full sheet is decoded, blend neighbouring starter cells every frame.
    const tick=bladeTick(seconds,wait,period);
    const key=Math.round(tick*8);
    if(key===blend)return;
    blend=key;
    drawStarter(ctx,first,tick,w,h);
    source=first;
    last=bladePhase(seconds,wait,period,false);
    canvas.dataset.rotor=String(last);
  }
  function release(){
    disposed=true;
    window.clearTimeout(scheduled);
    stop.abort();
    if(strip && "close" in strip)strip.close();
    strip=undefined;
  }
  return {ready,launch,preload,update,release};
}

// A group shares a single worker and RAF clock. A blocked worker or missing
// OffscreenCanvas falls back to the exact same pitches on the main thread.
type Mount = { canvas: HTMLCanvasElement; piece: FlightPiece };
export function createMotorBank(mounts:Mount[],manual:boolean) {
  let worker:Worker | undefined;
  let closed=false, active=false, transferred=false, paused=false;
  let local:ReturnType<typeof createRotor>[]=[];
  let watchdog=0;
  const timers:number[]=[];
  const controller=new AbortController();
  // The document owns the asset URLs. An inline worker has no route base,
  // and file previews can have an opaque origin. Only send encoded bytes.
  async function supply(index:number){
    try {
      const res=await fetch(mounts[index].piece.rotor!,{signal:controller.signal});
      if(!res.ok)return;
      const blob=await res.blob();
      if(!closed)worker?.postMessage({type:"sheet",index,blob});
    } catch { /* use the eight-phase starter until unmount */ }
  }
  const ready=new Promise<void>((resolve,reject)=>{
    const fallback=()=>{
      clearTimeout(watchdog);
      if(closed)return;
      worker?.terminate();worker=undefined;
      if(transferred){reject(Error("Failed to prepare rotor surfaces"));return}
      if(local.length)return;
      local=mounts.map(({canvas,piece},i)=>createRotor(canvas,piece,i));
      Promise.all(local.map(m=>m.ready)).then(()=>resolve(),reject);
    };
    if(!mounts.length){resolve();return}
    // Five simultaneous offscreen surfaces cost more to composite on the
    // dual-card view than five small local copies driven by the same RAF.
    if(manual || mounts.length>3 || typeof Worker==="undefined" || !HTMLCanvasElement.prototype.transferControlToOffscreen) {
      fallback();return;
    }
    try {
      const candidates=mounts.map(({piece})=>primeRotor(piece));
      worker=new BladeWorker();
      watchdog=window.setTimeout(fallback,950);
      worker.onerror=fallback;
      worker.onmessage=async({data})=>{
        if(closed)return;
        if(data==="ready"){
          clearTimeout(watchdog);active=true;resolve();return;
        }
        if(data!=="available"){fallback();return}
        try {
          const sheets=await Promise.all(candidates);
          if(!worker||closed)return;
          if(sheets.some(img=>!(img instanceof ImageBitmap))){fallback();return}
          const hubs=mounts.map(({canvas,piece},i)=>{
            starters.delete(piece);
            const surface=canvas.transferControlToOffscreen();
            transferred=true;
            return {canvas:surface,pilot:sheets[i] as ImageBitmap,
                    period:piece.name.startsWith("3080")?.42:.4,delay:piece.path[2]*.0057};
          });
          worker.postMessage({type:"init",hubs},hubs.flatMap(h=>[h.canvas,h.pilot]));
        } catch{fallback()}
      };
    }catch{fallback()}
  });
  return {
    ready,
    get mainThread(){return !!local.length},
    preload:()=>Promise.all(local.map(m=>m.preload())),
    launch(start:number){
      if(active){
        worker?.postMessage({type:"start",time:performance.timeOrigin+start});
        mounts.forEach((_,i)=>timers.push(window.setTimeout(()=>void supply(i),24+i*34)));
        if(paused)worker?.postMessage({type:"pause",value:true});
      } else local.forEach(m=>m.launch());
    },
    update(seconds:number,recording=false){if(!paused)for(const m of local)m.update(seconds,recording)},
    pause(value:boolean){
      if(value!==paused){paused=value;worker?.postMessage({type:"pause",value})}
    },
    coast(time:number){worker?.postMessage({type:"coast",time})},
    release(){
      closed=true;clearTimeout(watchdog);timers.forEach(id=>clearTimeout(id));
      controller.abort();worker?.terminate();local.forEach(m=>m.release());
    }
  };
}
