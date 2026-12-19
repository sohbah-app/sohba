/* صحبة: عامل الخدمة. يجعل التطبيق يعمل بلا إنترنت بعد أول فتح.
   - القشرة (index وmanifest والأيقونات): تُخزَّن عند التثبيت وتُحدَّث بهدوء في الخلفية.
   - صفحات المصحف والأصوات: تُخزَّن عند أول استخدام (لا تُحمَّل كلها دفعة واحدة).
   VERSION يُستبدل عند كل بناء، فيتجدد التخزين عند صدور نسخة جديدة. */
const VERSION = '202612191728-2c180e0e';
const SHELL = 'qurra-shell-' + VERSION, MEDIA = 'qurra-media-v1';
const SHELL_FILES = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('qurra-shell-') && k !== SHELL).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) { /* الخطوط من Google: تُخزَّن لتبقى بعد انقطاع النت */
    e.respondWith(caches.open(MEDIA).then(async (c) => { const hit = await c.match(r); const net = fetch(r).then((res) => { if (res.ok || res.type === 'opaque') c.put(r, res.clone()); return res; }).catch(() => hit); return hit || net; }));
    return;
  }
  if (u.origin !== location.origin) return;
  if (/\/assets\/(mushaf|adhan|tone|tv)\//.test(u.pathname)) {
    /* وسائط: من التخزين أولًا، وإلا من الشبكة ثم تُخزَّن. ملفات الصوت تُطلب بمدى (Range) فلا تُخزَّن جزئيًا. */
    e.respondWith(caches.open(MEDIA).then(async (c) => {
      const hit = await c.match(r.url); if (hit) return hit;
      const res = await fetch(r); if (res.ok && res.status === 200) c.put(r.url, res.clone()); return res;
    }));
    return;
  }
  /* القشرة: من التخزين فورًا ثم تحديث في الخلفية (stale-while-revalidate)، وعند الفشل نرجع للصفحة المخزّنة. */
  e.respondWith(caches.open(SHELL).then(async (c) => {
    const hit = await c.match(r, { ignoreSearch: true });
    const net = fetch(r).then((res) => { if (res.ok) c.put(r, res.clone()); return res; }).catch(() => hit || c.match('./index.html'));
    return hit || net;
  }));
});
