// 의사 목록: 여러 구급대를 한 화면에 모은다. 구급대 화면에는 나오지 않는다.
// 링크를 눌러 연 방과, 의사 번호를 넣은 기기면 구급대가 올린 방(pull)을 이 휴대폰이 기억했다가 하나씩 물어본다.
import { el, button, show, settle } from './dom.js';
import { patients, latestPatient, timeline, waiting, withPending, unseenByDoctor, asked, delay, when, silent } from './thread.js';
import { plain } from './sentence.js';
import { clock, entryText } from './record.js';
import { lasting } from './store.js';
const LOOK_MS = 4000, shut = e => e.status === 401 || e.status === 403;
const items = s => Object.values(s?.log ?? {});

// 답을 기다리나(wait), 답했으나 대원이 아직 확인 전인가(sent), 확인했나(ok). 서버가 받은 때로 견준다. 늦게 올라온 것은 의사가 못 보고 답한 것이다.
export function turn(state) {
  const last = Math.max(0, ...items(state).filter(i => i.by === 'doctor').map(i => i.ts));
  const asks = [...patients(state), ...items(state).filter(i => i.by === 'crew' && !(i.kind === 'say' && i.re) && ['request', 'say', 'photo'].includes(i.kind))].filter(i => i.ts > last).map(when);
  if (asks.length) return { kind: 'wait', since: Math.min(...asks) };
  // 의사 물음에 [예] [아니요] [모름]으로 답한 것은 새 물음이 아니다. 소리는 안 본 새 소식이라 그대로 난다.
  if (items(state).some(i => i.by === 'crew' && i.kind === 'say' && i.re && i.ts > last)) return { kind: 'said', since: last };
  if (items(state).some(i => i.by === 'doctor' && i.pending)) return { kind: 'going', since: last };
  const left = waiting(state).map(w => w.ts); return left.length ? { kind: 'sent', since: last, from: Math.min(...left) } : { kind: 'ok', since: last };
}
// 기다리는 곳이 위(오래 기다린 순), 그다음은 최근에 답한 순, 아직 못 읽은 것은 맨 아래.
export function board(rooms) {
  const all = rooms.map(r => ({ ...r, turn: r.state ? turn(r.state) : null })), rank = x => (!x.turn ? 3 : x.turn.kind === 'wait' ? 0 : x.turn.kind === 'said' ? 1 : 2);
  return all.sort((a, b) => rank(a) - rank(b) || (rank(a) === 0 ? a.turn.since - b.turn.since : a.turn ? b.turn.since - a.turn.since : 0) || (a.id < b.id ? -1 : 1));
}
// 의사가 아직 열어 보지 않은 새 소식이 있는 곳의 수. 소리로 알린다.
export const unheard = rooms => rooms.filter(r => r.state && unseenByDoctor(r.state)).length;
// 대원이 마지막으로 보낸 것 한 줄.
export function line(state) {
  const e = timeline(state).filter(x => x.type === 'patient' ? x.id !== patients(state)[0].id : x.type === 'item' && x.by === 'crew' && x.kind !== 'ack').at(-1);
  if (!e) return ''; const late = delay(e) && ` (${delay(e)})`; if (e.kind === 'photo') return `사진을 보냄${late}`;
  return entryText(state, e).filter(Boolean).join(': ') + late;
}
// 답이 없는 곳이 있으면 3초마다 끊김으로 알리고, 그동안 읽은 곳은 먼저 보여 준다.
// 여러 방을 번갈아 물어본다. 화면이 꺼지면 쉰다. rooms()는 부를 때마다 지금 목록을 준다(다른 창에서 연 링크도 들어온다).
export function watchAll({ rooms, read, onChange, onGone, pull = async () => {}, awake = () => false }, { page = document, clock: c = { set: (f, ms) => setTimeout(f, ms), clear: t => clearTimeout(t) } } = {}) {
  const states = new Map(); let timer = null, slow = null, busy = false, done = false;
  async function look() {
    if (busy || done || page.hidden && !awake()) return; busy = true; c.clear(timer);
    let down = false, lost = false; const tell = bad => onChange(rooms().map(r => ({ ...r, state: states.get(r.id) ?? null })), bad, lost);
    slow = setInterval(() => { if (!done) tell(true); }, 3000);
    try { await pull(); } catch (e) { if (shut(e)) lost = true; else down = true; }
    await Promise.all(rooms().map(async ({ id }) => {
      try { const s = await read(id); if (done) return; if (s) states.set(id, s); else { states.delete(id); onGone(id); } }
      catch (e) { if (done) return; if (shut(e)) { states.delete(id); onGone(id); } else down = true; }
    }));
    clearInterval(slow); busy = false; if (done) return;
    tell(down);
    if (!page.hidden || awake()) timer = c.set(look, LOOK_MS);
  }
  const back = () => { if (!page.hidden || awake()) look(); };
  page.addEventListener('visibilitychange', back); look();
  return () => { done = true; clearInterval(slow); c.clear(timer); page.removeEventListener('visibilitychange', back); };
}

