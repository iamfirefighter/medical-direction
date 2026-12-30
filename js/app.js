// 시작과 화면 바꾸기. 소속·공용폰 번호·내가 만든 방은 이 휴대폰에만 둔다.
import { el, button, show, settle, guardTaps } from './dom.js';
import { DB, TEST } from './config.js';
import { newId, roomId, isRoom, roomLink, viewLink, isView, parseRoom, cleanPhone, roleOf, cleanCode } from './link.js';
import { room, inbox } from './store.js';
import { outbox } from './outbox.js';
import { compose } from './compose.js';
import { talk } from './talk.js';
import { desk, watchAll, turn, unheard } from './desk.js';
import * as bell from './bell.js';
import { clock } from './record.js';
import { lostGiven } from './thread.js';

const root = document.getElementById('app'), DAY = 24 * 3600e3;
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const keep = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* 저장이 막힌 휴대폰 */ } };
// 창이 두 개여도 서로의 방을 지우지 않게, 고칠 때마다 저장된 것을 다시 읽는다. 저장이 막힌 휴대폰에서는 메모리에 둔다.
let kept = [];
const allRooms = () => { const a = load('air-rooms', null); return Array.isArray(a) ? a.filter(x => isRoom(x?.id)) : kept; };
const setRooms = f => { kept = f(allRooms()); keep('air-rooms', kept); };
export const myRooms = () => allRooms().map(r => r.id);
// 의사가 링크를 눌러 연 방. 구급대가 종료하거나 24시간이 지나면 뺀다. 내가 만든 방은 넣지 않는다.
let got = [];
const deskRooms = () => { const a = load('air-desk', null), mine = myRooms(); return (Array.isArray(a) ? a : got).filter(x => isRoom(x?.id) && !mine.includes(x.id)); };
const setDesk = f => { got = f(deskRooms()); keep('air-desk', got.length ? got : null); };
const ended = new Set();
const dropDesk = id => { const m = deskMe(); ended.add(id); forget(id); box.clear(id); setDesk(a => a.filter(x => x.id !== id)); if (m) inbox(DB).drop(id).catch(() => {}); };
// 의사 번호를 넣은 기기면 구급대가 올린 새 요청을 받아 목록에 넣는다.
const deskMe = () => cleanCode(load('air-desk-me', null)?.code);
async function pull() {
  const m = deskMe(); if (!m) return;
  const got = await inbox(DB).list(m), have = new Set([...allDesk(), ...myRooms()]), more = got.filter(x => isRoom(x.id) && !have.has(x.id) && !ended.has(x.id));
  if (more.length) setDesk(a => [...a, ...more.filter(x => !a.some(y => y.id === x.id))]);
}
const allDesk = () => deskRooms().map(x => x.id);
const openRooms = () => allRooms().filter(x => !x.closing && Date.now() - x.at < DAY);
// 서버에서 지운 것이 확인될 때까지 방 번호를 적어 둔다(closing). 못 지웠으면 다음에 앱을 열 때 다시 지운다.
async function wipe(id) {
  setRooms(a => a.map(x => (x.id === id ? { ...x, closing: true } : x))); box.clear(id);
  try { await room(DB, id).end(); setRooms(a => a.filter(x => x.id !== id)); } catch { /* 다음에 다시 */ }
}
const phoneNow = () => cleanPhone(load('air-set', {}).phone);

const ears = new Set(), subscribe = f => { ears.add(f); return () => ears.delete(f); };
let memory = null; try { memory = localStorage; } catch { memory = { getItem: () => null, setItem() {} }; }
const box = outbox({ storage: memory, alive: async id => { try { return !!await room(DB, id).read(); } catch (e) { if (e.status === 401 || e.status === 403) return false; throw e; } }, onChange: e => { const j = e.sent && lostGiven(e.sent, e.result); if (j) box.add(j); [...ears].forEach(f => f(e)); }, send: j => {
  const r = room(DB, j.room);
  return j.type === 'patient' ? r.putPatient(j.id, j.body) : j.type === 'final' ? r.finish(j.target, j.body) : j.type === 'photo' ? r.putPhoto(j.id, j.body) : r.putItem(j.id, j.body);
} });

