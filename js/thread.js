// 방 내용에서 화면에 보일 것을 계산한다. 시각은 서버가 적은 때(ts)에서 늦게 올라간 만큼(late, 초)을 뺀 '누른 시각'이다.
export const when = e => e.ts - (e.late ?? 0) * 1000;
const rows = (o, type) => Object.entries(o ?? {}).map(([id, v]) => ({ ...v, id, type }));
const order = (a, b) => when(a) - when(b) || (a.id < b.id ? -1 : 1);

export const patients = state => rows(state?.patient, 'patient').sort(order);
export const latestPatient = state => patients(state).at(-1) ?? null;
export const timeline = state => [...rows(state?.patient, 'patient'), ...rows(state?.log, 'item'), ...rows(state?.final, 'final')].sort(order);

// 값마다 언제 잰 것인지. 상태를 고칠 때 새로 재지 않은 값은 예전 시각이 남는다.
export function vitalTimes(state) {
  const out = {}, last = latestPatient(state)?.vitals ?? {};
  for (const p of patients(state)) for (const k of p.fresh ?? []) out[k] = when(p);
  return Object.fromEntries(Object.entries(out).filter(([k]) => k in last));
}

// 끊긴 사이 투여했는데 의사의 취소가 먼저 올라간 경우. [투여함]은 실제로 투여했다는 뜻이므로 따로 올려 꼭 남긴다.
export const lostGiven = (job, result) => job.type === 'final' && job.body?.kind === 'given' && result && !result.won
  ? { id: `${job.id}s`, room: job.room, type: 'item', pressedAt: job.pressedAt, body: { by: 'crew', kind: 'gave', re: job.target } } : null;
const gaveOf = (state, pending) => new Set([...Object.values(state?.log ?? {}), ...pending.filter(j => j.type === 'item').map(j => j.body)].filter(i => i?.kind === 'gave').map(i => i.re));
export const acked = (state, id) => Object.values(state?.log ?? {}).some(i => i.kind === 'ack' && i.re === id);
// pending: 아직 못 올린 것. 누른 투여가 못 올라갔으면 그 사이 취소됐는지 알 수 없다(unsure).
export function orders(state, pending = []) {
  return rows(state?.log, 'item').filter(i => i.kind === 'drug').sort(order).map(o => {
    const end = state.final?.[o.id];
    const saved = end ? (end.kind === 'given' ? 'given' : 'cancelled') : '';
    const unsure = pending.some(j => j.type === 'final' && j.target === o.id);
    const known = acked(state, o.id) || pending.some(j => j.type === 'item' && j.body?.kind === 'ack' && j.body.re === o.id);
    const gave = saved === 'cancelled' && gaveOf(state, pending).has(o.id);
    return { ...o, state: gave ? 'gave' : saved || (unsure ? 'unsure' : known ? 'acked' : 'new') };
  });
}
// 대원이 [했음]을 누를 수 있는 의사 글: 확인했고, 아직 했다고 하지 않은 것.
export const doable = (state, pending, id) => state?.log?.[id]?.kind === 'reply' && !state.final?.[id]
  && !pending.some(j => j.type === 'final' && j.target === id) && (acked(state, id) || pending.some(j => j.type === 'item' && j.body?.kind === 'ack' && j.body.re === id));
// 이 글 뒤에 온 의사 글. 있으면 앞의 지시는 바뀌었을 수 있다.
export const laterReplies = (state, id) => { const all = rows(state?.log, 'item').filter(i => i.kind === 'reply').sort(order), i = all.findIndex(x => x.id === id); return i < 0 ? [] : all.slice(i + 1); };
export const answered = (state, id) => Object.values(state?.log ?? {}).some(i => i.by === 'crew' && i.kind === 'say' && i.re === id);
export const crewNews = state => timeline(state).filter(e => e.type !== 'item' || e.by === 'crew' && e.kind !== 'ack');
export const doctorSeen = state => !!state?.seen?.doctor;
// 의사가 화면 앞에 있나. 대화를 띄워 둔 채 자리를 비울 수 있으므로, 새 소식이 온 뒤에 화면을 만져야 본 것으로 친다.
export function attention(doctor) { let here = true; return { news() { if (doctor) here = false; }, touch() { const back = !here; here = true; return back; }, here: () => here }; }
export const needNudge = ({ unseenSince, now }) => unseenSince !== null && now - unseenSince >= 60000;

// 아직 못 올린 것을 누른 시각에 '보내는 중'으로 넣은 모양.
export function withPending(state, pending) {
  const out = { ...state, log: { ...state?.log }, patient: { ...state?.patient }, final: { ...state?.final } };
  const last = latestPatient(state); let newest = last ? when(last) : 0;
  for (const j of pending) {
    const to = { item: out.log, patient: out.patient, final: out.final }[j.type], id = j.type === 'final' ? j.target : j.id;
    if (!to || to[id]) continue;
    // 누른 시각을 쓴다. 다만 환자 상태는 휴대폰 시계가 느려도 가장 새것이어야 한다.
    const ts = j.type === 'patient' ? newest = Math.max(j.pressedAt, newest + 1) : j.pressedAt;
    to[id] = { ...j.body, late: 0, ts, pending: true };
  }
  return out;
}
// 대원이 [확인했음]을 눌러야 하는 의사의 답. 확인 전에 취소된 허락은 취소만 알린다.
export function waiting(state, pending = []) {
  const done = new Set([...Object.values(state?.log ?? {}), ...pending.filter(j => j.type === 'item').map(j => j.body)].filter(i => i?.kind === 'ack').map(i => i.re));
  const items = rows(state?.log, 'item').filter(i => i.by === 'doctor' && state.final?.[i.id]?.kind !== 'cancel').map(i => ({ ...i, re: i.id }));
  const gave = gaveOf(state, pending);
  const cut = rows(state?.final, 'final').filter(f => f.kind === 'cancel').map(f => gave.has(f.id) ? { ...f, type: 'gave', re: `gave:${f.id}` } : { ...f, re: `cancel:${f.id}` });
  return [...items, ...cut].filter(x => !done.has(x.re)).sort(order);
}
export function unseenByDoctor(state) {
  const at = state?.seen?.doctor?.ts ?? 0;
  return [...rows(state?.patient), ...rows(state?.log).filter(i => i.by === 'crew' && i.kind !== 'ack')].some(e => e.ts > at);
}
