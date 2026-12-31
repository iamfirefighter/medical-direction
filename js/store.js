// 방 읽기·쓰기(Firebase Realtime Database의 REST 모양). 무엇을 허용하는지는 infra/firebase/rules.json이 정한다.
const WAIT_MS = 15000, PHOTO_MS = 120000, SOON_MS = 3000, LATER_MS = 15000, QUIET_MS = 30 * 60e3, TS = { '.sv': 'timestamp' };
const shut = e => e.status === 401 || e.status === 403;
function cutoff(ms) {                                       // 오래된 아이폰에는 AbortSignal.timeout이 없다
  if (AbortSignal.timeout) return AbortSignal.timeout(ms);
  const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal;
}

export function room(db, id, get = (...a) => fetch(...a)) {
  const ask = async (path, opt) => {
    const r = await get(`${db}/${path}.json`, { signal: cutoff(WAIT_MS), ...opt });
    if (!r.ok) throw Object.assign(new Error(`저장소 ${r.status}`), { status: r.status });
    return r.json();
  };
  // 쓸 때마다 비밀 조각(key)을 증표로 함께 보낸다. 증표 칸은 아무도 읽지 못한다.
  const pub = id.slice(0, 36), key = id.slice(36), here = `rooms/${pub}`, shots = `photos/${pub}`;
  const patch = (all, opt) => ask('', { method: 'PATCH', body: JSON.stringify({ ...all, [`proof/${pub}/${key || '-'}`]: TS }), ...opt });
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
    // 잠깐씩 물어본다. onChange(방 또는 끝났으면 null), onDown(닫힌 방이면 true, 끊김이면 false).
    watch({ onChange, onDown }, { page = document, clock = { set: (f, ms) => setTimeout(f, ms), clear: t => clearTimeout(t), now: () => Date.now() }, awake = () => false } = {}) {
      const off = () => page.hidden && !awake();      // 소리를 켠 의사 화면은 다른 창을 보는 동안에도 묻는다
      let last, timer = null, busy = null, done = false, moved = clock.now();
      const later = ms => { clock.clear(timer); timer = done || off() ? null : clock.set(look, ms); };
      const look = () => busy ??= once_().finally(() => { busy = null; });
      async function once_() {
        if (done || off()) return;
        clock.clear(timer); timer = null;
        try {
          const state = await ask(here), text = JSON.stringify(state);
          if (done) return;
          if (!state) stop();
          if (text !== last) { last = text; moved = clock.now(); onChange(state); }
        } catch (e) {
          if (done) return;
          last = undefined; if (shut(e)) stop();
          onDown(shut(e));
        }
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
  const ask = async (path, opt, more = '') => { const r = await get(`${db}/${path}.json${more}`, { signal: cutoff(WAIT_MS), ...opt }); if (!r.ok) throw Object.assign(new Error(`저장소 ${r.status}`), { status: r.status }); return r.json(); };
  return {
    post: id => ask(`inbox/${id.slice(0, 36)}`, { method: 'PUT', body: JSON.stringify({ k: id.slice(36), ts: TS }) }),      // 답을 못 받아 다시 보내도 한 건이다
    async list(code) { const v = await ask('inbox', {}, `?orderBy=${encodeURIComponent('"$key"')}&endAt=${encodeURIComponent(`"z${code}"`)}`); return Object.entries(v ?? {}).map(([pub, x]) => ({ id: pub + x.k, at: x.ts })); },
    drop: id => ask(`inbox/${id.slice(0, 36)}`, { method: 'DELETE' }),
  };
}
