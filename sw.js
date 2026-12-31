// 앱 파일만 휴대폰에 둔다. 환자 내용(/db, 저장소)은 절대 저장하지 않는다.
// 저장본을 먼저 열어 신호가 약해도 바로 뜬다. 새 판은 뒤에서 통째로 받아 다음에 열 때 바뀐다(옛 파일과 섞이지 않는다).
// 파일을 고치면 `node 판올리기.mjs`로 번호를 바꾼다. 안 바꾸면 시험이 실패한다.
const APP = 'air-app-d49606653b';
const SHELL = ['./', 'index.html', 'site.webmanifest', 'css/app.css', 'icons/icon-32.png', 'icons/icon-192.png', 'icons/apple-180.png',
  ...['answer', 'app', 'bell', 'choices', 'compose', 'config', 'desk', 'dom', 'link', 'outbox', 'photo', 'record', 'sentence', 'store', 'talk', 'thread'].map(f => `js/${f}.js`)];
self.addEventListener('install', e => e.waitUntil(caches.open(APP).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('air-app-') && k !== APP).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), at = new URL('./', self.location).pathname, name = u.pathname.slice(at.length) || './';
  if (e.request.method !== 'GET' || u.origin !== self.location.origin || !u.pathname.startsWith(at) || !SHELL.includes(name)) return;
  e.respondWith(caches.open(APP).then(c => c.match(name)).then(r => r ?? fetch(e.request)));
});
