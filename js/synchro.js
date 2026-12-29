/* BadgeQuest Offline — Synchronisation GitHub, historique, alerte nouveau badge, hors ligne et prévision.
   Fichier chargé par index.html, dans l'ordre (voir js/README.md). */
"use strict";

/* ---------- Synchronisation avec GitHub (API publique, sans connexion) ----------
   Lit seulement des données publiques. C'est une estimation : GitHub attribue les vrais badges. */
const API = "https://api.github.com";
const PROJECT_REPO = "DarkAngelDaoud/badgequest-offline";
const SYNC_COOLDOWN_MS = 60 * 1000;          // pas plus d'une synchro manuelle par minute
const AUTO_SYNC_AFTER_MS = 15 * 60 * 1000;   // synchro auto à l'ouverture si la dernière a plus de 15 min
let syncing = false;
let netOnline = navigator.onLine !== false; // mis à jour par les événements online / offline
let syncPending = false;                    // une synchro attend le retour d'Internet
let offlineRetry = { timer: null, count: 0 };
const RESUME_DELAY_MS = TEST_MODE ? 50 : 1500;   // laisse la connexion se stabiliser
const OFFLINE_RETRY_MS = [30, 90, 300].map((s) => s * 1000); // GitHub injoignable alors qu'on se croit en ligne
const isOnline = () => netOnline;

class SyncError extends Error {
  constructor(message, kind) { super(message); this.kind = kind; }
}

const SYNC_TIMEOUT_MS = 12000;
const syncTimeoutErr = () => new SyncError(T("GitHub met trop de temps à répondre. Tes derniers chiffres sont gardés."), "timeout");

async function ghGet(path, timeoutMs = SYNC_TIMEOUT_MS) {
  const ctrl = typeof AbortController === "function" ? new AbortController() : null;
  let timedOut = false;
  const timer = ctrl ? setTimeout(() => { timedOut = true; ctrl.abort(); }, timeoutMs) : null;
  try {
    let res;
    try {
      res = await fetch(API + path, { headers: { Accept: "application/vnd.github+json" }, signal: ctrl ? ctrl.signal : undefined });
    } catch (e) {
      throw (timedOut || (e && e.name === "AbortError")) ? syncTimeoutErr() : new SyncError(T("Pas de connexion à GitHub. Tes derniers chiffres sont gardés."), "offline");
    }
    if (res.status === 404) throw new SyncError(T("Pseudo GitHub introuvable. Vérifie l'orthographe."), "user");
    if (res.status === 403 || res.status === 429) {
      const reset = Number(res.headers.get("x-ratelimit-reset"));
      const when = reset ? T(" Réessaie après {time}.", { time: nowHHMM(new Date(reset * 1000)) }) : T(" Réessaie dans quelques minutes.");
      throw new SyncError(T("GitHub limite le nombre de synchros.") + when, "limit");
    }
    if (!res.ok) throw new SyncError(T("GitHub a répondu une erreur ({status}).", { status: res.status }), "http");
    try { return await res.json(); } catch (e) { if (timedOut || (e && e.name === "AbortError")) throw syncTimeoutErr(); throw e; }
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

const HISTORY_WEEKS = 18;
const HISTORY_PAGE_SIZE = 100;
const HISTORY_MAX_PAGES = 3;

/* Début de la fenêtre locale : lundi de la première des 18 semaines affichées. */
function historyWindowStart(now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7) - 7 * (HISTORY_WEEKS - 1));
  return start;
}

function localDayKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

const REPO_PAGE_SIZE = 100;
const REPO_MAX_PAGES = 10;

/* Calcule Starstruck uniquement après avoir parcouru tous les dépôts publics possédés.
   Une page manquante, une réponse invalide ou plus de 1 000 dépôts rend le résultat inconnu :
   on ne publie jamais un maximum calculé sur un échantillon incomplet. */