let leave = () => {};
const go = f => { settle(); crewRoom = false; leave(); leave = () => {}; document.querySelectorAll('.sheet').forEach(x => x.remove()); f(); };
const page = (...kids) => show(root, el('div', { cls: 'page' }, kids));
const homePage = (title, ...kids) => show(root, el('div', { cls: 'page home' }, el('div', { cls: 'top' }, el('h1', {}, title), tag()), el('div', { cls: 'panel' }, kids)));
const tag = () => TEST && el('span', { cls: 'tag' }, '시험용');
const home = () => { setUrl(location.pathname); go(drawHome); };

// 휴대폰 뒤로가기: 앱에서 나가지 않고 한 단계 앞으로 간다. 화면을 누르면 되돌아올 자리(air 2)를 하나 만들어 두고, 뒤로가기로 그것이 없어지면 [뒤로]를 대신 누른다.
let guarded = false, here = location.href, mute = false, crewRoom = false;
function setUrl(u) { history.replaceState({ air: guarded ? 2 : 1 }, '', u); here = location.href; }
function guard() { if (guarded) return; guarded = true; history.pushState({ air: 2 }, '', here); }
function goBack() {
  if (document.querySelector('.notice, .alert')) return true;                 // 확인을 눌러야 닫히는 화면
  const b = ([...document.querySelectorAll('.sheet')].at(-1) ?? root).querySelector('[data-back]');
  if (b) { b.click(); return true; }
  if (crewRoom) { home(); return true; }
  return false;
}
addEventListener('click', e => { if (e.isTrusted) guard(); }, true);
addEventListener('popstate', e => {
  if (!e.state?.air) return;                                                 // 다른 링크로 옮겨 온 것은 start가 맡는다
  guarded = false; mute = location.href !== here; history.replaceState({ air: 1 }, '', here);
  if (goBack()) guard(); else history.back();
});
// 끝난 방의 쓰던 글과 이름을 이 휴대폰에서 지운다.
const forget = id => { try { for (const k of ['draft', 'ask', 'name']) sessionStorage.removeItem(`air-${k}-${id}`); } catch { /* 저장이 막힌 휴대폰 */ } };

