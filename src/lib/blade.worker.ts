import { bladePhase, bladeTick, drawStarter } from "./bladeClock";

type Hub = {
  canvas: OffscreenCanvas; ctx: OffscreenCanvasRenderingContext2D;
  pilot: ImageBitmap; sheet?: ImageBitmap; period:number; delay:number; phase:number; blend:number;
};
const hubs:Hub[]=[];
let start=-1, release=-1, paused=false, frame=0;
const now=()=>performance.timeOrigin+performance.now();

function paint(h:Hub,seconds:number) {
  const {width:w,height:b}=h.canvas;
  if(!h.sheet){
    // Blend neighbouring starter cells every frame until the full sheet is decoded.
    const tick=bladeTick(seconds,h.delay,h.period);
    const key=Math.round(tick*8);
    if(key===h.blend)return;
    h.blend=key;
    drawStarter(h.ctx,h.pilot,tick,w,b);
    return;
  }
  const next=bladePhase(seconds,h.delay,h.period,true);
  if(next===h.phase)return;
  h.ctx.drawImage(h.sheet,(next%6)*w,Math.floor(next/6)*b,w,b,0,0,w,b);
  h.phase=next;
}
function animate(){
  if(paused||start<0)return;
  const t=(now()-start)/1000;
  const elapsed=release<0?t:release+(1-Math.exp(-3*Math.max(0,t-release)))/3;
  for(const h of hubs)paint(h,elapsed);
  frame=requestAnimationFrame(animate);
}
async function upgrade(h:Hub, data:Blob) {
  try {
    const image=await createImageBitmap(data);
    if(image.width!==6*h.canvas.width||image.height!==4*h.canvas.height){image.close();return}
    h.sheet=image;
    h.pilot.close();
  }catch{ /* the blended starter keeps turning */ }
}
self.onmessage=({data}:MessageEvent)=>{
  switch(data.type) {
    case "init":
      for(const handle of data.hubs){
        const ctx=handle.canvas.getContext("2d",{alpha:true});
        if(!ctx)throw Error("Offscreen 2D context unavailable");
        ctx.globalCompositeOperation="copy";
        const hub={...handle,ctx,phase:-1,blend:-1};
        hubs.push(hub);
        paint(hub,0);
      }
      self.postMessage("ready");
      break;
    case "start":
      start=data.time;

      animate();
      break;
    case "sheet":void upgrade(hubs[data.index],data.blob);break;
    case "coast":release=data.time;break;
    case "pause":
      paused=data.value;
      cancelAnimationFrame(frame);
      if(!paused)animate();
      break;
  }
};
self.postMessage(typeof requestAnimationFrame==="function" && typeof createImageBitmap==="function" &&
  typeof OffscreenCanvas!=="undefined" && !!new OffscreenCanvas(1,1).getContext("2d")?"available":"fallback");