async function fetchBestStars(user) {
  const u = encodeURIComponent(user);
  const best = { stars: 0, name: "" };

  for (let page = 1; page <= REPO_MAX_PAGES + 1; page++) {
    let repos;
    try {
      repos = await ghGet(`/users/${u}/repos?per_page=${REPO_PAGE_SIZE}&type=owner&sort=updated&page=${page}`);
    } catch (e) {
      return { bestStars: null, bestRepo: null };
    }
    if (!Array.isArray(repos)) return { bestStars: null, bestRepo: null };

    // La page 11 sert uniquement à vérifier que les 1 000 premières entrées étaient exhaustives.
    if (page > REPO_MAX_PAGES) {
      return repos.length === 0
        ? { bestStars: best.stars, bestRepo: best.name }
        : { bestStars: null, bestRepo: null };
    }

    for (const repo of repos) {
      if (!repo || typeof repo.fork !== "boolean") return { bestStars: null, bestRepo: null };
      if (repo.fork) continue;
      const stars = Number(repo.stargazers_count);
      if (!Number.isSafeInteger(stars) || stars < 0) return { bestStars: null, bestRepo: null };
      if (stars > best.stars) {
        best.stars = stars;
        best.name = String(repo.name || "");
      }
    }

    if (repos.length < REPO_PAGE_SIZE) {
      return { bestStars: best.stars, bestRepo: best.name };
    }
  }

  return { bestStars: null, bestRepo: null };
}

async function fetchGithubStats(user, now = new Date()) {
  const u = encodeURIComponent(user);
  const q = (value) => encodeURIComponent(value).replace(/%20/g, "+");

  // Le total Pull Shark est global et indépendant de l'historique limité à 18 semaines.
  const merged = await ghGet(`/search/issues?q=${q(`author:${user} type:pr is:merged`)}&per_page=1`);
  const mergedComplete = merged.incomplete_results !== true;
  const mergedPrs = mergedComplete ? Number(merged.total_count) || 0 : null;

  // L'API Search trie par date de création par défaut : le filtre merged: est nécessaire
  // pour ne pas perdre une ancienne PR fusionnée récemment. Une journée de marge absorbe
  // les différences UTC/heure locale ; le filtre exact est ensuite appliqué localement.
  const windowStart = historyWindowStart(now);
  const queryStart = new Date(windowStart);
  queryStart.setDate(queryStart.getDate() - 1);
  const since = localDayKey(queryStart);
  const historyQuery = `author:${user} type:pr is:merged merged:>=${since}`;
  let historyTotal = null;
  let historyFetched = 0;
  let prsComplete = true;
  const historyItems = [];

  for (let page = 1; page <= HISTORY_MAX_PAGES; page++) {
    let result;
    try {
      result = await ghGet(`/search/issues?q=${q(historyQuery)}&per_page=${HISTORY_PAGE_SIZE}&page=${page}&sort=created&order=desc`);
    } catch (e) {
      // Conserver les pages déjà lues ; si aucune page n'a été lue, l'historique reste inconnu.
      prsComplete = false;
      if (page === 1) historyTotal = null;
      break;
    }
    if (page === 1) {
      const count = Number(result.total_count);
      historyTotal = result.incomplete_results !== true && Number.isFinite(count) ? Math.max(0, count) : null;
    }
    if (!Array.isArray(result.items)) {
      prsComplete = false;
      historyTotal = null;
      break;
    }
    const items = result.items;
    historyItems.push(...items);
    historyFetched += items.length;
    if (result.incomplete_results === true) {
      prsComplete = false;
      historyTotal = null;
      break;
    }
    if (historyFetched >= historyTotal) break;
    if (items.length < HISTORY_PAGE_SIZE) {
      prsComplete = false;
      break;
    }
    if (page === HISTORY_MAX_PAGES) prsComplete = false;
  }
  if (historyTotal != null && historyFetched < historyTotal) prsComplete = false;

  const compacted = compactPrs(historyItems).filter((pr) => Date.parse(pr.at) >= windowStart.getTime());
  const prs = historyFetched === 0 && !prsComplete ? null : compacted;

  // Les autres métriques restent indépendantes : leur indisponibilité ne doit pas effacer l'historique déjà lu.
  const starStats = await fetchBestStars(user);
  const bestStars = starStats.bestStars;
  const bestRepo = starStats.bestRepo;

  let quickdraw = null, quickUrl = null;
  try {
    const closed = await ghGet(`/search/issues?q=${q(`author:${user} is:closed`)}&per_page=100&sort=created&order=desc`);
    if (closed.incomplete_results !== true && Array.isArray(closed.items)) {
      const quick = closed.items.find(isQuickdrawItem);
      quickdraw = !!quick;
      quickUrl = quick ? String(quick.html_url || "") : "";
    }
  } catch (e) {
    // Facultatif : ne pas transformer une erreur en faux « non ».
  }

  let projectStars = null;
  try {
    const p = await ghGet(`/repos/${PROJECT_REPO}`);
    projectStars = Number(p.stargazers_count);
    if (!Number.isFinite(projectStars)) projectStars = null;
  } catch (e) {
    // Cette statistique est facultative.
  }

  let coCommits = null;
  try {
    const co = await ghGet(`/search/commits?q=${q(`author:${user} co-authored-by`)}&per_page=100`);
    if (co.incomplete_results !== true) coCommits = countHumanCoCommits(co.items);
  } catch (e) {
    // Cette estimation est facultative.
  }

  return {
    mergedPrs,
    prs,
    prsComplete,
    historyTotal,
    historyFetched,
    historySince: localDayKey(windowStart),
    bestStars,
    bestRepo,
    quickdraw,
    quickUrl,
    projectStars,
    coCommits
  };
}
/* Vérifie qu’une issue/PR a été fermée moins de 5 min après son ouverture (dates valides et dans l’ordre). */
function isQuickdrawItem(it) {
  if (!it || !it.created_at || !it.closed_at) return false;
  const created = Date.parse(it.created_at);
  const closed = Date.parse(it.closed_at);
  return Number.isFinite(created) && Number.isFinite(closed) && closed >= created && (closed - created) < 5 * 60 * 1000;
}

