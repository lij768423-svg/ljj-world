// One pitch per period. Integrate a smoothstep acceleration over the first
// 200 ms, then coast exponentially when the component is released.
export function bladePhase(seconds:number, delay:number, period:number, full:boolean) {
  const t=Math.max(0,seconds-delay);
  const ramp=.20,q=Math.min(t/ramp,1);
  const travel=ramp*q*q*q*(1-.5*q)+Math.max(0,t-ramp);
  const tick=travel*24/period;
  return full ? Math.round(tick)%24 : Math.round(tick/3)*3%24;
}
