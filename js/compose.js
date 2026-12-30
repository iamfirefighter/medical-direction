// 대원이 고르는 화면. 한 번에 한 가지만 묻는다. 고른 것은 바로바로 save()로 남겨 앱이 닫혀도 이어 쓴다.
import { el, button, show, pad, settle } from './dom.js';
import { SCENES, VITALS, KINDS, FRONT, BACK, ASKS, NOT_TAKEN } from './choices.js';
import { sentence, checkVitals, vitalParts, changes, sceneOf, fieldsFor, say } from './sentence.js';
import { clock } from './record.js';

const NS = 'http://www.w3.org/2000/svg';
// 앞면 그림. 보는 사람의 왼쪽이 환자의 오른쪽이다. [부위, x, y, 너비, 높이]
const SHAPES = [['머리', 82, 4, 36, 18], ['얼굴', 82, 23, 36, 24], ['목', 90, 48, 20, 10], ['가슴', 68, 59, 64, 42], ['배', 68, 102, 64, 34], ['골반', 68, 137, 64, 24],
  ['오른쪽 어깨', 44, 59, 23, 24], ['왼쪽 어깨', 133, 59, 23, 24], ['오른쪽 팔', 40, 84, 22, 66], ['왼쪽 팔', 138, 84, 22, 66], ['오른쪽 손', 36, 151, 26, 26], ['왼쪽 손', 138, 151, 26, 26],
  ['오른쪽 허벅지', 68, 162, 31, 56], ['왼쪽 허벅지', 101, 162, 31, 56], ['오른쪽 정강이', 68, 219, 31, 56], ['왼쪽 정강이', 101, 219, 31, 56], ['오른쪽 발', 60, 276, 39, 20], ['왼쪽 발', 101, 276, 39, 20]];
function figure(chosen, pick) {
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 200 300'); svg.setAttribute('class', 'body'); svg.setAttribute('aria-hidden', 'true');
  for (const [part, x, y, w, h] of SHAPES) {
    const r = document.createElementNS(NS, 'rect');
    for (const [k, v] of Object.entries({ x, y, width: w, height: h, rx: 6, 'data-part': part })) r.setAttribute(k, v);
    if (chosen.includes(part)) r.setAttribute('class', 'on');
    r.addEventListener('click', () => pick(part)); svg.append(r);
  }
  for (const [t, x] of [['오른쪽', 2], ['왼쪽', 168]]) { const e = document.createElementNS(NS, 'text'); e.setAttribute('x', x); e.setAttribute('y', 40); e.textContent = t; svg.append(e); }
  return svg;
}