/* Compte les commits co-écrits avec une vraie personne : les assistants IA et les robots ne donnent pas le badge. */
const NOT_HUMAN = /\[bot\]|noreply@anthropic\.com|copilot|cursoragent|@openai\.com|aider\.chat|devin-ai/i;
function countHumanCoCommits(items) {
  return (Array.isArray(items) ? items : []).filter((it) => {
    const msg = String((it && it.commit && it.commit.message) || "");
    const lines = msg.match(/^co-authored-by:.*$/gim) || [];
    return lines.some((l) => !NOT_HUMAN.test(l));
  }).length;
}

/* Garde l'essentiel de chaque PR (titre, lien, dépôt, date de fusion) pour l'historique. */
function compactPrs(items) {
  const seen = new Set();
  return (Array.isArray(items) ? items : [])
    .map((it) => {
      const repo = String(it.repository_url || "").split("/repos/")[1] || "";
      const url = String(it.html_url || "");
      return {
        n: Number(it.number) || 0,
        title: String(it.title || "").slice(0, 140),
        url: /^https:\/\/github\.com\//.test(url) ? url : "",
        repo,
        at: (it.pull_request && it.pull_request.merged_at) || it.closed_at || it.created_at || null
      };
    })
    .filter((p) => {
      if (!p.url || !Number.isFinite(Date.parse(p.at)) || seen.has(p.url)) return false;
      seen.add(p.url);
      return true;
    })
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/* ---------- Historique des PR fusionnées ---------- */
const HISTORY_SHORT = 8;
let historyExpanded = false;

function formatDay(iso) {
  const d = new Date(iso);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

function renderHistory() {
  const list = $("pr-list");
  const more = $("pr-more-btn");
  const info = $("pr-info");
  list.innerHTML = "";
  const s = state.sync || {};
  const d = s.data;
  if (!d) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = T("Clique sur « 🔄 Synchroniser » pour voir tes dernières PR fusionnées.");
    list.appendChild(li);
    more.classList.add("hidden");
    info.textContent = "";
    return;
  }
  const prs = Array.isArray(d.prs) ? d.prs : null;
  if (!prs) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = T("Historique indisponible : réponse GitHub incomplète. Réessaie la synchronisation.");
    list.appendChild(li);
    more.classList.add("hidden");
    info.textContent = "";
    return;
  }

  const complete = d.prsComplete !== false;
  const partialStale = d.historyStale && !complete;
  const historyNote = partialStale
    ? T("Historique partiel conservé depuis la synchronisation précédente : {loaded}/{total} résultats lus.", {
      loaded: Number(d.historyFetched) || prs.length,
      total: d.historyTotal == null ? "?" : String(d.historyTotal)
    })
    : d.historyStale
      ? T("Historique complet conservé depuis la synchronisation précédente.")
      : !complete
        ? T("Historique partiel : {loaded}/{total} résultats lus sur les 18 dernières semaines. Réessaie la synchronisation.", {
          loaded: Number(d.historyFetched) || prs.length,
          total: d.historyTotal == null ? "?" : String(d.historyTotal)
        })
        : T("Historique limité aux 18 dernières semaines.");
  if (d.historyStale || !complete) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = historyNote;
    list.appendChild(li);
  }

  if (!prs.length) {
    if (complete) {
      const li = document.createElement("li");
      li.className = "empty";
      li.textContent = d.mergedPrs == null
        ? T("Aucune PR fusionnée dans les 18 dernières semaines ; total global inconnu.")
        : Number(d.mergedPrs) > 0
          ? T("Aucune PR fusionnée au cours des 18 dernières semaines. Total global : {total}.", { total: d.mergedPrs })
          : T("Aucune PR fusionnée trouvée pour ce pseudo.");
      list.appendChild(li);
    }
    more.classList.add("hidden");
    const totalLabel = d.mergedPrs == null ? "" : T(Number(d.mergedPrs) === 1 ? "{n} PR fusionnée au total" : "{n} PR fusionnées au total", { n: d.mergedPrs });
    info.textContent = totalLabel + (s.user ? T(" pour {user}", { user: s.user }) : "") + (d.historyStale ? " • " + historyNote : "");
    return;
  }

  const shown = historyExpanded ? prs.slice(0, 30) : prs.slice(0, HISTORY_SHORT);
  shown.forEach((p) => {
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.href = p.url;
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = p.title || `PR #${p.n}`;
    const meta = document.createElement("span");
    meta.className = "pr-meta small muted";
    const time = document.createElement("time");
    time.dateTime = p.at;
    time.textContent = formatDay(p.at);
    meta.append(document.createTextNode(T("{repo} #{n} • fusionnée le ", { repo: p.repo, n: p.n })), time);
    li.append(a, meta);
    list.appendChild(li);
  });
  more.classList.toggle("hidden", prs.length <= HISTORY_SHORT);
  more.textContent = historyExpanded ? T("Afficher moins") : T("Afficher plus ({n})", { n: Math.min(prs.length, 30) });
  more.setAttribute("aria-expanded", String(historyExpanded));
  const total = d.mergedPrs == null ? "?" : d.mergedPrs;
  const totalLabel = T(Number(total) === 1 ? "{n} PR fusionnée au total" : "{n} PR fusionnées au total", { n: total });
  info.textContent = totalLabel + (s.user ? T(" pour {user}", { user: s.user }) : "") + " • " + historyNote;
}
/* Où en est chaque badge : 0 = pas obtenu, 1 = obtenu (ou palier de base), 2+ = Bronze, Argent, Or. */
function badgeLevels() {
  const levels = {};
  QUESTS.forEach((q) => { levels[q.id] = q.tiers ? Math.max(tierIndex(q), isDone(q) ? 1 : 0) : isDone(q) ? 1 : 0; });
  return levels;
}

