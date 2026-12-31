// 대원과 의사가 같이 보는 화면. 위(환자 상태)와 가운데(주고받은 내용)는 똑같고 맨 아래 버튼만 다르다.
import { el, button, show, pad, settle } from './dom.js';
import { ASKS } from './choices.js';
import { plain, vitalParts } from './sentence.js';
import { timeline, doctorSeen, needNudge, latestPatient, vitalTimes, acked, withPending, waiting, unseenByDoctor, attention, doable, laterReplies, answered, crewNews, when } from './thread.js';
import { recordText, entryText, whoOf, clock, bodyOf } from './record.js';
import { compose } from './compose.js';
import { shrink } from './photo.js';
import { newId, smsText, smsHref, mobile, shareText } from './link.js';
import { TEST } from './config.js';

const tag = () => TEST && el('span', { cls: 'tag' }, '시험용');
const store = { get: k => { try { return sessionStorage.getItem(k) ?? ''; } catch { return ''; } }, set: (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* 이번 화면에서만 기억 */ } } };

// box: 못 보낸 것 보관함 · subscribe: 보관함 소식 듣기 · onClosed: 끝난 방 · onEnd: 내가 끝냄 · onList: 의사 목록으로 · others: 답을 기다리는 다른 구급대 수 듣기 · ding: 의사에게 소리로 알리기 · awake: 소리를 켰나 · listed: 의사 목록에 올렸나(true/false, 연결 안 했으면 없음) · opening: 방금 요청해 문자 창을 열 차례
export function talk(root, { role, room, box, unit, phone, link, share, opening, subscribe, onClosed, onEnd, onList, others, ding, awake, listed }) {
  const crew = role === 'crew', viewer = role === 'viewer';      // viewer: 문자로 공유받아 보기만 하는 사람
  let state = null, lastOk = 0, down = false, unseenSince = null, name = store.get(`air-name-${room.id}`), copied = '', over = false, refresh = null, asking = false, seenAt = 0, alertFor = '', alertBox = null, more = 0;
  const photos = new Map(), nodes = new Map();
  const pending = () => box.list(room.id);
  // 새 글이 오면 맨 아래로. 사용자가 위로 올려 보는 동안에는 그 자리에 둔다.
  let stick = true; const down1 = () => { if (stick) list.scrollTop = list.scrollHeight; };

  const head = el('div'), offBar = el('div', { cls: 'off', role: 'alert', hidden: true }), nudge = el('div', { cls: 'stack', hidden: true }), patient = el('section', { cls: 'patient', 'aria-label': '환자 상태' });
  const list = el('ol', { cls: 'log', 'aria-label': '주고받은 내용' }), bar = el('div', { cls: 'bar' }), news = el('div', { hidden: true }), help = el('p', { cls: 'note', hidden: true }, '맨 아래 칸에 답을 적어 보내면 대원 화면에 바로 뜹니다.'), wake = el('p', { cls: 'note', hidden: true }, '화면이 꺼지지 않게 휴대폰 설정에서 자동 꺼짐 시간을 늘려 주세요.');
  list.addEventListener('scroll', () => { stick = list.scrollHeight - list.scrollTop - list.clientHeight < 60; });
  root.classList.add('talk'); show(root, head, offBar, help, wake, nudge, patient, list, news, bar);

  const sms = (text, cls) => el('a', { cls: `btn ${cls}`, href: smsHref(phone, smsText(link), navigator.userAgent), onclick: () => { if (unseenSince !== null) unseenSince = Date.now(); setTimeout(drawNudge); } }, text);
  const call = () => phone && el('a', { cls: 'btn', href: `tel:${phone}` }, '전화하기');

  // ── 보내기
  const send = (body, type = 'item', extra = {}) => { const id = newId(); box.add({ id, room: room.id, type, body, ...extra }); draw(); return id; };
  const reply = body => send({ by: 'doctor', name, ...body });
  const lastAsk = () => timeline(state).filter(e => e.kind === 'request').at(-1)?.id;
  const finish = (order, kind) => { const item = newId(); box.add({ id: item, room: room.id, type: 'final', target: order.id, body: { kind, by: role, item, ...(crew ? {} : { name }) } }); draw(); };

  // ── 덮는 화면(고르기·적기). 새 소식이 와도 쓰던 것은 그대로 두고 refresh만 부른다.
  let sheetBox = null;
  function sheet(fill) {
    closeSheet(); settle(); sheetBox = el('div', { cls: 'sheet', role: 'dialog', 'aria-modal': 'true' }); document.body.append(sheetBox); fill(sheetBox);
  }
  function closeSheet() { if (sheetBox) settle(); sheetBox?.remove(); sheetBox = null; refresh = null; if (state) draw(); }
  const page = (title, body, foot) => { if (!sheetBox) return; settle(); foot[0]?.setAttribute('data-back', ''); show(sheetBox, el('div', { cls: 'page' }, el('div', { cls: 'top' }, el('h1', {}, title), tag()), el('div', { cls: 'stack' }, body), el('div', { cls: 'foot' }, foot))); sheetBox.scrollTop = 0; };
  const cancel = (t = '뒤로가기') => button(t, closeSheet);
  function once(text, f, cls = 'go', props) { return button(text, e => { if (e.currentTarget.disabled) return; e.currentTarget.disabled = true; f(); }, cls, props); }

  // ── 의사
  function needName(then) {
    if (name && then) return then();
    sheet(() => {
      const i = el('input', { maxlength: 20, value: name, autocomplete: 'off', oninput: () => { ok.disabled = !i.value.trim(); } });
      const ok = button('확인', () => { name = i.value.trim().slice(0, 20); store.set(`air-name-${room.id}`, name); closeSheet(); then?.(); }, 'go', { disabled: !name });
      page('의사 이름', [el('label', {}, '답에 이 이름이 붙습니다', i), el('p', { cls: 'dim' }, '이 의료지도에서만 기억합니다. 당직이 바뀌면 위의 이름을 눌러 고치세요.')], [cancel(), ok]); i.focus();
    });
  }
  // 글칸은 한 번만 만든다. 새 소식이 와도 쓰던 글과 자판이 그대로 남는다.
  const draft = `air-draft-${room.id}`, text = crew ? null : el('textarea', { maxlength: 200, 'aria-label': '대원에게 보낼 글', placeholder: '여기에 답을 적어 주세요', value: store.get(draft), oninput: () => { store.set(draft, text.value); out.disabled = !text.value.trim(); } });
  const out = crew ? null : button('보내기', () => needName(() => {
    const t = text.value.trim(); if (!t) return;
    clearNews(); text.value = ''; store.set(draft, ''); out.disabled = true; stick = true;
    reply({ kind: 'reply', text: t, ...(lastAsk() ? { re: lastAsk() } : {}) });
  }), 'go', { disabled: !store.get(draft).trim() });

  // ── 대원
  function askForm() {
    const on = new Set(), key = `air-ask-${room.id}`; let text = store.get(key); const check = () => { store.set(key, text); ok.disabled = !on.size && !text.trim(); };
    const ok = once('보내기', () => { const t = text.trim(); store.set(key, ''); send(on.size ? { by: 'crew', kind: 'request', asks: [...on], ...(t ? { text: t } : {}) } : { by: 'crew', kind: 'say', text: t }); closeSheet(); }, 'go', { disabled: !text.trim() });
    const err = el('p', { cls: 'err', role: 'alert' }), file = el('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => {
      const f = file.files[0]; if (!f) return; const mine = sheetBox; err.textContent = '사진을 줄이는 중입니다.';
      try { const data = await shrink(f), id = newId(); if (over || sheetBox !== mine) return;      // 그 사이 그만두었으면 보내지 않는다
         box.add({ id, room: room.id, type: 'photo', lane: 'photo', body: data }); photos.set(`${id}`, data); box.add({ id: `${id}i`, room: room.id, type: 'item', lane: 'photo', body: { by: 'crew', kind: 'photo', photo: id } }); closeSheet(); }
      catch { err.textContent = '이 사진은 보낼 수 없습니다. 다른 사진을 골라 주세요.'; }
    } });
    sheet(() => page('의사에게 요청', [Object.entries(ASKS).map(([id, label]) => button(label, e => { on.has(id) ? on.delete(id) : on.add(id); e.currentTarget.setAttribute('aria-pressed', String(on.has(id))); check(); }, '', { 'aria-pressed': 'false' })),
      el('label', {}, '더 할 말', el('textarea', { maxlength: 200, value: text, oninput: e => { text = e.target.value; check(); } })), button('사진 보내기', () => file.click()), el('p', { cls: 'dim' }, '얼굴이 안 나오게 찍어 주세요. 이름과 연락처는 적지 마세요.'), file, err], [cancel(), ok]));
  }
  const doneForm = e => sheet(() => {
    const after = el('div', { cls: 'stack' }), drawAfter = () => { const l = laterReplies(state, e.id); show(after, l.length ? el('p', { cls: 'note', role: 'alert' }, '이 글 뒤에 의사가 새로 보낸 글이 있습니다. 지시가 바뀌었는지 확인하세요.') : null, l.map(x => el('p', { cls: 'big' }, `${clock(when(x))} ${bodyOf(x)}`))); };
    page('이대로 했습니까?', [el('p', { cls: 'big' }, bodyOf(e)), el('p', { cls: 'dim' }, `${whoOf(e)} · ${clock(when(e))}`), after], [cancel('아니요'), once('했음', () => { refresh = null; if (doable(state, pending(), e.id)) finish(e, 'given'); closeSheet(); }, 'ok')]);
    drawAfter(); refresh = () => { if (!doable(state, pending(), e.id)) closeSheet(); else drawAfter(); };
  });
  // 번호는 어디에도 저장하지 않는다. 환자 내용은 문자에 적지 않고 링크로만 보낸다.
  function shareForm() {
    let to = '';
    const open = button('문자로 보내기', () => { const a = el('a', { href: smsHref(to, shareText(share), navigator.userAgent), hidden: true }); document.body.append(a); a.click(); a.remove(); closeSheet(); }, 'go', { disabled: true });
    sheet(() => page('환자 정보 보내기', [el('p', { cls: 'note' }, '받는 사람 번호를 꼭 확인하세요. 종료할 때까지 환자 정보, 의료지도 내역, 사진을 볼 수 있습니다.'), pad({ value: '010', max: 11, onChange: t => { to = mobile(t); open.disabled = !to; } })], [cancel(), open]));
  }
  const editForm = () => { const start = latestPatient(withPending(state, pending())); sheet(b => compose(b, { unit, start, onCancel: closeSheet, onDone: p => { send(p, 'patient'); closeSheet(); } })); };
  function endForm() {
    const now = () => recordText(withPending(state, pending())), area = el('textarea', { cls: 'copy', readonly: true, value: now(), 'aria-label': '기록' }), say = el('p', { role: 'status' });
    const copy = button('기록 복사', async () => {
      const text = area.value = now();
      try { await navigator.clipboard.writeText(text); copied = text; say.textContent = '복사했습니다. 옮겨 적은 뒤에는 휴대폰에 남은 글도 지워 주세요.'; }
      catch { area.select(); copied = document.execCommand('copy') ? text : ''; say.textContent = copied ? '복사했습니다. 옮겨 적은 뒤에는 휴대폰에 남은 글도 지워 주세요.' : '자동으로 복사하지 못했습니다. 위의 글을 길게 눌러 복사해 주세요.'; }
    }, 'go');
    const last = () => {
      const left = pending().length; refresh = null;
      page('지우고 종료할까요?', [copied !== now() && el('p', { cls: 'note', role: 'alert' }, copied ? '복사한 뒤에 새 내용이 생겼습니다. 다시 복사하지 않고 지울까요?' : '기록을 복사하지 않았습니다. 지울까요?'), left ? el('p', { cls: 'note' }, `아직 못 보낸 것이 ${left}건 있습니다. 종료하면 의사에게 전해지지 않습니다.`) : null, el('p', {}, '서버의 글과 사진을 모두 지웁니다. 되돌릴 수 없습니다.'), say2],
        [button('뒤로', first), once('지우고 종료', async () => { say2.textContent = '지우는 중입니다.'; try { await room.end(); stop(); onEnd(); } catch { last(); say2.textContent = '신호가 약해 지우지 못했습니다. 다시 눌러 주세요.'; } }, 'stop')]);
    }, say2 = el('p', { cls: 'err', role: 'alert' });
    const first = () => { page('기록과 종료', [area, copy, say], [cancel('돌아가기'), button('지우고 종료', last, 'stop')]); refresh = () => { const t = now(); if (area.value !== t) { area.value = t; if (copied) say.textContent = '새 내용이 생겼습니다. 다시 복사해 주세요.'; } }; };
    sheet(first);
  }

  // 의사 글에 글자를 치지 않고 답한다. 확인 전이면 확인도 함께 보낸다.
  const answers = (id, ack) => el('div', { cls: 'three' }, ['예', '아니요', '모름'].map(t => once(t, () => { if (ack) { alertFor = ''; send({ by: 'crew', kind: 'ack', re: id }); } send({ by: 'crew', kind: 'say', text: t, re: id }); }, '')));

  // ── 새 답을 화면 전체로. 확인을 눌러야 닫힌다.
  function drawAlert() {
    const w = crew ? waiting(state, pending())[0] : null;
    if (!w) { if (alertBox) settle(); alertBox?.remove(); alertBox = null; alertFor = ''; return; }
    if (alertFor === w.re) return;
    alertBox?.remove(); alertFor = w.re; settle(800);
    let ok, asks, read, all = false; const title = '의사 답', after = laterReplies(state, w.id).length > 0 && el('p', { cls: 'note' }, '바로 뒤에 새 글이 더 있습니다. 이어서 확인하세요.');
    alertBox = el('div', { cls: 'sheet alert', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': title }, el('div', { cls: 'page' }, el('div', { cls: 'top' }, el('h1', {}, title), tag()),
      read = el('div', { cls: 'read stack' }, el('p', { cls: `big ${bodyOf(w).length > 60 ? 'long' : ''}` }, bodyOf(w)), el('p', { cls: 'dim' }, `${whoOf(w)} · ${clock(when(w))}`), after),
      el('div', { cls: 'foot' }, asks = w.kind === 'reply' ? answers(w.id, true) : el('div'), ok = button('확인했음', () => { if (!all) { read.scrollTop += Math.max(60, read.clientHeight - 60); look(); return; } if (ok.disabled) return; ok.disabled = true; alertFor = ''; send({ by: 'crew', kind: 'ack', re: w.re }); }))));
    // 긴 글은 끝까지 내려 봐야 답하거나 확인할 수 있다.
    const look = () => { if (!all && read.scrollTop + read.clientHeight >= read.scrollHeight - 4) { if (ok.textContent !== '확인했음') settle(); all = true; } ok.textContent = all ? '확인했음' : '아래 글 더 보기 ↓'; for (const b of asks.children) b.disabled = !all; };
    read.addEventListener('scroll', look); new ResizeObserver(look).observe(read);      // 휴대폰을 돌려 글이 다 보이게 되었을 때도 버튼이 풀린다
    document.body.append(alertBox); look(); ok.focus({ preventScroll: true }); navigator.vibrate?.([300, 150, 300]);
  }

  // 쓰던 화면을 지우지 않고 그 위에 알린다.
  function notice(title, text, what) {
    settle(800); const n = el('div', { cls: 'sheet notice', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': title }, el('div', { cls: 'page' }, el('h1', {}, title), el('p', { cls: 'note' }, text), el('p', { cls: 'big' }, what), call(), el('div', { cls: 'foot' }, button('확인', () => { settle(); n.remove(); }, 'go'))));
    document.body.append(n);
  }

  // ── 그리기
  function mark(e, v) {
    if (e.pending) return ['보내는 중', 'bad'];
    const done = state.final?.[e.id]; if (e.kind === 'reply' && done) return [`했음 ${clock(when(done))}`];
    if (crew && e.kind === 'reply' && !acked(state, e.id) && pending().some(j => j.body?.kind === 'ack' && j.body.re === e.id)) return ['확인함 · 보내는 중', 'bad'];
    return e.by === 'doctor' && e.type === 'item' ? [acked(state, e.id) ? '전달됨' : '대원 확인 전'] : null;
  }
  // 한 줄에 붙는 것: 했음을 누를 수 있나, 뒤에 새 글이 있나, 예·아니요로 답할 수 있나, 의사가 아직 안 본 새 소식인가.
  const extra = (e, v) => ({ can: crew && doable(state, pending(), e.id), old: e.kind === 'reply' && laterReplies(state, e.id).length > 0, ask: crew && e.kind === 'reply' && acked(v, e.id) && !answered(v, e.id), fresh: fresh.has(`${e.type}${e.id}`) });
  function entry(e, v) {
    const t = entryText(v, e); if (!t || e.kind === 'ack') return null;      // 확인했음은 의사 글의 '전달됨'으로 보인다. 기록에는 남는다.
    const m = mark(e, v), x = extra(e, v);
    const li = el('li', { cls: `${e.by === 'doctor' ? 'doctor' : ''} ${x.fresh ? 'fresh' : ''}` }, el('p', { cls: 'meta' }, `${clock(when(e))} ${whoOf({ ...e, by: e.type === 'patient' ? 'crew' : e.by })}`),
      el('p', { cls: 'what' }, e.kind === 'photo' ? '사진' : t.filter(Boolean).join(': ')), m && el('p', { cls: `mark ${m[1] ?? ''}` }, m[0]), x.old && el('p', { cls: 'mark later' }, '뒤에 새 글이 있음'));
    if (e.kind === 'photo') { const key = e.photo; const img = el('img', { alt: '대원이 보낸 사진', hidden: true, onload: () => down1() }), put = d => { img.src = d; img.hidden = false; }; if (photos.has(key)) put(photos.get(key)); else if (!e.pending) { const get = button('사진 보기', async () => { try { const d = await room.photo(key); if (!/^data:image\/jpeg;base64,/.test(d)) throw 0; photos.set(key, d); put(d); get.remove(); } catch { get.textContent = '못 받음. 다시 누르기'; } }); li.append(get); if (!crew && !viewer) get.click(); } li.append(img); }
    if (x.ask && !x.old) li.append(answers(e.id));
    if (x.can) li.append(button('했음', () => doneForm(e), x.old ? '' : 'ok'));
    return li;
  }
  function draw() {
    if (!state || over) return;
    const p = pending(), v = withPending(state, p), pt = latestPatient(v), seen = doctorSeen(state), fully = seen && !unseenByDoctor(state);
    show(head, el('div', { cls: 'head top' }, onList && button([el('span', {}, '목록'), more ? el('small', {}, `${more}곳 대기`) : null], onList, `list ${more ? 'go' : ''}`, { 'data-back': '' }), el('div', {}, el('b', {}, unit, ' ', tag()), el('p', { cls: `state ${fully ? 'seen' : ''}` }, crew ? (fully ? '의사가 봄' : seen ? '새로 보낸 것은 의사가 아직 안 봄' : '의사가 아직 안 열어 봄') : `요청 ${clock(state.made)}${viewer ? ' · 보기만 됩니다' : ''}`)),
      crew ? button('종료', endForm) : !viewer && button(name ? `의사 ${name}` : '이름 적기', () => needName())));
    const t = vitalTimes(v), groups = new Map();
    for (const [l, x, ids] of vitalParts(pt?.vitals)) { const at = Math.max(...ids.map(i => t[i] ?? 0)), k = at ? clock(at) : ''; groups.set(k, [...(groups.get(k) ?? []), `${l} ${x}`]); }
    show(patient, pt && el('p', { cls: 'big' }, plain({ ...pt, vitals: {} })), el('div', { cls: 'vit' }, [...groups].map(([k, a]) => el('span', {}, el('b', {}, a.join(' · ')), ' ', k && el('small', {}, `${k} 잼`)))));
    // 바뀐 줄만 다시 만든다(받아 둔 사진과 보던 자리를 지킨다).
    const items = timeline(v).map(e => { const key = `${e.type}${e.id}`, sig = JSON.stringify([e, mark(e, v), extra(e, v)]); const old = nodes.get(key); if (old?.sig === sig) return old.node; const node = entry(e, v); nodes.set(key, { sig, node }); return node; }).filter(Boolean);
    if (items.length !== list.children.length || items.some((n, i) => n !== list.children[i])) { if (items.length !== list.children.length) stick = true; const at = list.scrollTop; list.replaceChildren(...items); list.scrollTop = at; }
    if (crew) show(bar, el('div', { cls: 'grid' }, button('상태 바꾸기', editForm), button('요청하기', askForm, 'go'), button('환자 정보 보내기', shareForm, 'share')));
    else if (viewer) bar.hidden = true;
    else if (!text.isConnected) show(bar, el('div', { cls: 'say' }, text, out));
    const offText = `인터넷이 끊겼습니다. 다시 잇는 중입니다.${lastOk ? ` 마지막 연결 ${clock(lastOk)}` : ''}${p.length ? ` · 못 보낸 것 ${p.length}건은 갈 때까지 계속 보냅니다` : ''}`; offBar.hidden = !down;
    if (offBar.firstChild?.textContent !== offText) show(offBar, el('p', {}, offText), call());
    help.hidden = crew || viewer || Object.values(v.log).some(i => i.by === 'doctor');      // 의사가 처음 답할 때까지만
    drawNudge(); down1(); refresh?.(); drawAlert();
  }
  // 의사 화면: 대원이 새로 보낸 것을 답 칸 바로 위에 띄운다. 누르거나 답을 보내면 사라진다.
  const eye = attention(!crew && !viewer), known = new Set(), fresh = new Set(), pageTitle = document.title; let started = false;
  function takeNews() {
    if (crew || viewer) return;
    const at = state.seen?.doctor?.ts, more = [];
    for (const e of crewNews(state)) { const k = `${e.type}${e.id}`; if (known.has(k)) continue; known.add(k); if (started || at && e.ts > at) { fresh.add(k); more.push(e); } }
    if (started && more.length) eye.news(); started = true; if (!more.length) return;
    const last = more.at(-1), t = entryText(state, last) ?? ['환자 상태', ''];
    document.title = `(${fresh.size}) 새 소식`; news.hidden = false; if (ding) ding(); navigator.vibrate?.([300, 150, 300]);
    show(news, button([el('b', {}, `대원이 새로 보냄 ${fresh.size}건`), el('span', {}, last.kind === 'photo' ? '사진' : t.filter(Boolean).join(': '))], () => { clearNews(); draw(); }, 'news'));
  }
  function clearNews() { fresh.clear(); news.hidden = true; document.title = pageTitle; }
  let nudgeKind = '';
  function drawNudge() {
    if (!crew || !state) return;
    const first = !doctorSeen(state), late = needNudge({ unseenSince, now: Date.now() }), kind = late ? 'late' : first ? 'first' : '';
    if (kind === nudgeKind) return; nudgeKind = kind; nudge.hidden = !kind;
    if (kind === 'late') show(nudge, el('p', { cls: 'note', role: 'alert' }, '의사가 1분 넘게 안 봤습니다. 문자를 다시 보내거나 전화하세요.'), el('div', { cls: 'grid' }, sms('문자 다시 보내기', 'go'), call()));
    if (kind === 'first') show(nudge, el('p', { cls: 'note' }, listed ? '의사 목록에 올렸습니다. 의사 화면이 꺼져 있을 수 있으니 문자도 보내세요.' : listed === false ? '의사 목록에 올리지 못했습니다. 링크를 꼭 문자로 보내세요.' : '링크를 문자로 보내야 의사가 볼 수 있습니다. 답은 이 화면에 뜹니다.'), sms('의사에게 문자 보내기', 'go'));
  }

  // ── 새 소식
  async function look() {
    if (viewer || asking || over || !state || !eye.here()) return;
    const newest = Math.max(0, ...timeline(state).map(e => e.ts ?? 0)), mine = state.seen?.[role]?.ts ?? 0;
    if (mine && newest <= Math.max(mine, seenAt) || document.hidden) return;
    asking = true; try { seenAt = (await room.seen(role))?.ts ?? newest; } catch { /* 다음 소식 때 다시 */ } finally { asking = false; }
  }
  // 의사가 화면을 만지면 놓친 것이 없는지 한 번 더 묻고 나서 본 것으로 적는다. 그 전에는 이 화면도 다른 기기도 계속 울린다.
  const touch = () => { if (eye.touch()) watch.now().then(look); }, TOUCH = ['pointerdown', 'keydown', 'wheel'];
  if (!crew && !viewer) for (const t of TOUCH) document.addEventListener(t, touch, { passive: true, capture: true });
  const watch = room.watch({
    onChange(s) {
      if (!s) return closed();
      state = s; down = false; lastOk = Date.now();
      unseenSince = crew && unseenByDoctor(s) ? unseenSince ?? Date.now() : null;
      if (box.list(room.id).length) box.flush();
      takeNews(); draw(); look();
    },
    onDown(shut) { if (shut) closed(); else { down = true; draw(); } },
  }, { awake });
  const unsub = subscribe(e => {
    if (e.closed === room.id) return closed();
    if (e.refused?.room === room.id) { notice('보내지 못한 것이 있습니다', '서버가 받지 않았습니다. 상대방에게 전해지지 않았으니 다시 보내거나 전화하세요.', e.refused.type === 'final' ? bodyOf(state?.log?.[e.refused.target]) : e.refused.type === 'item' ? bodyOf(e.refused.body) : ''); draw(); return; }
    if (e.sent?.room === room.id) {
      // 다음 소식을 기다리는 3초 동안 [투여함]이 되살아나 보이지 않게 결과를 바로 넣는다.
      if (e.sent.type === 'final' && state && e.result?.final) state = { ...state, final: { ...state.final, [e.sent.target]: e.result.final } };
      if (e.sent.type === 'item' && state && e.result?.ts) state = { ...state, log: { ...state.log, [e.sent.id]: e.result } };
      if (e.sent.type === 'patient' && state && e.result?.ts) state = { ...state, patient: { ...state.patient, [e.sent.id]: e.result } };
      draw(); watch.now();
    } else if (e.failed === room.id && e.lane !== 'photo') { down = true; draw(); }
  });
  const deaf = !others ? () => {} : others(n => { if (n > more) navigator.vibrate?.([300, 150, 300]); if (n !== more) { more = n; draw(); } });
  const beat = setInterval(() => { drawNudge(); drawWake(); if (ding && !eye.here() && unseenByDoctor(state)) ding(); }, 5000);
  let lock = null, warned = 0;      // 1: 알려야 함, 2: 알렸음. 다른 안내가 떠 있으면 기다렸다가 하나씩 보여 준다.
  function drawWake() { if (warned !== 1 || !state || !help.hidden || !nudge.hidden) return; warned = 2; wake.hidden = false; setTimeout(() => { wake.hidden = true; }, 10000); }
  const keepAwake = async () => { if (document.hidden || over) return; try { lock = await navigator.wakeLock.request('screen'); wake.hidden = true; if (over) lock.release(); } catch { warned ||= 1; drawWake(); } };
  const online = () => { box.flush(); watch.now(); };
  document.addEventListener('visibilitychange', keepAwake); addEventListener('online', online); keepAwake();
  function stop() { over = true; document.title = pageTitle; watch(); unsub(); deaf(); clearInterval(beat); for (const t of TOUCH) document.removeEventListener(t, touch, { capture: true }); lock?.release?.(); document.removeEventListener('visibilitychange', keepAwake); removeEventListener('online', online); document.querySelectorAll('.sheet').forEach(x => x.remove()); root.classList.remove('talk'); }
  function closed() { if (over) return; const left = text?.value.trim(); stop(); onClosed(left); }
  if (opening) { const a = sms('문자', ''); a.hidden = true; root.append(a); a.click(); a.remove(); }
  return stop;
}
