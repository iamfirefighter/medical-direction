// 못 보낸 것을 휴대폰에 두고 다시 보낸다. 같은 방 것은 누른 순서대로, 한 방이 막혀도 다른 방은 보낸다.
// 사진(lane:'photo')은 따로 보낸다. 큰 사진이 느려도 확인과 투여가 기다리지 않는다.
// 한 건에 한 칸씩 저장한다. 같은 휴대폰에서 창이 두 개여도 서로의 것을 덮어쓰지 않는다.
const KEY = 'air-out:';
const shut = e => e.status === 401 || e.status === 403;
export function outbox({ storage, send, alive = async () => true, now = Date.now, onChange = () => {} }) {
  const jobs = [], lanes = new Map(); let count = 0;
  const attempt = f => { try { return f(); } catch { return undefined; } };          // 저장이 막혔거나 가득 차면 메모리로만 이어 간다
  attempt(() => { for (let i = 0; i < storage.length; i++) { const k = storage.key(i); if (!k?.startsWith(KEY)) continue; const j = attempt(() => JSON.parse(storage.getItem(k))); if (j?.id && j.room && j.type && j.pressedAt >= 0) jobs.push(j); } });
  jobs.sort((a, b) => a.pressedAt - b.pressedAt || (a.n ?? 0) - (b.n ?? 0));
  const drop = f => { for (let i = jobs.length - 1; i >= 0; i--) if (f(jobs[i])) { const [j] = jobs.splice(i, 1); attempt(() => storage.removeItem(KEY + j.id)); } };
  const laneOf = j => j.lane ?? 'main';
  async function run(lane) {
    const stuck = new Set();
    for (let j; (j = jobs.find(x => laneOf(x) === lane && !stuck.has(x.room)));) {
      const late = Math.max(0, Math.round((now() - j.pressedAt) / 1000));
      const fail = () => { stuck.add(j.room); onChange({ failed: j.room, lane }); };
      try {
        const result = await send({ ...j, body: typeof j.body === 'object' ? { ...j.body, late } : j.body });
        drop(x => x.id === j.id); onChange({ sent: j, result });
      } catch (e) {
        if (!shut(e)) { fail(); continue; }
        // 거절됐다고 모두 끝난 방은 아니다. 방을 확인해서 살아 있으면 이것만 빼고, 확인할 수 없으면 그대로 둔다.
        let live; try { live = await alive(j.room); } catch { fail(); continue; }
        if (live) { drop(x => x.id === j.id); onChange({ refused: j }); } else { drop(x => x.room === j.room); onChange({ closed: j.room }); }
      }
    }
  }
  function go(lane) {
    const l = lanes.get(lane) ?? {}; lanes.set(lane, l);
    if (l.busy) { l.again = true; return l.busy; }
    return l.busy = (async () => { do { l.again = false; await run(lane); } while (l.again); })().finally(() => { l.busy = null; });
  }
  const flush = () => Promise.all([go('main'), go('photo')]);
  return {
    add(job) {
      if (!jobs.some(j => j.id === job.id)) { const j = { pressedAt: now(), n: ++count, ...job }; jobs.push(j); attempt(() => storage.setItem(KEY + j.id, JSON.stringify(j))); onChange({ added: j }); }
      return go(laneOf(job));
    },
    flush, list: room => jobs.filter(j => !room || j.room === room), clear: room => drop(j => j.room === room),
  };
}