/* Badges et paliers gagnés entre deux relevés. */
function newBadges(before, after) {
  return QUESTS.filter((q) => (after[q.id] || 0) > (before[q.id] || 0)).map((q) => ({ id: q.id, tier: after[q.id] }));
}

/* « Pull Shark Argent », ou juste « Quickdraw » pour un badge sans paliers. */
function badgeLabel(it) {
  const q = questById(it.id);
  return q.tiers && it.tier >= 2 ? `${q.title} ${tierName(it.tier - 1)}` : q.title;
}

/* Une seule alerte pour tout ce que la synchro vient de trouver : notification, son, vibration, bandeau. */
function alertNewBadges(items) {
  if (!items.length) return;
  const names = items.map(badgeLabel).join(", ");
  state.lastAlert = { at: Date.now(), items, seen: false };
  saveState();
  renderBadgeAlert();
  const title = items.length > 1 ? T("🏅 {n} nouveaux badges !", { n: items.length }) : T("🏅 Nouveau badge : {name} !", { name: names });
  toast(title);
  announce(title);
  if (!state.badgeAlert) return;
  playNotes([1046, 1318, 1568, 2093].map((f, i) => ({ f, at: i * 0.11, d: i === 3 ? 0.4 : 0.12, v: 0.18 })), "triangle");
  vibrate([80, 50, 80, 50, 200]);
  notify(title, T("Trouvé par la synchro GitHub : {names}. Va voir ton profil !", { names }));
}

