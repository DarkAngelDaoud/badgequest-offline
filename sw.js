/* Service worker : met l'appli en cache pour qu'elle marche sans connexion. */
const CACHE = "badgequest-v47";
const FILES = [
  "./",
  "./index.html",
  "./style.css",
  "./i18n.js",
  "./badges.js",
  "./js/boot.js",
  "./js/donnees.js",
  "./js/etat.js",
  "./js/stockage.js",
  "./js/alertes.js",
  "./js/quetes.js",
  "./js/chrono.js",
  "./js/git.js",
  "./js/sauvegarde.js",
  "./js/fete.js",
  "./js/reglages.js",
  "./js/synchro.js",
  "./js/ajuster.js",
  "./js/graphiques.js",
  "./js/partage.js",
  "./js/social.js",
  "./js/demarrage.js",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/raccourci-sprint.png",
  "./icons/raccourci-synchro.png",
  "./icons/raccourci-objectif.png",
  "./icons/fete-neige.svg",
  "./icons/fete-zellige.svg",
  "./icons/fete-feux.svg",
  "./icons/fete-toits.svg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("badgequest-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/* Cache instantané + mise à jour en arrière-plan (plus d'attente réseau de 4 s au lancement).
   La réponse réseau met le cache à jour pour l'ouverture suivante. */
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(answer(event, req));
});

function readNetwork(req) {
  return fetch(req).then(async (res) => {
    if (res && res.ok) {
      const copy = res.clone();
      const cache = await caches.open(CACHE);
      await cache.put(req, copy).catch(() => {}); // stockage plein : on sert quand même la page
    }
    return res;
  });
}

async function answer(event, req) {
  const cached = () => caches.match(req, { ignoreSearch: true });
  const hit = await cached();
  const fromNetwork = readNetwork(req);
  if (hit) {
    event.waitUntil(fromNetwork.catch(() => {}));
    return hit;
  }
  try {
    return await fromNetwork;
  } catch {
    // Une page inconnue ouvre l'accueil ; un script ou une image absents restent une erreur, jamais du HTML à leur place.
    if (req.mode === "navigate") {
      const home = await caches.match("./index.html");
      if (home) return home;
    }
    return Response.error();
  }
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      if (list.length) return list[0].focus();
      return self.clients.openWindow("./index.html");
    })
  );
});
