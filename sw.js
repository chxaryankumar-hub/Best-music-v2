const CACHE_NAME = "pulsestream-v2";
const ASSETS = ["./", "./index.html", "./app.js", "./manifest.json"];

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(clients.claim());
});

self.addEventListener("fetch", (e) => {
  if (e.request.url.includes("http") && !e.request.url.includes("api") && !e.request.url.includes("saavn") && !e.request.url.includes("audius")) {
    e.respondWith(caches.match(e.request).then((res) => res || fetch(e.request)));
  }
});