function renderBadgeAlert() {
  const box = $("badge-alert");
  const a = state.lastAlert;
  const show = !!(a && !a.seen && a.items.length);
  box.classList.toggle("hidden", !show);
  if (!show) return;
  const d = new Date(a.at);
  $("badge-alert-text").textContent = T("Nouveau grâce à la synchro du {date} : {names}", { date: `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`, names: a.items.map(badgeLabel).join(", ") });
}

/* Vrai si les chiffres enregistrés viennent d'un autre compte que le pseudo actuel. */
function accountChanged() {
  const s = state.sync;
  return !!(s && s.at && s.data && slug(s.user) && slug(state.user) && slug(s.user).toLowerCase() !== slug(state.user).toLowerCase());
}

/* Nouveau compte : badges et compteurs repartent de zéro ; journal, réglages, amis et XP des sprints restent. */
function resetForAccount() {
  const next = normalizeState(JSON.parse(JSON.stringify(state)));
  next.completed = [];
  next.counts = {};
  next.steps = {};
  next.confirmed = {};
  next.sync = null;
  next.lastAlert = null;
  return next;
}

let pendingAccount = null; // { data, user } : chiffres lus, en attente du choix
function askAccount(data) {
  pendingAccount = { data, user: state.user };
  $("account-text").textContent = T("Les badges affichés viennent de {old}. Que veux-tu faire pour {user} ?", { old: slug(state.sync.user), user: slug(state.user) });
  const dlg = $("account-dialog");
  if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
  $("account-new-btn").focus();
}

function closeAccount(choice) {
  const p = pendingAccount;
  pendingAccount = null;
  const dlg = $("account-dialog");
  if (dlg.close) dlg.close(); else dlg.removeAttribute("open");
  if (!p || !choice || p.user !== state.user) { renderSync(); return; }
  if (choice === "new" && !installState(resetForAccount(), T("👤 Nouveau compte GitHub : {user}", { user: slug(p.user) }), T("🔄 Synchronisé avec GitHub"))) return;
  applySync(p.data);
  renderSync();
}

function setupAccount() {
  $("account-new-btn").addEventListener("click", () => closeAccount("new"));
  $("account-keep-btn").addEventListener("click", () => closeAccount("keep"));
  $("account-cancel-btn").addEventListener("click", () => closeAccount(null));
  $("account-dialog").addEventListener("cancel", () => { pendingAccount = null; });
}

