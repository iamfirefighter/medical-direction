// 사진 줄이기: 긴 쪽 1280px, 300KB 이하 JPEG. 다시 그리므로 찍은 곳 같은 숨은 정보도 빠진다.
export function fitSize(w, h, max = 1280) { const k = Math.min(1, max / Math.max(w, h)); return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) }; }
const LIMIT = Math.floor(300 * 1024 * 4 / 3);
export async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode();
    for (let max = 1280; max >= 320; max /= 2) {
      const { w, h } = fitSize(img.naturalWidth, img.naturalHeight, max), c = document.createElement('canvas');
      c.width = w; c.height = h; c.getContext('2d').drawImage(img, 0, 0, w, h);
      for (const q of [.8, .6, .4]) { const s = c.toDataURL('image/jpeg', q); if (s.length <= LIMIT) return s; }
    }
    throw new Error('사진이 너무 큽니다');
  } finally { URL.revokeObjectURL(url); }
}
