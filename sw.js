/* صحبة: عامل الخدمة. يجعل التطبيق يعمل بلا إنترنت بعد أول فتح.
   - القشرة (index وmanifest والأيقونات): تُخزَّن عند التثبيت وتُحدَّث بهدوء في الخلفية.
   - صفحات المصحف والأصوات: تُخزَّن عند أول استخدام (لا تُحمَّل كلها دفعة واحدة).
   VERSION يُستبدل عند كل بناء، فيتجدد التخزين عند صدور نسخة جديدة. */
const VERSION = '202701020625-51a15dd9';
const SHELL = 'qurra-shell-' + VERSION, MEDIA = 'qurra-media-v1';
/* 207: ملفات تغيّر محتواها بنفس الاسم تُحذف من التخزين القديم مرة واحدة */
const STALE_MEDIA = ['/assets/tone/fajr.mp3', '/assets/tone/qiyam.mp3', '/assets/tone/birds.mp3', '/assets/adhan/a458122.mp3', '/assets/adhan/a673506.mp3']; /* 214: رُفع علوّها */
const SHELL_FILES = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('qurra-shell-') && k !== SHELL).map((k) => caches.delete(k)))).then(() => caches.open(MEDIA)).then(async (c) => { if (await c.match('./stale-214')) return; for (const q of await c.keys()) if (STALE_MEDIA.some((f) => q.url.endsWith(f))) await c.delete(q); await c.put('./stale-214', new Response('1')); }).then(() => self.clients.claim()));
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

/* رنّة الأصحاب على الويب (تحديث 194): كل رسالة تُظهر إشعارًا، ونحفظ آخر رنّة لتعرضها الصفحة */
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data.json(); } catch (x) { /* بلا حمولة */ }
  const kind = d.kind === 'qiyam' ? 'qiyam' : 'fajr', ring = { t: 'ring', kind, from: String(d.from || 'صاحبك').slice(0, 40), test: !!d.test, ts: Date.now() };
  e.waitUntil((async () => {
    let en = false; try { const r = await (await caches.open('sohba-ring')).match('./sohba-lang'); en = !!r && (await r.text()) === 'en'; } catch (x) { /* العربية */ }
    const from = d.from ? ring.from : (en ? 'Your friend' : ring.from);
    const title = d.test ? (en ? '🔔 Sohba test ring' : '🔔 تجربة رنّة صحبة') : '🔔 ' + from + (en ? ' is ringing you' : ' بيرنّ عليك');
    const body = en ? (kind === 'qiyam' ? 'Get up for the night prayer' : 'Get up for Fajr') + ' · tap to open Sohba' : (kind === 'qiyam' ? 'قم لقيام الليل' : 'قم لصلاة الفجر') + ' · المس لفتح صحبة';
    await self.registration.showNotification(title, { body, tag: 'ring-' + (d.id || 0) + '-' + (d.i || 0), icon: './icons/icon-192.png', lang: en ? 'en' : 'ar', dir: en ? 'ltr' : 'rtl', data: ring });
    if (!d.i) {
      const c = await caches.open('sohba-ring'); await c.put('./last-ring', new Response(JSON.stringify(ring)));
      (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).forEach((w) => w.postMessage(ring));
    }
  })());
});
self.addEventListener('notificationclick', (e) => {
  const ring = e.notification.data; e.notification.close();
  e.waitUntil((async () => {
    (await self.registration.getNotifications()).forEach((n) => { if (String(n.tag).indexOf('ring-') === 0) n.close(); });
    const cs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (cs.length) { await cs[0].focus().catch(() => {}); if (ring) cs[0].postMessage(ring); return; }
    await self.clients.openWindow('./?src=ring');
  })());
});