function applySync(data) {
  const before = renderStatus();
  const levelsBefore = badgeLevels();
  const firstSync = !(state.sync && state.sync.at) || accountChanged();
  const toCelebrate = [];
  const setTo = (id, value) => {
    if (value == null || !Number.isFinite(Number(value))) return;
    const q = questById(id);
    const prevTier = tierIndex(q);
    const wasDone = isDone(q);
    // Les compteurs de badges sont cumulatifs : une réponse API plus basse ne doit pas faire régresser la progression.
    state.counts[id] = Math.max(0, Number(state.counts[id]) || 0, Number(value));
    const tier = q.tiers.filter((v) => state.counts[id] >= v).length;
    if (tier >= 1 && !wasDone) { completeQuest(q, true); toCelebrate.push(id); }
    else if (tier > prevTier && prevTier >= 1) {
      addLog(T("🏅 {title} : palier {tier} atteint (+{xp} XP)", { title: q.title, tier: tierName(tier - 1), xp: TIER_XP }));
      toCelebrate.push(id);
    }
  };
  setTo("pull_shark", data.mergedPrs);
  setTo("starstruck", data.bestStars);
  if (data.coCommits > 0 && getCount(questById("pair_extraordinaire")) < 1) setTo("pair_extraordinaire", 1);
  if (data.quickdraw && !isDone(questById("quickdraw"))) { completeQuest(questById("quickdraw"), true); toCelebrate.push("quickdraw"); }
  if (data.mergedPrs >= 1 && !isDone(questById("yolo"))) {
    // Indice seulement : YOLO demande une PR fusionnée sans revue, ce que l'API publique ne dit pas.
    addLog(T("💡 Tu as des PR fusionnées : si l'une l'a été sans revue, coche YOLO."));
  }
  state.sync = { at: Date.now(), user: state.user, data, error: null };
  addLog(T("🔄 Synchro GitHub : {n} PR fusionnées, ⭐ {stars} max", { n: knownCountText(data.mergedPrs), stars: knownCountText(data.bestStars) }));
  afterProgressChange(before);
  const found = newBadges(levelsBefore, badgeLevels());
  // Première synchro : on rattrape tout l'historique d'un coup, ce n'est pas une « nouveauté ».
  if (found.length && !firstSync) alertNewBadges(found);
  toCelebrate.forEach((id) => celebrate(id));
}

async function syncGithub(manual = false) {
  const user = slug(state.user);
  if (syncing) return;
  if (!user) {
    if (manual) {
      toast(T("Renseigne d'abord ton pseudo GitHub."), true);
      $("sync-user").focus();
    }
    return;
  }
  if (!manual && accountChanged()) { renderSync(); return; } // on attend que la personne demande ce nouveau compte
  if (!isOnline()) {
    syncPending = true;
    if (manual) toast(T("📴 Hors ligne : la synchro se lancera toute seule au retour d'Internet."));
    renderSync();
    return;
  }
  const last = state.sync && state.sync.at;
  if (manual && last && Date.now() - last < SYNC_COOLDOWN_MS && state.sync.user === state.user) {
    toast(T("Synchro déjà faite il y a moins d'une minute."));
    return;
  }
  syncing = true;
  renderSync();
  try {
    const data = await fetchGithubStats(user);
    const ask = accountChanged();
    if (slug(state.user) !== user) return; // pseudo modifié pendant la lecture
    const previous = state.sync && state.sync.data &&
      slug(state.sync.user).toLowerCase() === user.toLowerCase() ? state.sync.data : null;
    if (previous) {
      ["mergedPrs", "bestStars", "bestRepo", "quickdraw", "quickUrl", "projectStars", "coCommits"].forEach((key) => {
        if (data[key] == null && previous[key] != null) data[key] = previous[key];
      });
      // Un nouvel échantillon partiel ne remplace jamais le dernier historique complet du même compte.
      if (data.prsComplete !== true && previous.prsComplete === true && Array.isArray(previous.prs)) {
        data.prs = previous.prs;
        data.prsComplete = true;
        data.historyTotal = previous.historyTotal == null ? previous.prs.length : previous.historyTotal;
        data.historyFetched = previous.historyFetched == null ? previous.prs.length : previous.historyFetched;
        data.historySince = previous.historySince || data.historySince;
        data.historyStale = true;
      } else if (data.prs == null && previous.prsComplete === false && Array.isArray(previous.prs)) {
        // Une panne dès la page 1 ne doit pas effacer le dernier échantillon partiel connu.
        data.prs = previous.prs;
        data.prsComplete = false;
        data.historyTotal = previous.historyTotal == null ? null : previous.historyTotal;
        data.historyFetched = previous.historyFetched == null ? previous.prs.length : previous.historyFetched;
        data.historySince = previous.historySince || data.historySince;
        data.historyStale = true;
      }
    }
    if (ask) askAccount(data); else applySync(data);
    syncPending = false;
    clearTimeout(offlineRetry.timer);
    offlineRetry = { timer: null, count: 0 };
    if (manual && !ask) toast(T("🔄 Synchronisé avec GitHub"));
  } catch (e) {
    const msg = e instanceof SyncError ? e.message : T("La synchro a échoué. Réessaie plus tard.");
    state.sync = Object.assign({}, state.sync || {}, { error: msg, errorAt: Date.now() });
    saveState();
    if (e.kind === "offline") scheduleOfflineRetry();
    if (manual) toast(msg, true);
  } finally {
    syncing = false;
    renderSync();
  }
}

