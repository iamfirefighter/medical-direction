// 화면 조각 만들기. 글은 언제나 textContent로만 들어가므로 누가 무엇을 적어도 글자 그대로 보인다.
export function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'value' || k === 'disabled' || k === 'src' || k === 'textContent') e[k] = v; else e.setAttribute(k === 'cls' ? 'class' : k, v === true ? '' : v);
  }
  e.append(...kids.flat(Infinity).filter(x => x !== null && x !== undefined && x !== false && x !== '').map(x => x instanceof Node ? x : String(x)));
  return e;
}
export const button = (text, onclick, cls = '', props = {}) => el('button', { type: 'button', onclick, cls, ...props }, text);
export const show = (root, ...kids) => { root.replaceChildren(...kids.flat(Infinity).filter(Boolean)); };
// 화면이 막 바뀌었을 때는 잠깐 누름을 받지 않는다. 두 번 누르거나 흔들려서 다음 화면의 버튼까지 눌리는 것을 막는다.
let quiet = 0;
export const settle = (ms = 400) => { quiet = Math.max(quiet, performance.now() + ms); };
export const guardTaps = () => document.addEventListener('click', e => { if (e.isTrusted && performance.now() < quiet && e.target.closest?.('button, a, [data-part]')) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
// 숫자판. 흔들려도 누르게 크게, 휴대폰 자판을 쓰지 않는다.
export function pad({ value = '', dot = false, max = 5, unit = '', onChange = () => {} }) {
  let text = String(value); const out = el('output', { cls: 'num', 'aria-live': 'polite' });
  const draw = () => { out.textContent = text ? text + (unit && ` ${unit}`) : '–'; onChange(text); };
  const key = k => { if (k === '지움') text = text.slice(0, -1); else if (k === '.' ? text && !text.includes('.') : text.length < max) text += k; draw(); };
  const box = el('div', { cls: 'pad' }, out, ['1', '2', '3', '4', '5', '6', '7', '8', '9', dot ? '.' : null, '0', '지움'].map(k => k ? button(k, () => key(k), 'key') : el('span')));
  draw(); return box;
}
