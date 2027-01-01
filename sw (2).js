// غيّر الرقم عند رفع نسخة جديدة من التطبيق
const CACHE = "quran-words-v8.7.2-4";
const FILES = ["./", "index.html", "manifest.webmanifest", "icon-192.png", "icon-512.png"];
// الصوت في مخزن مستقل حتى لا يُحذف عند تحديث التطبيق، وصلاحيته 7 أيام حسب شروط المصدر
const AUDIO = "qw-audio-1";
const TTL = 7 * 24 * 60 * 60 * 1000;
const isAudio = u => ["everyayah.com", "audio.qurancdn.com", "verses.quran.com"].includes(u.hostname) && u.pathname.endsWith(".mp3");
const isTiming = u => u.hostname === "api.quran.com" && u.pathname.startsWith("/api/v4/recitations/");

async function saved(request) {
  const url = request.url;
  let cache, res;
  try {
    cache = await caches.open(AUDIO);
    res = await cache.match(url);
    if (res && Date.now() - Number(res.headers.get("x-saved")) > TTL) { await cache.delete(url); res = null; }
  } catch (err) {}
  if (!res) {
    let net;
    try { net = await fetch(url, {mode: "cors", credentials: "omit"}); } catch (err) { return fetch(request); }
    if (net.status !== 200) return net;
    const body = await net.arrayBuffer();
    const headers = {"Content-Type": net.headers.get("Content-Type") || "audio/mpeg", "x-saved": String(Date.now())};
    res = new Response(body, {headers});
    try { await cache.put(url, res.clone()); } catch (err) {}
  }
  // مشغّل الصوت يطلب أحياناً جزءاً من الملف فقط
  const m = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") || "");
  if (!m || (!m[1] && !m[2])) return res;
  const buf = await res.arrayBuffer(), size = buf.byteLength;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start > end) return new Response(null, {status: 416, headers: {"Content-Range": `bytes */${size}`}});
  return new Response(buf.slice(start, end + 1), {status: 206, headers: {
    "Content-Type": res.headers.get("Content-Type"), "Accept-Ranges": "bytes",
    "Content-Length": String(end - start + 1), "Content-Range": `bytes ${start}-${end}/${size}`}});
}

self.addEventListener("install", e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, {cache: "reload"})))).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("quran-words-") && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  if (isAudio(u) || isTiming(u)) return e.respondWith(saved(e.request));
  if (u.origin !== location.origin) return;
  e.respondWith(caches.match(e.request, {ignoreSearch: true}).then(r => r || fetch(e.request)));
});