/* GitHub injoignable : on note la synchro en attente et on réessaie un peu plus tard (3 fois). */
function scheduleOfflineRetry() {
  syncPending = true;
  clearTimeout(offlineRetry.timer);
  if (offlineRetry.count >= OFFLINE_RETRY_MS.length || !isOnline()) return; // le retour d'Internet prendra le relais
  const wait = OFFLINE_RETRY_MS[offlineRetry.count++];
  offlineRetry.timer = setTimeout(() => syncGithub(false), wait);
}

function setOnline(on) {
  const was = netOnline;
  netOnline = on;
  document.documentElement.classList.toggle("is-offline", !on);
  renderOffline();
  renderSync();
  if (!on && was) {
    announce(T("📴 Connexion perdue : l'appli continue de marcher hors ligne."));
    return;
  }
  if (on && !was) {
    const last = state.sync && state.sync.at;
    const stale = !last || Date.now() - last > AUTO_SYNC_AFTER_MS;
    if (!(syncPending || stale) || !slug(state.user)) { toast(T("🌐 De retour en ligne")); return; }
    offlineRetry = { timer: null, count: 0 };
    toast(T("🌐 De retour en ligne : synchro relancée"));
    setTimeout(() => { if (isOnline()) syncGithub(false); }, RESUME_DELAY_MS);
  }
}

function renderOffline() {
  const el = $("offline-note");
  el.classList.toggle("hidden", isOnline());
  if (isOnline()) return;
  el.textContent = syncPending
    ? T("📴 Hors ligne : la synchro attend Internet et se relancera toute seule. Ta progression reste enregistrée ici.")
    : T("📴 Hors ligne : tout marche sur cet appareil. La synchro GitHub reprendra avec Internet.");
}

function renderSync() {
  const s = state.sync || {};
  const d = s.data;
  const btn = $("sync-btn");
  btn.disabled = syncing;
  btn.setAttribute("aria-busy", String(syncing));
  btn.textContent = syncing ? T("⏳ Synchronisation…") : !isOnline() ? T("📴 En attente d'Internet") : T("🔄 Synchroniser");
  renderOffline();
  const status = $("sync-status");
  if (s.at) {
    const dt = new Date(s.at);
    status.textContent = T("Dernière synchro : {date} à {time}", { date: `${pad(dt.getDate())}/${pad(dt.getMonth() + 1)}`, time: nowHHMM(dt) }) + (s.user && s.user !== state.user ? T(" (pour {user})", { user: s.user }) : "");
  } else {
    status.textContent = T("Jamais synchronisé");
  }
  $("sync-changed").classList.toggle("hidden", !accountChanged());
  $("sync-invite").classList.toggle("hidden", !!slug(state.user));
  const err = $("sync-error");
  err.textContent = s.error || "";
  err.classList.toggle("hidden", !s.error);

  renderHistory();
  renderForecast();
  renderChart();
  renderCalendar();
  renderStar();
  renderFriends();
  const chips = $("sync-chips");
  chips.innerHTML = "";
  if (!d) return;
  const add = (id, label, value) => {
    const c = badgeColor(id);
    const el = document.createElement("span");
    el.className = "sync-chip";
    el.style.setProperty("--c1", c.from);
    el.style.setProperty("--c2", c.to);
    const b = document.createElement("strong");
    b.textContent = value;
    el.append(b, document.createTextNode(" " + label));
    chips.appendChild(el);
  };
  add("pull_shark", T("PR fusionnées"), d.mergedPrs == null ? "?" : String(d.mergedPrs));
  add("starstruck", d.bestRepo ? T("étoiles max ({repo})", { repo: d.bestRepo }) : T("étoiles max"), d.bestStars == null ? "?" : String(d.bestStars));
  add("quickdraw", T("Quickdraw repéré"), d.quickdraw == null ? "?" : d.quickdraw ? "✓" : "✗");
  if (d.coCommits != null) add("pair_extraordinaire", T("commits co-écrits"), String(d.coCommits));
}

