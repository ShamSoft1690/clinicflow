const CACHE = "clenqi-shell-v7";
const SHELL = [
  "/", "/index.html", "/manifest.webmanifest",
  "/icons/clenqi-180.png", "/icons/clenqi-192.png", "/icons/clenqi-512.png",
  "/branding/clenqi-icon.png", "/branding/clenqi-logo.png",
  "/supabase.js", "/native-push.js"
];
self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});
self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => (k.startsWith("clinicflow-shell-") || k.startsWith("clenqi-shell-")) && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  const url = new URL(req.url);
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).then(async res => {
        if (res.ok) {
          const copy = res.clone();
          await caches.open(CACHE).then(cache => cache.put("/index.html", copy));
        }
        return res;
      }).catch(async () => (await caches.match("/index.html")) || (await caches.match("/")))
    );
    return;
  }
  if (SHELL.includes(url.pathname)) {
    event.respondWith(
      caches.match(req).then(cached => cached || fetch(req).then(async res => {
        if (res.ok) {
          const copy = res.clone();
          await caches.open(CACHE).then(cache => cache.put(req, copy));
        }
        return res;
      }))
    );
  }
});
self.addEventListener("push", event => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (_) {
    try { data = { body: event.data ? event.data.text() : "" }; } catch (_) {}
  }
  const title = data.title || "CLENQI";
  const options = {
    body: data.body || "You have a clinic notification.",
    icon: data.icon || "/icons/clenqi-192.png",
    badge: data.badge || "/icons/clenqi-192.png",
    data: { url: data.url || data.link || "/" },
    tag: data.tag || "clinicflow-notification"
  };
  event.waitUntil(self.registration.showNotification(title, options));
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const target = new URL(event.notification.data && event.notification.data.url || "/", self.location.origin);
  if (target.origin !== self.location.origin) return;
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    for (const client of list) {
      if ("focus" in client) {
        if (target.href !== new URL("/", self.location.origin).href && "navigate" in client) client.navigate(target.href);
        return client.focus();
      }
    }
    return self.clients.openWindow(target.href);
  }));
});