// 처음 화면: 구급대원과 지도의사를 고른다. 한 번 고르면 기억하고, [처음 화면으로]를 누르면 다시 고른다.
function choose() {
  setUrl(location.pathname); keep('air-who', null);
  homePage('항공 의료지도', el('h2', {}, '누구십니까?'), button('구급대원', () => { keep('air-who', 'crew'); go(drawHome); }, 'go who'), button('지도의사', () => { if (!deskMe()) return go(register); keep('air-who', 'doctor'); toDesk(); }, 'go who'));
}
const again = () => button('처음 화면으로', () => go(choose));
function drawHome() {
  const set = load('air-set', {}), draft = freshDraft();
  const who = load('air-who', null);
  if (who === 'doctor' && deskMe()) { setUrl('#list'); return drawDesk(); }
  if (who !== 'crew') return choose();
  if (!set.unit || !cleanPhone(set.phone)) return settings();
  homePage('항공 의료지도', el('h2', {}, set.unit),
    draft && button(draft.out ? '보내던 요청 이어서 보내기' : '쓰던 것 이어서 쓰기', () => go(write), 'go'), button('새 의료지도', () => { if (draft?.out) wipe(draft.out.id); keep('air-draft', null); go(write); }, draft ? '' : 'go'),
    openRooms().length ? el('h2', {}, '진행 중') : null, openRooms().map(r => button([el('small', {}, `${clock(r.at)} 요청`), r.title ?? '의료지도'], () => { setUrl(`#r=${r.id}`); start(); }, 'row')),
    button('소속과 번호 바꾸기', () => go(settings)), again());
}
// 의사 목록 화면. 구급대 휴대폰의 첫 화면에는 나오지 않는다.
function drawDesk() {
  leave = desk(root, { rooms: deskRooms, me: !!deskMe(), pull, bell, onRegister: () => go(register), onForget: () => go(unregister), onHome: () => go(choose), read: id => room(DB, id).read(), pending: id => box.list(id), tag, onGone: dropDesk, onOpen: id => { setUrl(`#r=${id}`); start(); } });
}
const toDesk = () => { setUrl('#list'); start(); };
function register() {
  const code = el('input', { type: 'tel', inputmode: 'numeric', maxlength: 16, autocomplete: 'off' }), err = el('p', { cls: 'err', role: 'alert' });
  const ok = button('목록 받기', async () => {
    const c = cleanCode(code.value); if (!c) { err.textContent = '의사 번호는 숫자 12자리입니다.'; return; }
    ok.disabled = true; err.textContent = '번호를 확인하는 중입니다.';
    try { await inbox(DB).list(c); } catch (e) { ok.disabled = false; err.textContent = e.status === 401 || e.status === 403 ? '번호가 맞지 않습니다. 다시 확인해 주세요.' : '인터넷이 끊겨 확인하지 못했습니다. 다시 눌러 주세요.'; return; }
    if (!ok.isConnected) return; keep('air-desk-me', { code: c });
    if (!deskMe()) { ok.disabled = false; err.textContent = '이 기기에는 저장할 수 없습니다. 비공개 창이면 일반 창에서 열어 주세요.'; return; } keep('air-who', 'doctor'); toDesk();
  }, 'go');
  homePage('의사 번호 넣기', el('label', {}, '의사 번호 12자리', code), el('p', { cls: 'dim' }, '처음 한 번만 넣습니다. 넣으면 이 기기에서 모든 구급대의 환자 내용이 보입니다. 다른 사람도 쓰는 컴퓨터에는 넣지 마세요.'), err, ok, button('뒤로가기', () => go(choose), '', { 'data-back': '' }));
}
function unregister() {
  homePage('그만 받기', el('p', {}, '이 기기의 의사 번호와 목록을 지웁니다. 구급대의 의료지도는 지워지지 않습니다. 번호를 다시 넣으면 또 받을 수 있습니다.'),
    button('그만 받기', () => { keep('air-desk-me', null); setDesk(() => []); go(choose); }, 'stop'), button('뒤로가기', toDesk, '', { 'data-back': '' }));
}
// 한 구급대와 이야기하는 동안에도 다른 구급대가 기다리는지 살핀다.
const othersOf = id => tell => { const ring = bell.ringing(20000); return watchAll({ rooms: () => deskRooms().filter(x => x.id !== id), pull, awake: bell.ready, read: x => room(DB, x).read(), onGone: dropDesk, onChange: all => { if (ring(unheard(all), Date.now())) bell.ding(); tell(all.filter(x => x.state && turn(x.state).kind === 'wait').length); } }); };

function settings() {
  const set = load('air-set', {}), err = el('p', { cls: 'err', role: 'alert' });
  const unit = el('input', { maxlength: 30, value: set.unit ?? '', placeholder: '예: ○○항공구급대' }), phone = el('input', { type: 'tel', inputmode: 'tel', maxlength: 20, value: set.phone ?? '', autocomplete: 'off' });
  homePage('항공 의료지도', el('h2', {}, '처음 한 번만 적어 주세요'), el('label', {}, '소속', unit), el('label', {}, '의료지도 공용폰 번호', phone), el('p', { cls: 'dim' }, '이 휴대폰에만 저장합니다.'), err,
    button('저장', () => {
      if (!unit.value.trim()) { err.textContent = '소속을 적어 주세요.'; return; } if (!cleanPhone(phone.value)) { err.textContent = '전화번호를 확인해 주세요.'; return; }
      keep('air-set', { unit: unit.value.trim(), phone: cleanPhone(phone.value) }); go(drawHome);
    }, 'go'), button('뒤로가기', () => go(set.unit ? drawHome : choose), '', { 'data-back': '' }));
}