/* ---------- Prévision : date estimée du prochain palier de Pull Shark ----------
   Rythme = PR fusionnées sur les 30 derniers jours (ou depuis la 1re PR si elle est plus récente, 7 jours minimum). */
const FORECAST_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

function forecastPullShark(mergedPrs, prs, now = new Date(), historyComplete = true) {
  const q = questById("pull_shark");
  const total = Math.max(0, Number(mergedPrs) || 0);
  const tierIdx = q.tiers.findIndex((v) => v > total);
  if (tierIdx < 0) return { done: true };
  const target = q.tiers[tierIdx];
  const t = now.getTime();
  const dates = (Array.isArray(prs) ? prs : []).map((p) => Date.parse(p.at)).filter((d) => Number.isFinite(d) && d <= t);
  const oldest = dates.length ? Math.min(...dates) : t;
  const from = Math.max(t - FORECAST_DAYS * DAY_MS, oldest);
  const days = Math.max(7, (t - from) / DAY_MS);
  const recent = dates.filter((d) => d >= t - FORECAST_DAYS * DAY_MS).length;
  const perDay = recent / days;
  const remaining = target - total;
  const out = { done: false, target, tier: tierIdx, remaining, perDay, date: null, days: null, incomplete: !historyComplete };
  if (!historyComplete) return out;
  if (perDay > 0) {
    out.days = Math.ceil(remaining / perDay);
    out.date = new Date(t + out.days * DAY_MS);
  }
  return out;
}

const decimal = (n) => (LANG === "en" ? n.toFixed(1) : n.toFixed(1).replace(".", ","));

function renderForecast() {
  const el = $("forecast");
  const d = state.sync && state.sync.data;
  const known = !!d && d.mergedPrs != null;
  el.classList.toggle("hidden", !known);
  if (!known) return;
  const f = forecastPullShark(d.mergedPrs, d.prs, new Date(), d.prsComplete !== false);
  if (f.done) { el.textContent = T("🏆 Pull Shark Or atteint : le palier maximum !"); return; }
  const name = `Pull Shark ${f.tier ? tierName(f.tier) : ""}`.trim();
  const head = T("📈 {name} ({target} PR) : encore {n} PR", { name, target: f.target, n: f.remaining });
  if (f.incomplete) {
    const loaded = Number(d.historyFetched) || (Array.isArray(d.prs) ? d.prs.length : 0);
    const total = d.historyTotal == null ? "?" : String(d.historyTotal);
    el.textContent = head + T(". Prévision masquée : historique partiel ({loaded}/{total} résultats lus).", { loaded, total });
    return;
  }
  if (!f.date) { el.textContent = head + T(". Fusionne une PR pour lancer la prévision."); return; }
  const pace = f.perDay >= 1 ? T("≈ {n} PR/jour", { n: decimal(f.perDay) }) : T("≈ {n} PR/semaine", { n: decimal(f.perDay * 7) });
  const when = f.days <= 1 ? T("dès demain") : T("vers le {date}", { date: formatDay(f.date.toISOString()) });
  el.textContent = head + T(", {when} à ton rythme ({pace}).", { when, pace });
}
