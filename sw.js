/* Guarda as telas do aplicativo para abrir rápido. Os dados sempre vêm do servidor. */
const VERSAO = 'melhor-amigo-v12';
const BASE = ['./', 'index.html', 'app.js', 'core.js', 'db.js', 'manifest.webmanifest', 'icones/icone-192.png', 'icones/icone-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSAO).then(c => c.addAll(BASE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSAO).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET') return;
  if (u.hostname.endsWith('supabase.co')) return; // dados e login: nunca do cache
  const biblioteca = /(^|\.)(cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|fonts\.gstatic\.com|fonts\.googleapis\.com)$/.test(u.hostname);
  if (biblioteca) { e.respondWith(caches.match(r).then(c => c || fetch(r).then(res => { const cp = res.clone(); caches.open(VERSAO).then(x => x.put(r, cp)); return res; }))); return; }
  if (u.origin !== location.origin) return;
  // telas do app: tenta a versão nova primeiro, usa a guardada se estiver sem internet
  e.respondWith(fetch(r).then(res => { const cp = res.clone(); caches.open(VERSAO).then(x => x.put(r, cp)); return res; }).catch(() => caches.match(r).then(c => c || caches.match('index.html'))));
});
