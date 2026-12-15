// One pitch per period. Integrate a smoothstep acceleration over the first
// 200 ms, then coast exponentially when the component is released.
export function bladeTick(seconds:number, delay:number, period:number) {
  const t=Math.max(0,seconds-delay);
  const ramp=.20,q=Math.min(t/ramp,1);
  const travel=ramp*q*q*q*(1-.5*q)+Math.max(0,t-ramp);
  return travel*24/period;
}
export function bladePhase(seconds:number, delay:number, period:number, full:boolean) {
  const tick=bladeTick(seconds,delay,period);
  return full ? Math.round(tick)%24 : Math.round(tick/3)*3%24;
}

// The eight-cell starter holds every third phase, so stepping through it moves the blades only
// twenty times a second until the full sheet arrives, which reads as a stuttering fan. Cross-fade
// the two neighbouring cells instead ("copy" at 1-f, then "lighter" at f is an exact premultiplied
// blend), so the blades advance on every display frame.
type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export function drawStarter(ctx:Context2D, sheet:CanvasImageSource, tick:number, w:number, h:number) {
  const s=(tick/3)%8, a=Math.floor(s), f=s-a, b=(a+1)%8;
  ctx.globalCompositeOperation="copy";
  ctx.globalAlpha=f>.98 ? 1 : 1-f;
  const first=f>.98 ? b : a;
  ctx.drawImage(sheet,w*(first%4),h*Math.floor(first/4),w,h,0,0,w,h);
  if(f>=.02 && f<=.98) {
    ctx.globalCompositeOperation="lighter";
    ctx.globalAlpha=f;
    ctx.drawImage(sheet,w*(b%4),h*Math.floor(b/4),w,h,0,0,w,h);
  }
  ctx.globalCompositeOperation="copy";
  ctx.globalAlpha=1;
}