const STATE = { wait: '답 기다림', said: '대원이 답함', going: '답 보내는 중 · 아직 안 감', sent: '답 보냄 · 대원 확인 전', ok: '대원이 확인함' };
// me: 의사 번호를 넣은 기기인가 · pull: 새 요청 받아 오기 · bell: 소리
export function desk(root, { rooms, read, pull, pending, tag, me, bell, onOpen, onGone, onRegister, onForget, onHome }) {
  const list = el('div', { cls: 'stack' }), off = el('div', { cls: 'off', role: 'alert', hidden: true }), head = el('p', { cls: 'state', role: 'status' }), title = document.title;
  const wake = el('p', { cls: 'note', hidden: true }, '기기가 잠들면 소리로 알릴 수 없습니다. 설정에서 자동 꺼짐 시간을 늘려 주세요.');
  const renew = el('div', { cls: 'stack', hidden: true }, button('의사 번호 다시 넣기', onRegister, 'go'));
  const sound = el('div', { cls: 'stack' }), ring = bell.ringing(0);
  const cut = lasting(10000); let drawn = '', known = null, over = false, lock = null, loud = null;
  const about = me ? el('div', { cls: 'link' }, button('처음 화면으로', onHome), button('이 기기에서 그만 받기', onForget))
    : el('div', { cls: 'link' }, el('p', {}, '의사 번호를 한 번 넣으면 구급대의 요청이 여기에 저절로 뜹니다. 의료지도의사 자리에서만 넣으세요.'), button('의사 번호 넣기', onRegister, 'go'), button('처음 화면으로', onHome));
  show(root, el('div', { cls: 'page desk' }, el('div', { cls: 'top' }, el('div', {}, el('h1', {}, '의료지도 목록'), head), tag()), off, renew, sound, wake, list, el('p', { cls: 'dim' }, '구급대가 종료하면 목록에서 없어집니다.'), about));
  function drawSound() {
    if (loud === bell.ready()) return; loud = bell.ready();
    show(sound, loud ? el('p', { cls: 'dim' }, '소리 켜짐 · 이 화면을 켜 두세요. 기기 소리 크기도 확인하세요.') : [button('소리 켜기', async () => { if (await bell.start()) bell.ding(); else show(sound, el('p', { cls: 'note', role: 'alert' }, '이 기기에서는 소리를 낼 수 없습니다. 문자 소리로 확인하세요.')); drawSound(); }, 'go'), el('p', { cls: 'dim' }, '눌러야 새 요청을 소리로 알립니다. 의사가 열어 볼 때까지 되풀이합니다.')]);
  }
  function draw(all, down, lost) {
    renew.hidden = !lost; off.hidden = !cut(down, Date.now()) && !lost; off.textContent = lost ? '의사 번호가 바뀌어 새 요청을 받을 수 없습니다. [의사 번호 다시 넣기]를 눌러 주세요.' : '인터넷이 끊겼습니다. 다시 잇는 중입니다.';
    drawSound(); if (ring(unheard(all), Date.now())) bell.ding();
    const cards = board(all.map(r => ({ ...r, state: r.state && withPending(r.state, pending(r.id)) }))), wait = cards.filter(x => x.turn?.kind === 'wait'), now = Date.now();
    head.textContent = !cards.length ? '받은 요청이 없습니다' : wait.length ? `${cards.length}곳 가운데 ${wait.length}곳이 답을 기다립니다` : `${cards.length}곳 · 모두 답했습니다`;
    document.title = wait.length ? `(${wait.length}) 답 기다림` : title;
    // 새로 기다리는 곳이 생기면 떨어 알린다. 처음 열 때는 울리지 않는다.
    const keys = wait.map(x => `${x.id}${x.turn.since}`); if (known && keys.some(k => !known.has(k))) navigator.vibrate?.([300, 150, 300]); if (known || cards.some(x => x.state)) known = new Set(keys);
    const view = cards.map(({ id, unit, at, state, turn: t }) => {
      const mins = t?.kind === 'wait' ? Math.floor((now - t.since) / 60000) : 0, p = state && latestPatient(state);
      return { id, kind: t?.kind ?? '', unit: state?.unit ?? unit ?? '구급대', time: `요청 ${clock(state ? asked(state).at : at)}`, late: delay(p), state: t ? STATE[t.kind] + (mins > 0 ? ` ${mins}분째` : t.from ? silent(t.from, now) : '') : '여는 중', pt: p ? plain(p) : '', last: state ? line(state) : '' };
    });
    const text = JSON.stringify(view); if (text === drawn) return;
    // 순서가 바뀌는 순간에 누르면 다른 구급대가 열릴 수 있어 잠깐 누름을 받지 않는다.
    if (drawn && JSON.parse(drawn).map(x => x.id).join() !== view.map(x => x.id).join()) settle(700);
    drawn = text;
    show(list, view.map(v => button([el('span', { cls: 'who' }, el('b', {}, v.unit), el('small', {}, v.time)), v.late && el('span', { cls: 'delay' }, `${v.late} · 지금 상태와 다를 수 있음`), el('span', { cls: `turn ${v.kind}` }, v.state), v.pt && el('span', { cls: 'pt' }, v.pt), v.last && el('span', { cls: 'last' }, v.last)], () => onOpen(v.id), `row card ${v.kind}`)));
  }
  draw(rooms().map(r => ({ ...r, state: null })), false);
  const keepAwake = async () => { drawSound(); if (document.hidden || over) return; try { lock = await navigator.wakeLock.request('screen'); wake.hidden = true; if (over) lock.release(); } catch { wake.hidden = false; } };
  document.addEventListener('visibilitychange', keepAwake); keepAwake();
  const stop = watchAll({ rooms, read, pull, awake: bell.ready, onChange: draw, onGone });
  return () => { over = true; stop(); lock?.release?.(); document.removeEventListener('visibilitychange', keepAwake); document.title = title; };
}
