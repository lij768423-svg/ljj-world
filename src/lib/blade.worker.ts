import { bladePhase } from "./bladeClock";

type Hub = {
  canvas: OffscreenCanvas; ctx: OffscreenCanvasRenderingContext2D;
  pilot: ImageBitmap; sheet?: ImageBitmap; period:number; delay:number; phase:number;
};
const hubs:Hub[]=[];
let start=-1, release=-1, paused=false, frame=0;
const now=()=>performance.timeOrigin+performance.now();

function paint(h:Hub,seconds:number) {
  const next=bladePhase(seconds,h.delay,h.period,!!h.sheet);
  if(next===h.phase)return;
  const tile=h.sheet?next:next/3;
  const cols=h.sheet?6:4;
  const {width:w,height:b}=h.canvas;
  h.ctx.drawImage(h.sheet??h.pilot,(tile%cols)*w,Math.floor(tile/cols)*b,w,b,0,0,w,b);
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
  }catch{ /* the starter remains a seamless lower-rate loop */ }
}
self.onmessage=({data}:MessageEvent)=>{
  switch(data.type) {
    case "init":
      for(const handle of data.hubs){
        const ctx=handle.canvas.getContext("2d",{alpha:true});
        if(!ctx)throw Error("Offscreen 2D context unavailable");
        ctx.globalCompositeOperation="copy";
        const hub={...handle,ctx,phase:-1};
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
