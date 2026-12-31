// 화면과 기록에 쓰는 글. 투여·취소·확인은 무엇에 대한 것인지까지 적는다.
import { ASKS } from './choices.js';
import { sentence, changes } from './sentence.js';
import { timeline, patients, when, asked } from './thread.js';
const two = n => String(n).padStart(2, '0');
export const clock = ts => { const d = new Date(ts); return `${two(d.getHours())}:${two(d.getMinutes())}`; };
export const drugText = d => `${d.drug} ${d.dose}${d.unit} ${d.route}`;
export const careText = c => [...(c.acts ?? []).map(a => [a.what, a.amount].filter(Boolean).join(' ')), c.text].filter(Boolean).join(', ');
export const bodyOf = i => i?.kind === 'drug' ? drugText(i) : i?.kind === 'care' ? careText(i) : i?.text ?? '';
export const whoOf = e => (e.by === 'doctor' ? ['의사', e.name].filter(Boolean).join(' ') : '대원');

// [제목, 내용]. 첫 환자 상태는 맨 위 문장으로 나오므로 null.
export function entryText(state, e) {
  if (e.type === 'patient') {
    const all = patients(state), i = all.findIndex(p => p.id === e.id);
    return i > 0 ? ['환자 상태 바뀜', changes(all[i - 1], e).join(', ') || '바뀐 값 없음'] : null;
  }
  if (e.type === 'final') return [e.kind !== 'given' ? '허락 취소' : state.log?.[e.id]?.kind === 'reply' ? '했음' : '투여함', bodyOf(state.log?.[e.id])];
  if (e.kind === 'request') return ['요청', [(e.asks ?? []).map(a => ASKS[a]).join(', '), e.text].filter(Boolean).join(' - ')];
  if (e.kind === 'photo') return ['사진 1장(기록에는 없음)', ''];
  if (e.kind === 'ack' && e.re?.startsWith('cancel:')) return ['취소 확인했음', bodyOf(state.log?.[e.re.slice(7)])];
  if (e.kind === 'ack' && e.re?.startsWith('gave:')) return ['취소된 약을 투여한 것 확인했음', bodyOf(state.log?.[e.re.slice(5)])];
  if (e.kind === 'gave') return ['이미 투여함(취소가 먼저 올라감)', bodyOf(state.log?.[e.re])];
  if (e.kind === 'ack') return ['확인했음', bodyOf(state.log?.[e.re])];
  if (e.kind === 'say' && e.re) return ['답', `${e.text} (${bodyOf(state.log?.[e.re])})`];
  return [{ reply: '답', drug: '허락', care: '처치 지시', no: '안 됨', more: '질문', say: '말' }[e.kind] ?? '', bodyOf(e)];
}
export function recordText(state) {
  const d = new Date(asked(state).at), first = patients(state)[0];
  const lines = timeline(state).map(e => { const t = entryText(state, e); return t && `${clock(when(e))} ${whoOf({ ...e, by: e.type === 'patient' ? 'crew' : e.by })} ${t[0]}${t[1] ? `: ${t[1]}` : ''}${e.pending ? ' (아직 못 올림)' : ''}`; });
  return [`항공 의료지도 기록 ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`, first && sentence(state.unit, first), '', ...lines].filter(x => x !== null && x !== undefined && x !== false).join('\n');
}
