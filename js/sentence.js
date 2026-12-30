// 고른 것을 문장으로. 안 고른 것은 넣지 않고 '못 잼'은 그대로 적는다.
import { SCENES, COMMON, VITALS, NOT_TAKEN } from './choices.js';
const has = v => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length);
export const sceneOf = id => SCENES.find(s => s.id === id);
// 물을 것들. onlyIf가 있으면 앞에서 그렇게 골랐을 때만 묻는다.
export const fieldsFor = (id, picks = {}) => [...(sceneOf(id)?.fields ?? []), ...COMMON].filter(f => !f.onlyIf || picks[f.onlyIf[0]] === f.onlyIf[1]);

// 활력징후를 [이름표, 값]으로. 혈압은 위아래를 한 덩어리로 본다.
export function vitalParts(v = {}) {
  const out = [];
  for (const { id, label, unit = '' } of VITALS) {
    if (id === 'dbp') continue;
    if (id === 'sbp') {
      if (!has(v.sbp) && !has(v.dbp)) continue;
      const lost = v.sbp === NOT_TAKEN || v.dbp === NOT_TAKEN && !has(v.sbp);
      out.push(['혈압', lost ? NOT_TAKEN : `${has(v.sbp) ? v.sbp : '?'}/${has(v.dbp) && v.dbp !== NOT_TAKEN ? v.dbp : '?'}`, ['sbp', 'dbp']]);
    } else if (has(v[id])) out.push([label, typeof v[id] === 'number' ? `${v[id]}${unit}` : v[id], [id]]);
  }
  return out;
}
export const vitalsLine = v => vitalParts(v).map(([l, x]) => `${l} ${x}`).join(' · ');

export function say(f, v) {
  if (!has(v)) return '';
  if (f.type === 'body') return v.map(x => `${x.part} ${x.kind}`).join(', ');
  if (f.type === 'many') return v.join(', ');
  if (f.type === 'text') return f.named ? `${f.label} ${v}`.trim() : v;
  if (f.type === 'one' && !f.named) return v;
  return `${f.label} ${v}${typeof v === 'number' ? f.unit ?? '' : ''}`;
}
function lead(scene, k) {
  if (scene?.id === 'etc') return k.memo ?? '';
  if (scene?.id !== 'fall') return scene?.label ?? '';
  // 고르지 않은 활동이나 추락을 지어내지 않는다.
  const act = k.act === '기타' ? '' : k.act ?? '', high = k.height > 0 ? `약 ${k.height}m 추락` : '';
  if (act === '교통사고') return [act, high].filter(Boolean).join(' ');
  return [act, high || '외상'].filter(Boolean).join(' ');
}
export const sentence = (unit, p) => `${unit}입니다. ${plain(p)}`;
export function plain({ scene: id, picks: k = {}, vitals = {} }) {
  const scene = sceneOf(id), used = ['act', 'height', 'parts', 'memo'];
  const who = [k.age, k.sex].filter(x => has(x) && x !== '모름').join(' ');
  const rest = [...(scene?.fields ?? []).filter(f => !used.includes(f.id)), COMMON.find(f => f.id === 'allergy')];
  const vit = vitalParts(vitals);
  const parts = [who, lead(scene, k), has(k.parts) && say({ type: 'body' }, k.parts), ...vit.filter(x => x[0] === '의식').map(x => `의식 ${x[1]}`),
    ...rest.map(f => say(f, k[f.id]) + (f.id === 'allergy' && k.allergyTo ? `(${k.allergyTo})` : '')), ...vit.filter(x => x[0] !== '의식').map(x => `${x[0]} ${x[1]}`)];
  return `${parts.filter(Boolean).join(', ')}.`;
}

export function changes(a = {}, b = {}) {
  const out = [], one = (x, y, label = '') => { if (x !== y) out.push(x && y ? `${label}${x} → ${y}` : y ? `${label}${y} (새로)` : `${label}${x} (지움)`); };
  if (a.scene !== b.scene) one(sceneOf(a.scene)?.label, sceneOf(b.scene)?.label);
  const fields = new Map([...(sceneOf(a.scene)?.fields ?? []), ...(sceneOf(b.scene)?.fields ?? []), ...COMMON].map(f => [f.id, f]));
  for (const f of fields.values()) one(say(f, a.picks?.[f.id]), say(f, b.picks?.[f.id]));
  const va = new Map(vitalParts(a.vitals)), vb = new Map(vitalParts(b.vitals));
  for (const l of new Set(VITALS.map(v => v.id === 'sbp' ? '혈압' : v.label))) one(va.get(l), vb.get(l), `${l} `);
  return out;
}
export function checkVitals(v = {}) {
  for (const { id, label, lo, hi } of VITALS) if (typeof v[id] === 'number' && (v[id] < lo || v[id] > hi)) return `${label} 값을 확인해 주세요`;
  if (typeof v.sbp === 'number' && typeof v.dbp === 'number' && v.dbp >= v.sbp && v.sbp > 0) return '혈압의 위아래 값을 확인해 주세요';
  return '';
}
