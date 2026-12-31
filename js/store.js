// 방 읽기·쓰기(Firebase Realtime Database의 REST 모양). 무엇을 허용하는지는 infra/firebase/rules.json이 정한다.
const WAIT_MS = 15000, PHOTO_MS = 120000, SOON_MS = 3000, LATER_MS = 15000, QUIET_MS = 30 * 60e3, TS = { '.sv': 'timestamp' };
const shut = e => e.status === 401 || e.status === 403;
// 끊김 알리기: 한두 번 실패로 화면이 밀리지 않게, ms 동안 이어질 때만 참이다.
export function lasting(ms) { let since = null; return (bad, now) => { if (!bad) { since = null; return false; } since ??= now; return now - since >= ms; }; }
function cutoff(ms) {                                       // 오래된 아이폰에는 AbortSignal.timeout이 없다
  if (AbortSignal.timeout) return AbortSignal.timeout(ms);
  const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal;
}

// 기내에서는 신호가 있는 듯해도 답이 안 올 때가 많다. 붙들고만 있으면 잠깐 이어진 때를 놓치므로, 답이 올 때까지 3초마다 하나씩 더 보낸다.
// 같은 번호로 쓰는 것이라 겹쳐 닿아도 한 번만 남는다. 먼저 온 답을 쓰고 나머지는 그만둔다. 사진은 커서 겹쳐 보내지 않는다.
export function chase(once, { again = SOON_MS, max = WAIT_MS } = {}) {
  return new Promise((ok, no) => {
    const live = new Set(); let done = false, timer = null, stop = null;
    const end = (f, v) => { if (done) return; done = true; clearInterval(timer); clearTimeout(stop); for (const c of live) c.abort(); f(v); };
    const go = () => {
      const c = new AbortController(); live.add(c);
      once(c.signal).then(v => { live.delete(c); end(ok, v); }, e => { live.delete(c); if (e.status || !live.size) end(no, e); });
    };
    timer = setInterval(go, again); stop = setTimeout(() => end(no, new Error('답이 없음')), max); go();
  });
}
// 저장소에 묻는 길 하나. signal을 주면(사진) 겹쳐 보내지 않는다.
function asker(db, get, pace) {
  const one = async (url, opt) => { const r = await get(url, typeof opt.body === 'function' ? { ...opt, body: opt.body() } : opt); if (!r.ok) throw Object.assign(new Error(`저장소 ${r.status}`), { status: r.status }); return r.json(); };
  return (path, opt = {}, more = '') => { const url = `${db}/${path}.json${more}`; return opt.signal ? one(url, opt) : chase(signal => one(url, { ...opt, signal }), pace); };
}

