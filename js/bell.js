// 띵동 소리. 휴대폰과 브라우저는 화면을 한 번 눌러야 소리를 내게 해 주므로 [소리 켜기]에서 start를 부른다. 소리 파일은 쓰지 않는다.
let ctx = null;
export const ready = () => ctx?.state === 'running';
export async function start() {
  const A = window.AudioContext ?? window.webkitAudioContext; if (!A) return false;
  ctx ??= new A(); try { await ctx.resume(); } catch { /* 막힌 휴대폰 */ }
  return ready();
}
export function ding() {
  if (!ready()) return;
  for (const [hz, at] of [[880, 0], [660, .28]]) {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at;
    o.type = 'triangle'; o.frequency.value = hz; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.7, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + .7);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + .75);
  }
}
// 지금 울릴지 정한다. 못 본 곳이 늘면 바로, 그대로면 gap마다 되풀이한다.
export function ringing(gap) {
  let last = 0, at = -Infinity;
  return (n, now) => { const ring = n > last || n > 0 && now - at >= gap; last = n; if (ring) at = now; return ring; };
}
