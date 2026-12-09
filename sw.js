const CACHE = "clenqi-shell-v8";
const SHELL = [
  "/", "/index.html", "/manifest.webmanifest",
  "/icons/clenqi-favicon.svg",
  "/icons/clenqi-180.png", "/icons/clenqi-192.png", "/icons/clenqi-512.png",
  "/branding/clenqi-icon.png", "/branding/clenqi-logo.png",
  "/supabase.js", "/tenant-onboarding.js", "/master-clinic-scope.js", "/native-push.js"
];

async function cacheShell() {
  const cache = await caches.open(CACHE);
  // Cache each asset independently: one optional icon or script must not
  // prevent the app shell itself from being installed for offline use.
  const results = await Promise.allSettled(SHELL.map(async path => {
    const response = await fetch(path, { cache: "reload" });
    if (!response.ok) throw new Error("Precache failed: " + path + " (" + response.status + ")");
    await cache.put(path, response);
  }));
  const appShell = await cache.match("/index.html");
  if (!appShell) throw new Error("CLENQI app shell could not be cached.");
  return results;
}

self.addEventListener("install", event => {
  event.waitUntil(cacheShell().then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys
        .filter(key => (key.startsWith("clinicflow-shell-") || key.startsWith("clenqi-shell-")) && key !== CACHE)
        .map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response && response.ok) {
          const cache = await caches.open(CACHE);
          await cache.put("/index.html", response.clone());
          await cache.put("/", response.clone());
        }
        if (response && response.ok) return response;
        const cached = await caches.match("/index.html");
        return cached || response;
      } catch (_) {
        // Clinic deep links (for example /c/<clinic-id>) must still open
        // the cached single-page application when the device is offline.
        return (await caches.match("/index.html")) ||
          (await caches.match("/")) ||
          new Response("CLENQI is not available offline yet. Connect once to load the app, then try again.", {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" }
          });
      }
    })());
    return;
  }

  // Cache-first for same-origin app assets. This keeps the JS bundle and
  // app resources available without a network connection after first load.
  event.respondWith((async () => {
    const cached = await caches.match(request, { ignoreSearch: true });
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response && response.ok) {
        const cache = await caches.open(CACHE);
        await cache.put(request, response.clone());
      }
      return response;
    } catch (_) {
      return new Response("", { status: 504, statusText: "Offline" });
    }
  })());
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
