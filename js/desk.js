// 의사 목록: 이 휴대폰으로 링크를 받은 여러 구급대를 한 화면에 모은다. 구급대 화면에는 나오지 않는다.
// 서버에는 전체 목록이 없다. 링크를 눌러 연 방만 이 휴대폰이 기억했다가 하나씩 물어본다.
import { el, button, show, settle } from './dom.js';
import { patients, latestPatient, timeline, waiting, withPending } from './thread.js';
import { plain } from './sentence.js';
import { clock, entryText } from './record.js';
const LOOK_MS = 4000, shut = e => e.status === 401 || e.status === 403;
const items = s => Object.values(s?.log ?? {});

// 답을 기다리나(wait), 답했으나 대원이 아직 확인 전인가(sent), 확인했나(ok). 서버가 받은 때로 견준다. 늦게 올라온 것은 의사가 못 보고 답한 것이다.
export function turn(state) {
  const last = Math.max(0, ...items(state).filter(i => i.by === 'doctor').map(i => i.ts));
  const asks = [...patients(state), ...items(state).filter(i => i.by === 'crew' && ['request', 'say', 'photo'].includes(i.kind))].map(i => i.ts).filter(t => t > last);
  if (asks.length) return { kind: 'wait', since: Math.min(...asks) };
  return { kind: waiting(state).length ? 'sent' : 'ok', since: last };
}
// 기다리는 곳이 위(오래 기다린 순), 그다음은 최근에 답한 순, 아직 못 읽은 것은 맨 아래.
export function board(rooms) {
  const all = rooms.map(r => ({ ...r, turn: r.state ? turn(r.state) : null })), rank = x => (!x.turn ? 2 : x.turn.kind === 'wait' ? 0 : 1);
  return all.sort((a, b) => rank(a) - rank(b) || (rank(a) === 0 ? a.turn.since - b.turn.since : rank(a) === 1 ? b.turn.since - a.turn.since : 0) || (a.id < b.id ? -1 : 1));
}
// 대원이 마지막으로 보낸 것 한 줄.
export function line(state) {
  const e = timeline(state).filter(x => x.type === 'patient' ? x.id !== patients(state)[0].id : x.type === 'item' && x.by === 'crew' && x.kind !== 'ack').at(-1);
  if (!e) return ''; if (e.kind === 'photo') return '사진을 보냄';
  return entryText(state, e).filter(Boolean).join(': ');
}
// 여러 방을 번갈아 물어본다. 화면이 꺼지면 쉰다. rooms()는 부를 때마다 지금 목록을 준다(다른 창에서 연 링크도 들어온다).
export function watchAll({ rooms, read, onChange, onGone }, { page = document, clock: c = { set: (f, ms) => setTimeout(f, ms), clear: t => clearTimeout(t) } } = {}) {
  const states = new Map(); let timer = null, busy = false, done = false;
  async function look() {
    if (busy || done || page.hidden) return; busy = true; c.clear(timer);
    let down = false;
    await Promise.all(rooms().map(async ({ id }) => {
      try { const s = await read(id); if (done) return; if (s) states.set(id, s); else { states.delete(id); onGone(id); } }
      catch (e) { if (done) return; if (shut(e)) { states.delete(id); onGone(id); } else down = true; }
    }));
    busy = false; if (done) return;
    onChange(rooms().map(r => ({ ...r, state: states.get(r.id) ?? null })), down);
    if (!page.hidden) timer = c.set(look, LOOK_MS);
  }
  const back = () => { if (!page.hidden) look(); };
  page.addEventListener('visibilitychange', back); look();
  return () => { done = true; c.clear(timer); page.removeEventListener('visibilitychange', back); };
}

const STATE = { wait: '답 기다림', sent: '답 보냄 · 대원 확인 전', ok: '대원이 확인함' };
export function desk(root, { rooms, read, pending, tag, onOpen, onGone }) {
  const list = el('div', { cls: 'stack' }), off = el('div', { cls: 'off', role: 'alert', hidden: true }, '인터넷이 끊겼습니다. 다시 잇는 중입니다.'), head = el('p', { cls: 'state', role: 'status' }), title = document.title;
  let drawn = '', known = null;
  show(root, el('div', { cls: 'page desk' }, el('div', { cls: 'top' }, el('div', {}, el('h1', {}, '의료지도 목록'), head), tag()), off, list, el('p', { cls: 'dim' }, '문자로 받은 링크를 누르면 여기에 모입니다. 구급대가 종료하면 목록에서 없어집니다.')));
  function draw(all, down) {
    off.hidden = !down;
    const cards = board(all.map(r => ({ ...r, state: r.state && withPending(r.state, pending(r.id)) }))), wait = cards.filter(x => x.turn?.kind === 'wait'), now = Date.now();
    head.textContent = !cards.length ? '받은 요청이 없습니다' : wait.length ? `${cards.length}곳 가운데 ${wait.length}곳이 답을 기다립니다` : `${cards.length}곳 · 모두 답했습니다`;
    document.title = wait.length ? `(${wait.length}) 답 기다림` : title;
    // 새로 기다리는 곳이 생기면 떨어 알린다. 처음 열 때는 울리지 않는다.
    const keys = wait.map(x => `${x.id}${x.turn.since}`); if (known && keys.some(k => !known.has(k))) navigator.vibrate?.([300, 150, 300]); if (known || cards.some(x => x.state)) known = new Set(keys);
    const view = cards.map(({ id, unit, at, state, turn: t }) => {
      const mins = t?.kind === 'wait' ? Math.floor((now - t.since) / 60000) : 0, p = state && latestPatient(state);
      return { id, kind: t?.kind ?? '', unit: state?.unit ?? unit ?? '구급대', time: `요청 ${clock(state?.made ?? at)}`, state: t ? STATE[t.kind] + (mins > 0 ? ` ${mins}분째` : '') : '여는 중', pt: p ? plain(p) : '', last: state ? line(state) : '' };
    });
    const text = JSON.stringify(view); if (text === drawn) return;
    // 순서가 바뀌는 순간에 누르면 다른 구급대가 열릴 수 있어 잠깐 누름을 받지 않는다.
    if (drawn && JSON.parse(drawn).map(x => x.id).join() !== view.map(x => x.id).join()) settle(700);
    drawn = text;
    show(list, view.map(v => button([el('span', { cls: 'who' }, el('b', {}, v.unit), el('small', {}, v.time)), el('span', { cls: `turn ${v.kind}` }, v.state), v.pt && el('span', { cls: 'pt' }, v.pt), v.last && el('span', { cls: 'last' }, v.last)], () => onOpen(v.id), `row card ${v.kind}`)));
  }
  draw(rooms().map(r => ({ ...r, state: null })), false);
  const stop = watchAll({ rooms, read, onChange: draw, onGone });
  return () => { stop(); document.title = title; };
}
