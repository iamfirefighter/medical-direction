// 의사 답을 화면 전체로 보여 준다. 그 환자 화면(talk.js)과 다른 화면(app.js)이 같이 쓴다. 답하거나 확인을 눌러야 닫힌다.
import { el, button, settle } from './dom.js';
import { whoOf, clock, bodyOf } from './record.js';
import { when, laterReplies } from './thread.js';
// w: 보여 줄 의사 글 · about: 어느 환자인지(다른 화면에서 뜰 때) · onDone(답): 답은 '예'·'아니요'·'모름', 확인만 했으면 없음
export function answerBox({ state, w, tag, about = null, onDone }) {
  settle(800); let used = false, all = false;
  const done = t => { if (used) return; used = true; onDone(t); };
  const asks = el('div', w.kind === 'reply' ? { cls: 'three' } : {}, w.kind === 'reply' && ['예', '아니요', '모름'].map(t => button(t, () => done(t))));
  const ok = button('확인했음', () => { if (all) return done(); read.scrollTop += Math.max(60, read.clientHeight - 60); look(); });
  const read = el('div', { cls: 'read stack' }, el('p', { cls: `big ${bodyOf(w).length > 60 ? 'long' : ''}` }, bodyOf(w)), el('p', { cls: 'dim' }, `${whoOf(w)} · ${clock(when(w))}`), laterReplies(state, w.id).length > 0 && el('p', { cls: 'note' }, '바로 뒤에 새 글이 더 있습니다. 이어서 확인하세요.'));
  const box = el('div', { cls: 'sheet alert', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': '의사 답' }, el('div', { cls: 'page' }, el('div', { cls: 'top' }, el('h1', {}, '의사 답'), tag), about, read, el('div', { cls: 'foot' }, asks, ok)));
  // 긴 글은 끝까지 내려 봐야 답하거나 확인할 수 있다.
  const look = () => { if (!all && read.scrollTop + read.clientHeight >= read.scrollHeight - 4) { if (ok.textContent !== '확인했음') settle(); all = true; } ok.textContent = all ? '확인했음' : '아래 글 더 보기 ↓'; for (const b of asks.children) b.disabled = !all; };
  read.addEventListener('scroll', look); new ResizeObserver(look).observe(read);      // 휴대폰을 돌려 글이 다 보이게 되었을 때도 버튼이 풀린다
  document.body.append(box); look(); ok.focus({ preventScroll: true });
  return box;
}