// 쓰던 것: 앱이 닫혀도 24시간 동안 이어 쓴다. 보내기 시작했으면(out) 같은 번호로 이어 보내 두 번 만들지 않는다.
function freshDraft() { const d = load('air-draft', null); if (!d) return null; if (!(Date.now() - d.when < DAY)) { keep('air-draft', null); return null; } return d; }
function write() {
  const d = freshDraft(), unit = load('air-set', {}).unit;
  if (d?.out) return deliver(d.out);
  compose(root, { unit, draft: d?.data, save: data => keep('air-draft', { when: Date.now(), data }), onCancel: () => go(drawHome), onDone(patient, request) {
    const out = { id: roomId(), pid: newId(), qid: newId(), pressedAt: Date.now(), unit, patient, request: { by: 'crew', kind: 'request', ...request } };
    keep('air-draft', { when: Date.now(), out }); go(() => deliver(out));
  } });
}
function deliver(out) {
  let live = true, timer = null; const r = room(DB, out.id), phone = phoneNow();
  leave = () => { live = false; clearTimeout(timer); };
  const say = el('p', { cls: 'big', role: 'status' }, '보내는 중입니다.'), more = el('div', { cls: 'stack', hidden: true }, el('p', { cls: 'note' }, '아직 안 보냄. 다시 보내는 중입니다. 급하면 전화하세요.'), el('a', { cls: 'btn go', href: `tel:${phone}` }, '전화하기'), button('처음으로', () => go(drawHome)));
  page(el('h1', {}, '의료지도 요청'), say, more);
  const late = () => Math.max(0, Math.round((Date.now() - out.pressedAt) / 1000));
  (async function again() {
    try {
      await r.open(out.unit);
      setRooms(a => a.some(x => x.id === out.id) ? a : [{ id: out.id, at: out.pressedAt, unit: out.unit }, ...a]);
      await r.putPatient(out.pid, { ...out.patient, late: late() }); await r.putItem(out.qid, { ...out.request, late: late() });
      let listed = true; try { await inbox(DB).post(out.id); } catch (e) { if (e.status !== 401) throw e; listed = false; } setRooms(a => a.map(x => (x.id === out.id ? { ...x, listed } : x)));
      keep('air-draft', null); if (!live) return;
      setUrl(`#r=${out.id}`); go(() => openRoom(out.id, true));
    } catch (e) {
      if (!live) return;
      if (e.status === 401) { keep('air-draft', null); say.textContent = '이 요청은 이미 끝났거나 보낼 수 없습니다. 새로 만들어 주세요.'; more.hidden = false; more.firstChild.hidden = true; return; }
      say.textContent = '아직 안 보냄'; more.hidden = false; timer = setTimeout(again, 3000);
    }
  })();
}

