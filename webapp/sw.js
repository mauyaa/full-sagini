const CACHE_NAME = "sagini-static-v6";
const ASSETS = [
  "./",
  "index.html",
  "login.html",
  "signup.html",
  "admin.html",
  "agent.html",
  "library.html",
  "profile.html",
  "lesson-plan.html",
  "recents.html",
  "notifications.html",
  "settings.html",
  "styles.css",
  "app.js",
  "manifest.json",
  "assets/icon.svg",
  "assets/icon-192.png",
  "assets/icon-512.png",
  "data/cbc-templates.json",
  "data/library.json"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
          return null;
        })
      )
    )
  );
});

self.addEventListener("fetch", (event) => {
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) return cachedResponse;
      return fetch(event.request).then((response) => {
        if (!response || response.status !== 200) return response;
        const responseClone = response.clone();
        caches.open(CACHE_NAME).then((cache) => {
          cache.put(event.request, responseClone);
        });
        return response;
      });
    })
  );
});