export function room(db, id, get = (...a) => fetch(...a), pace) {
  const ask = asker(db, get, pace);
  // 쓸 때마다 비밀 조각(key)을 증표로 함께 보낸다. 증표 칸은 아무도 읽지 못한다.
  const pub = id.slice(0, 36), key = id.slice(36), here = `rooms/${pub}`, shots = `photos/${pub}`;
  // 겹쳐 보낼 때마다 그새 지난 시간을 late에 더한다. 그래야 누른 시각이 밀리지 않는다.
  const patch = (all, opt) => {
    const t0 = Date.now(), aged = v => (typeof v?.late === 'number' ? { ...v, late: v.late + Math.round((Date.now() - t0) / 1000) } : v);
    return ask('', { method: 'PATCH', body: () => JSON.stringify({ ...Object.fromEntries(Object.entries(all).map(([k, v]) => [k, aged(v)])), [`proof/${pub}/${key || '-'}`]: TS }), ...opt });
  };
  const write = async (path, v, opt) => { const got = (await patch({ [path]: v }, opt))?.[path]; return typeof v === 'string' ? v : typeof (got?.ts) === 'number' ? got : ask(path); };
  // 한 번만 쓰는 칸. 답을 못 받아 다시 보낸 것이면 이미 있는 것을 돌려준다.
  const once = async (path, v, opt) => { try { return await write(path, v, opt); } catch (e) { if (!shut(e)) throw e; const old = await ask(path); if (old === null) throw e; return old; } };
  return {
    id,
    async open(unit) { try { await patch({ [here]: { made: TS, unit }, [`keys/${pub}`]: key }); } catch (e) { if (!shut(e) || !await ask(here)) throw e; } },
    putPatient: (key, p) => once(`${here}/patient/${key}`, { ...p, ts: TS }),
    putItem: (key, item) => once(`${here}/log/${key}`, { ...item, ts: TS }),
    // 투여함과 허락 취소는 같은 칸을 두고 겨룬다. 먼저 쓴 쪽만 남는다.
    async finish(orderId, final) { const got = await once(`${here}/final/${orderId}`, { ...final, ts: TS }); return { won: got.item === final.item, final: got }; },
    putPhoto: (key, data) => once(`${shots}/${key}`, data, { signal: cutoff(PHOTO_MS) }),
    async photo(key) { const v = await ask(`${shots}/${key}`, { signal: cutoff(PHOTO_MS) }); if (!v) throw new Error('사진 없음'); return v; },
    seen: role => write(`${here}/seen/${role}`, { ts: TS }),
    read: () => ask(here),                                  // 끝난 방이면 null
    // 글, 사진, 비밀 조각을 한꺼번에 지운다. 이미 지워진 방이면 그대로 끝난 것이다.
    async end() {
      try { await patch({ [here]: null, [shots]: null, [`keys/${pub}`]: null }); } catch (e) { if (!shut(e) || await ask(here) !== null) throw e; }
      try { await ask(`proof/${pub}`, { method: 'DELETE' }); } catch { /* 환자 내용이 없는 빈 증표라 남아도 된다 */ }
    },
    // 잠깐씩 물어본다. onChange(방 또는 끝났으면 null), onDown(닫힌 방이면 true, 끊김이거나 3초 넘게 답이 없으면 false), onUp(답이 올 때마다).
    watch({ onChange, onDown, onUp = () => {} }, { page = document, clock = { set: (f, ms) => setTimeout(f, ms), clear: t => clearTimeout(t), now: () => Date.now() }, awake = () => false } = {}) {
      const off = () => page.hidden && !awake();      // 소리를 켠 의사 화면은 다른 창을 보는 동안에도 묻는다
      let last, timer = null, busy = null, done = false, moved = clock.now();
      const later = ms => { clock.clear(timer); timer = done || off() ? null : clock.set(look, ms); };
      const look = () => busy ??= once_().finally(() => { busy = null; });
      async function once_() {
        if (done || off()) return;
        clock.clear(timer); timer = null;
        const slow = setInterval(() => { if (!done) { last = undefined; onDown(false); } }, SOON_MS);
        try {
          const state = await ask(here), text = JSON.stringify(state);
          if (done) return;
          onUp(); if (!state) stop();
          if (text !== last) { last = text; moved = clock.now(); onChange(state); }
        } catch (e) {
          if (done) return;
          last = undefined; if (shut(e)) stop();
          onDown(shut(e));
        } finally { clearInterval(slow); }
        later(clock.now() - moved > QUIET_MS ? LATER_MS : SOON_MS);
      }
      const back = () => { if (off()) later(0); else look(); };
      function stop() { done = true; clock.clear(timer); timer = null; page.removeEventListener('visibilitychange', back); }
      page.addEventListener('visibilitychange', back);
      look();
      // now(): 방금 쓴 것이 보이게 한 번 더 묻는다. 묻는 중이었으면 끝난 뒤 다시 묻는다.
      return Object.assign(stop, { now: async () => { if (busy) await busy; return look(); } });
    },
  };
}

// 의사 목록은 하나다. 구급대는 자기 방을 올리기만 하고, 읽는 것은 의사 번호를 아는 기기만 된다. 번호는 저장소 규칙에만 적혀 있다.
export function inbox(db, get = (...a) => fetch(...a)) {
  const ask = asker(db, get);
  return {
    post: id => ask(`inbox/${id.slice(0, 36)}`, { method: 'PUT', body: JSON.stringify({ k: id.slice(36), ts: TS }) }),      // 답을 못 받아 다시 보내도 한 건이다
    async list(code) { const v = await ask('inbox', {}, `?orderBy=${encodeURIComponent('"$key"')}&endAt=${encodeURIComponent(`"z${code}"`)}`); return Object.entries(v ?? {}).map(([pub, x]) => ({ id: pub + x.k, at: x.ts })); },
    drop: id => ask(`inbox/${id.slice(0, 36)}`, { method: 'DELETE' }),
  };
}