export function openRoom(link, opening = false) {
  const id = myRooms().find(x => isView(location.hash) && x.startsWith(link)) ?? link;      // 내 방의 보기 링크를 눌러도 대원으로 연다
  const half = freshDraft()?.out; if (half?.id === id) return deliver(half);      // 아직 다 못 올린 요청은 마저 보낸다
  const role = roleOf(id, myRooms(), isView(location.hash)), r = room(DB, id), wait = el('p', { cls: 'wait', role: 'status' }, '여는 중입니다.');
  crewRoom = role === 'crew'; let live = true, timer = null; leave = () => { live = false; clearTimeout(timer); }; show(root, wait);
  const closed = left => { forget(id); if (role === 'crew') wipe(id); else dropDesk(id); go(() => page(el('h1', {}, '종료된 의료지도입니다'), el('p', {}, '내용은 지워졌거나 볼 수 있는 시간이 지났습니다.'), left && el('p', { cls: 'note', role: 'alert' }, '아래 글은 대원에게 가지 않았습니다. 필요하면 전화하세요.'), left && el('p', { cls: 'big' }, left), role === 'crew' ? button('처음으로', home, 'go') : role === 'doctor' && button('목록으로', toDesk, 'go', { 'data-back': '' }))); };
  (async function first() {
    try {
      const s = await r.read(); if (!live) return; if (!s) return closed();
      const doctor = role === 'doctor'; if (doctor) setDesk(a => a.some(x => x.id === id) ? a : [...a, { id, at: s.made, unit: s.unit }]);
      leave = talk(root, { role, room: r, box, unit: s.unit, phone: role === 'crew' ? phoneNow() : '', link: roomLink(location.href, id), share: viewLink(location.href, id), opening: opening && role === 'crew', subscribe, onClosed: closed, onList: doctor && toDesk, others: doctor && othersOf(id), ding: doctor && bell.ding, listed: allRooms().find(x => x.id === id)?.listed, onEnd: () => { forget(id); setRooms(a => a.filter(x => x.id !== id)); box.clear(id); home(); } });
    } catch (e) { if (!live) return; if (e.status === 401) return closed(); if (wait.isConnected) { const phone = role === 'crew' ? phoneNow() : ''; page(el('p', { cls: 'note', role: 'alert' }, '인터넷이 끊겼습니다. 다시 잇는 중입니다.'), phone && el('a', { cls: 'btn go', href: `tel:${phone}` }, '전화하기')); } timer = setTimeout(first, 3000); }
  })();
}

// 종료를 깜빡한 방: 24시간이 지났으면 서버에서도 지운다. 신호가 없으면 다음에 다시 한다.
// 휴대폰 시계가 틀렸을 수 있으니, 서버가 닫혔다고 하는 방만 지운다.
async function sweep() {
  for (const x of allRooms()) {
    if (x.closing) { await wipe(x.id); continue; }
    if (Date.now() - x.at < DAY) continue;
    try { if (!await room(DB, x.id).read()) await wipe(x.id); } catch (e) { if (e.status === 401) await wipe(x.id); }
  }
}

const start = () => { const id = parseRoom(location.hash); here = location.href; go(() => (id ? openRoom(id) : location.hash === '#list' ? drawDesk() : drawHome())); };
// 실제로 보이는 높이에 맞춘다. 자판이 올라오거나 휴대폰을 눕혀도 아래 버튼이 가려지지 않게 한다. 손가락으로 키워 볼 때는 그대로 둔다.
const view = window.visualViewport, html = document.documentElement;
function fit() {
  if (view && view.scale > 1.01) return;
  const h = Math.round(view?.height ?? innerHeight), typing = document.activeElement?.matches?.('input, textarea');
  html.style.setProperty('--h', `${h}px`); html.classList.toggle('short', h <= 660); html.classList.toggle('low', h <= 460); html.classList.toggle('wide', h <= 460 && innerWidth >= 560);
  if (typing && root.classList.contains('talk')) scrollTo(0, 0);
}
(view ?? window).addEventListener('resize', fit); addEventListener('resize', fit); fit();
guardTaps(); addEventListener('hashchange', () => { if (mute) { mute = false; return; } guarded = false; setUrl(location.href); start(); }); setUrl(location.href); sweep(); box.flush(); start();
// 홈 화면 앱: 신호가 약해도 바로 열리게 앱 파일을 휴대폰에 둔다. 이 컴퓨터와 와이파이 시험(http)에서는 고친 것이 바로 보이게 켜지 않는다.
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.search === '?sw')) navigator.serviceWorker.register('sw.js').catch(() => {});