export function compose(root, { unit, start, draft, save = () => {}, onDone, onCancel }) {
  const edit = !!start;
  const s = { scene: '', picks: {}, vitals: {}, fresh: [], asks: [], text: '', at: 0, ...structuredClone(draft ?? (start ? { scene: start.scene, picks: start.picks ?? {}, vitals: start.vitals ?? {} } : {})) };
  const keep = () => save(s), go = n => { s.at = Math.max(0, n); keep(); draw(); };
  const patient = () => { const p = { scene: s.scene, picks: s.picks, vitals: s.vitals, fresh: s.fresh }; return Object.fromEntries(Object.entries(p).filter(([, v]) => typeof v === 'string' || Object.keys(v).length)); };
  const steps = () => ['scene', ...fieldsFor(s.scene, s.picks), 'vitals', 'asks', 'review'];
  const set = (f, v) => { if (v === undefined || v === '' || Array.isArray(v) && !v.length) delete s.picks[f.id]; else s.picks[f.id] = v; if (s.picks.allergy !== '있음') delete s.picks.allergyTo; keep(); };
  let shown = '';
  const page = (title, body, foot, small) => { if (title !== shown) { settle(); shown = title; } foot[0]?.setAttribute('data-back', ''); show(root, el('div', { cls: 'page' }, el('div', { cls: 'top' }, el('h1', {}, title), small), body, el('div', { cls: 'foot' }, foot))); scrollTo(0, 0); };

  let sentEdit = false;
  const sendEdit = () => button('보내기', () => { if (sentEdit) return; sentEdit = true; onDone(patient()); }, 'go', { disabled: !changes(start, patient()).length && !s.fresh.length || !!checkVitals(s.vitals) });

  function draw() {
    if (edit) return menu(true);
    const all = steps(), step = all[Math.min(s.at, all.length - 1)], next = () => go(s.at + 1);
    const back = button('뒤로', () => (s.at ? go(s.at - 1) : onCancel())), jump = all.indexOf('asks');
    const quick = s.at && s.at < jump ? button('요청으로', () => go(jump)) : null;
    if (step === 'scene') return scene(next, back);
    if (step === 'vitals') return vitals(next, back, quick);
    if (step === 'asks') return asks(next, back);
    if (step === 'review') return review(back);
    return field(step, next, back, quick);
  }
  function scene(next, back) {
    page('어떤 상황인가요?', el('div', { cls: 'grid' }, SCENES.map(x => button(x.label, () => {
      if (x.id !== s.scene) { for (const f of sceneOf(s.scene)?.fields ?? []) delete s.picks[f.id]; s.scene = x.id; keep(); }
      next();
    }, '', { 'aria-pressed': String(x.id === s.scene) }))), [back]);
  }
  function field(f, next, back, quick) {
    const v = s.picks[f.id], again = () => field(f, next, back, quick), has = v !== undefined;
    const need = f.type === 'text' && !f.skip, on = button(has ? '다음' : '건너뛰기', next, has ? 'go' : '', { disabled: need && !has });
    let body;
    if (f.type === 'one') body = el('div', { cls: 'grid' }, f.options.map(o => button(o, () => { set(f, o); next(); }, '', { 'aria-pressed': String(o === v) })));
    if (f.type === 'many') body = el('div', { cls: 'grid' }, f.options.map(o => button(o, () => { const a = v ?? []; set(f, a.includes(o) ? a.filter(x => x !== o) : [...a, o]); again(); }, '', { 'aria-pressed': String((v ?? []).includes(o)) })));
    if (f.type === 'step') {
      const by = n => () => { const x = Math.min(f.max, Math.max(0, (v ?? 0) + n)); set(f, x || (f.zero ? 0 : undefined)); again(); };
      body = el('div', { cls: 'stack' }, el('div', { cls: 'step' }, button('−', by(-1), '', { 'aria-label': '1 줄이기' }), el('output', {}, has ? `${v}${f.unit}` : '–'), button('+', by(1), '', { 'aria-label': '1 늘리기' })),
        f.zero ? button('0회', () => { set(f, 0); again(); }) : el('div', { cls: 'grid' }, button('+5', by(5)), button('+10', by(10))));
    }
    if (f.type === 'time') {
      const ago = m => clock(Date.now() - m * 60e3);
      body = el('div', { cls: 'stack' }, has && el('p', { cls: 'big' }, `고른 시각: ${v}`), el('div', { cls: 'grid' },
        [['방금', 0], ['5분 전', 5], ['10분 전', 10], ['20분 전', 20], ['30분 전', 30], ['1시간 전', 60], ['2시간 전', 120], ['3시간 전', 180]].map(([t, m]) => button(t, () => { set(f, m < 60 ? ago(m) : `${ago(m)}쯤`); next(); })),
        ['3시간 넘음', '모름'].map(t => button(t, () => { set(f, t); next(); }))));
    }
    if (f.type === 'number') body = pad({ value: has ? v : '', max: 3, onChange: t => { set(f, t ? Number(t) : undefined); on.textContent = t ? '다음' : '건너뛰기'; on.classList.toggle('go', !!t); } });
    if (f.type === 'text') { const t = el('textarea', { maxlength: f.max ?? 200, value: v ?? '', 'aria-label': f.ask, oninput: () => { const any = !!t.value.trim(); set(f, t.value.trim()); on.disabled = need && !any; on.textContent = any || need ? '다음' : '건너뛰기'; on.classList.toggle('go', any); } }); body = t; }
    if (f.type === 'body') body = bodyMap(f, again, next, back, quick);
    page(f.ask, body, [back, on], quick);
  }
  function bodyMap(f, again) {
    const list = s.picks.parts ?? [];
    const pick = part => page(`${part}: 어떻게 다쳤나요?`, el('div', { cls: 'grid' }, KINDS.map(kind => button(kind, () => { if (!list.some(x => x.part === part && x.kind === kind)) set(f, [...list, { part, kind }]); again(); }))), [button('뒤로', again)]);
    return el('div', { cls: 'stack' }, list.map((x, i) => button(`${x.part} ${x.kind} ✕`, () => { set(f, list.filter((_, n) => n !== i)); again(); }, 'stop', { 'aria-label': `${x.part} ${x.kind} 빼기` })),
      figure(list.map(x => x.part), pick), el('p', { cls: 'dim' }, '그림이 작으면 아래 글자 버튼을 누르세요. 뒷면도 아래에 있습니다.'),
      el('div', { cls: 'grid' }, [...FRONT, ...BACK].map(p => button(p, () => pick(p)))));
  }
  function vitals(next, back, quick) {
    const grid = () => {
      const bad = checkVitals(s.vitals), any = Object.keys(s.vitals).length;
      page('활력징후', el('div', { cls: 'stack' }, bad && el('p', { cls: 'note', role: 'alert' }, bad), el('div', { cls: 'grid' }, VITALS.map(x => {
        const v = s.vitals[x.id]; return button([el('small', {}, x.label), v === undefined ? '누르기' : typeof v === 'number' ? `${v}${x.unit ?? ''}` : v], () => one(x), 'row', { 'aria-pressed': String(v !== undefined) });
      }))), edit ? [back, sendEdit()] : [back, button(any ? '다음' : '건너뛰기', next, any ? 'go' : '', { disabled: !!bad })], quick);
    };
    const one = x => {
      const put = v => { if (v === undefined) { delete s.vitals[x.id]; s.fresh = s.fresh.filter(k => k !== x.id); } else { s.vitals[x.id] = v; if (!s.fresh.includes(x.id)) s.fresh.push(x.id); } keep(); };
      const onward = () => { const rest = VITALS.slice(VITALS.indexOf(x) + 1).find(y => !s.fresh.includes(y.id) && !(y.id === 'dbp' && s.vitals.sbp === NOT_TAKEN)); if (rest) one(rest); else grid(); };
      const lost = button(NOT_TAKEN, () => { put(NOT_TAKEN); onward(); }), list = button('목록', grid);
      if (x.type === 'one') return page(x.label, el('div', { cls: 'grid' }, x.options.map(o => button(o, () => { put(o); onward(); }, '', { 'aria-pressed': String(s.vitals[x.id] === o) }))), [list, lost]);
      let text = ''; const old = s.vitals[x.id], ok = button('다음', () => { put(Number(text)); onward(); }, 'go');
      page(x.label, el('div', { cls: 'stack' }, old !== undefined && el('p', { cls: 'dim' }, `지금 값: ${old}`), pad({ dot: x.dot, unit: x.unit, max: x.dot ? 4 : 3, onChange: t => { text = t; ok.disabled = !/^\d+(\.\d+)?$/.test(t); } })), [list, lost, ok]);
    };
    grid();
  }
  function asks(next, back) {
    const on = button('다음', next, 'go', { disabled: !s.asks.length });
    const t = el('textarea', { maxlength: 200, value: s.text, placeholder: '없으면 비워 두세요', oninput: () => { s.text = t.value; keep(); } });
    page('의사에게 무엇을 물을까요?', el('div', { cls: 'stack' }, Object.entries(ASKS).map(([id, label]) => button(label, () => { s.asks = s.asks.includes(id) ? s.asks.filter(x => x !== id) : [...s.asks, id]; keep(); asks(next, back); }, '', { 'aria-pressed': String(s.asks.includes(id)) })),
      el('label', {}, '더 할 말 (안 적어도 됩니다)', t), el('p', { cls: 'dim' }, '환자 이름과 연락처는 적지 마세요.')), [back, on]);
  }
  function review(back) {
    let sent = false;
    page('이대로 보낼까요?', el('div', { cls: 'stack' }, checkVitals(s.vitals) && el('p', { cls: 'note' }, checkVitals(s.vitals)), el('p', { cls: 'big' }, sentence(unit, patient())), el('p', {}, `요청: ${s.asks.map(a => ASKS[a]).join(', ')}`), s.text.trim() && el('p', {}, s.text.trim()), button('고치기', () => menu(false))),
      [back, button('의료지도 요청', e => { if (sent) return; sent = true; e.currentTarget.disabled = true; onDone(patient(), { asks: s.asks, ...(s.text.trim() ? { text: s.text.trim() } : {}) }); }, 'go', { disabled: !!checkVitals(s.vitals) })]);
  }
  // 칸마다 지금 값을 보여 주고, 누른 칸만 고친다.
  function menu(isEdit) {
    const again = () => menu(isEdit), back = button('목록', again), fields = fieldsFor(s.scene, s.picks);
    const row = (label, value, f) => button([el('small', {}, label), value || '안 고름'], f, 'row');
    const diff = isEdit ? changes(start, patient()) : [], bad = checkVitals(s.vitals);
    page(isEdit ? '상태 바꾸기' : '고치기', el('div', { cls: 'stack' }, bad && el('p', { cls: 'note' }, bad), diff.length ? el('p', { cls: 'note' }, diff.join(', ')) : null,
      row('활력징후', vitalParts(s.vitals).map(([l, v]) => `${l} ${v}`).join(' · '), () => vitals(again, back)), row('상황', sceneOf(s.scene)?.label, () => scene(again, back)),
      fields.map(f => row(f.label, s.picks[f.id] === undefined ? '' : say({ ...f, named: false, label: '' }, s.picks[f.id]).trim(), () => field(f, again, back)))),
    isEdit ? [button('그만두기', onCancel), sendEdit()]
      : [button('다 고쳤음', () => go(steps().length - 1), 'go', { disabled: !!bad })]);
  }
  draw();
}
