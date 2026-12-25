/* BadgeQuest Offline — Installation (PWA), notifications, rappel quotidien et thèmes.
   Fichier chargé par index.html, dans l'ordre (voir js/README.md). */
"use strict";

/* ---------- PWA ---------- */
function setupPwa() {
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol) && !TEST_MODE) {
    navigator.serviceWorker.register("sw.js").catch((e) => console.warn("Service worker non enregistré :", e));
  }
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstall = e;
    $("install-btn").classList.remove("hidden");
  });
  $("install-btn").addEventListener("click", async () => {
    if (!deferredInstall) return;
    deferredInstall.prompt();
    await deferredInstall.userChoice.catch(() => null);
    deferredInstall = null;
    $("install-btn").classList.add("hidden");
  });
  window.addEventListener("appinstalled", () => toast("📲 Application installée !"));
}

function refreshNotifBtn() {
  const btn = $("notif-btn");
  if (!("Notification" in window)) return;
  if (Notification.permission === "granted") btn.textContent = T("🔔 Notifications actives");
  else if (Notification.permission === "denied") btn.textContent = T("🔕 Notifications bloquées");
  else btn.textContent = T("🔔 Activer les notifications");
}

function setupNotifications() {
  const btn = $("notif-btn");
  if (!("Notification" in window)) {
    btn.classList.add("hidden");
    $("reminder-row").classList.add("hidden");
    return;
  }
  refreshNotifBtn();
  btn.addEventListener("click", async () => {
    if (Notification.permission === "default") {
      try { await Notification.requestPermission(); } catch (e) { /* ignoré */ }
    } else if (Notification.permission === "denied") {
      toast(T("Autorise les notifications dans les réglages du navigateur."), true);
    } else {
      notify("🔔 Test BadgeQuest", T("Les notifications fonctionnent."));
    }
    refreshNotifBtn();
  });
}

/* ---------- Rappel quotidien (notification locale) ----------
   Sans serveur, le navigateur ne peut prévenir que si l'appli est ouverte ou en arrière-plan. */
function checkReminder() {
  const r = state.reminder;
  if (!r.on) return;
  const today = todayKey();
  if (r.lastDay === today || nowHHMM() < r.time) return;
  r.lastDay = today;
  saveState();
  if (state.streak.lastDay === today) return; // déjà actif aujourd'hui
  const g = nextGoal();
  const d = currentDaily();
  const body = !d.done ? T("Objectif du jour : {text}", { text: missionText(DAILY_MISSIONS[d.idx]) }) : g ? T("Prochain objectif : {title}. {text}", { title: g.title, text: g.text }) : T("Passe voir ta progression.");
  notify(T("🎯 C'est l'heure de ta quête GitHub"), body);
  toast(T("🎯 Rappel : {what}", { what: g ? g.title : T("ta quête du jour") }));
}

function setupReminder() {
  const on = $("reminder-toggle");
  const time = $("reminder-time");
  on.checked = state.reminder.on;
  time.value = state.reminder.time;
  on.addEventListener("change", async () => {
    state.reminder.on = on.checked;
    if (on.checked && "Notification" in window && Notification.permission === "default") {
      try { await Notification.requestPermission(); } catch (e) { /* ignoré */ }
      refreshNotifBtn();
    }
    if (on.checked) {
      state.reminder.lastDay = nowHHMM() >= state.reminder.time ? todayKey() : null;
      toast(T("⏰ Rappel chaque jour à {time}", { time: state.reminder.time }));
    }
    saveState();
  });
  time.addEventListener("change", () => {
    if (!/^\d{2}:\d{2}$/.test(time.value)) return;
    state.reminder.time = time.value;
    state.reminder.lastDay = nowHHMM() >= time.value ? todayKey() : null;
    saveState();
  });
  setInterval(checkReminder, 30000);
}

/* ---------- Thèmes : automatique, clair, sombre, néon, pastel, sombre profond ---------- */
const THEMES = [
  { id: "auto", icon: "🌓", label: "Thème automatique", hint: "Suit le réglage de l'appareil" },
  { id: "light", icon: "☀️", label: "Thème clair", hint: "Fond blanc" },
  { id: "dark", icon: "🌙", label: "Thème sombre", hint: "Bleu nuit" },
  { id: "neon", icon: "⚡", label: "Néon", hint: "Noir, rose et cyan électriques" },
  { id: "pastel", icon: "🌸", label: "Pastel", hint: "Clair et doux, rose et lavande" },
  { id: "deep", icon: "🌑", label: "Sombre profond", hint: "Noir pur, économise la batterie (OLED)" }
];
const THEME_COLOR = { light: "#EEF3F7", dark: "#0B1621", neon: "#07030f", pastel: "#fbf6fb", deep: "#000000" };
const themeById = (id) => THEMES.find((t) => t.id === id) || THEMES[0];

function systemIsLight() {
  return !!(window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches);
}

function applyTheme() {
  document.documentElement.dataset.theme = state.theme;
  const th = themeById(state.theme);
  const label = T(th.label);
  const btn = $("theme-btn");
  btn.textContent = th.icon;
  btn.title = T("{label} (cliquer pour changer)", { label });
  btn.setAttribute("aria-label", T("{label}. Changer de thème", { label }));
  const key = state.theme === "auto" ? (systemIsLight() ? "light" : "dark") : state.theme;
  document.querySelector('meta[name="theme-color"]').setAttribute("content", THEME_COLOR[key]);
  applyFete();
  renderThemeMenu();
}

/* Thème de fête (Lot 4 · KVES-DNA-PRIVACY-2026-12-24) : moteur commun hors ligne (4 saisons, fêtes marocaines, calendrier musulman Umm al-Qura + secours 2026–2035). */
const FETE_KEY = "badgequest-fete";
const FETE_OFFSET_KEY = "badgequest-fete-offset";
const FETE_GREET = {
  printemps: "L'Éveil des jardins royaux",
  ete: "L'Empire des jardins solaires",
  automne: "Les Palais d'ambre",
  hiver: "Le Palais de cristal",
  ramadan: "Ramadan Mubarak",
  aid_fitr: "Aïd Mubarak",
  aid_adha: "Aïd al-Adha Mubarak",
  moharrem: "Bonne année hégirienne",
  mawlid: "Mawlid Mubarak",
  yennayer: "Bonne année amazighe — Yennayer",
  mille_etoiles: "Le Royaume des Mille Étoiles",
  maroc: "Royaume du Maroc — Héritage et fierté",
  neige: "Bonnes fêtes de fin d'année",
  zellige: "Bonnes fêtes de fin d'année",
  feux: "Bonne année !"
};
function feteModeGet() {
  try {
    const v = localStorage.getItem(FETE_KEY);
    if (window.KVES_FETES) return window.KVES_FETES.normalizeMode(v);
    if (v === "0" || v === "off") return "off";
    return "auto";
  } catch (e) { return "auto"; }
}
function feteOffsetGet() {
  try {
    const v = localStorage.getItem(FETE_OFFSET_KEY);
    return window.KVES_FETES ? window.KVES_FETES.normalizeOffset(v) : 0;
  } catch (e) { return 0; }
}
const FETE_VOEU_TEXT = {
  "fete.v.printemps": "L'Éveil des jardins royaux",
  "fete.v.ete": "L'Empire des jardins solaires",
  "fete.v.automne": "Les Palais d'ambre",
  "fete.v.hiver": "Le Palais de cristal",
  "fete.v.ramadan": "Ramadan Mubarak",
  "fete.v.aid_fitr": "Aïd Mubarak",
  "fete.v.aid_adha": "Aïd al-Adha Mubarak",
  "fete.v.moharrem": "Bonne année hégirienne",
  "fete.v.mawlid": "Mawlid Mubarak",
  "fete.v.yennayer": "Bonne année amazighe — Yennayer",
  "fete.v.mille_etoiles": "Le Royaume des Mille Étoiles",
  "fete.v.maroc": "Royaume du Maroc — Héritage et fierté",
  "fete.v.ma.0111": "Manifeste de l'Indépendance",
  "fete.v.ma.0730": "Fête du Trône",
  "fete.v.ma.0814": "Récupération de Oued Eddahab",
  "fete.v.ma.0820": "Révolution du Roi et du Peuple",
  "fete.v.ma.0821": "Fête de la Jeunesse",
  "fete.v.ma.1031": "Fête de l'Unité",
  "fete.v.ma.1106": "Marche Verte",
  "fete.v.ma.1118": "Fête de l'Indépendance",
  "fete.fin": "Bonnes fêtes de fin d'année",
  "fete.an": "Bonne année !"
};
function feteFor(d = new Date()) {
  if (!window.KVES_FETES) return null;
  const dt = d && typeof d.getFullYear === "function" ? { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() } : d;
  const res = window.KVES_FETES.resolve(dt, { mode: "auto", offset: feteOffsetGet() });
  return res ? res.key : null;
}
function feteOn() { return feteModeGet() !== "off"; }
function applyFete(now = new Date()) {
  const mode = feteModeGet();
  const offset = feteOffsetGet();
  const dt = now && typeof now.getFullYear === "function" ? { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() } : now;
  const res = window.KVES_FETES ? window.KVES_FETES.resolve(dt, { mode, offset }) : { key: null, voeu: null };
  const key = res.key;
  if (key) document.documentElement.dataset.fete = key; else delete document.documentElement.dataset.fete;
  const msg = !key ? "" : (FETE_VOEU_TEXT[res.voeu] || FETE_GREET[key] || "Bonnes fêtes de fin d'année");
  $("fetev").textContent = msg ? T(msg) : "";
  $("fete-choix").classList.toggle("hidden", !window.KVES_FETES);
  $("fete-on").checked = mode !== "off";
  const sel = $("fete-mode"), offSel = $("fete-offset"), badge = $("fete-state");
  if (sel) sel.value = mode;
  if (offSel) offSel.value = String(offset);
  if (badge) badge.textContent = T(mode === "off" ? "Désactivé" : (mode === "auto" ? "Automatique" : "Manuel"));
}

function renderThemeMenu() {
  const list = $("theme-options");
  list.innerHTML = "";
  THEMES.forEach((th) => {
    const label = document.createElement("label");
    label.className = "theme-option";
    label.dataset.theme = th.id;
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "theme";
    input.value = th.id;
    input.checked = state.theme === th.id;
    input.addEventListener("change", () => chooseTheme(th.id));
    const sw = document.createElement("span");
    sw.className = `theme-swatch sw-${th.id}`;
    sw.setAttribute("aria-hidden", "true");
    const txt = document.createElement("span");
    txt.className = "theme-text";
    const strong = document.createElement("strong");
    strong.textContent = `${th.icon} ${T(th.label)}`;
    const small = document.createElement("small");
    small.textContent = T(th.hint);
    txt.append(strong, small);
    label.append(input, sw, txt);
    list.appendChild(label);
  });
}

function chooseTheme(id) {
  state.theme = themeById(id).id;
  saveState();
  applyTheme();
  toast(T(themeById(state.theme).label));
}

function toggleThemeMenu(open) {
  const menu = $("theme-menu");
  const btn = $("theme-btn");
  const show = open == null ? menu.classList.contains("hidden") : open;
  menu.classList.toggle("hidden", !show);
  btn.setAttribute("aria-expanded", String(show));
  if (show) {
    const checked = menu.querySelector("input:checked");
    if (checked) checked.focus();
  }
}

function setupTheme() {
  $("fete-on").addEventListener("change", (e) => { try { localStorage.setItem(FETE_KEY, e.target.checked ? "auto" : "off"); } catch (err) { /* stockage bloqué */ } applyFete(); });
  if ($("fete-mode")) $("fete-mode").addEventListener("change", (e) => { try { localStorage.setItem(FETE_KEY, window.KVES_FETES ? window.KVES_FETES.normalizeMode(e.target.value) : e.target.value); } catch (err) { /* stockage bloqué */ } applyFete(); });
  if ($("fete-offset")) $("fete-offset").addEventListener("change", (e) => { try { localStorage.setItem(FETE_OFFSET_KEY, String(window.KVES_FETES ? window.KVES_FETES.normalizeOffset(e.target.value) : 0)); } catch (err) { /* stockage bloqué */ } applyFete(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) applyFete(); });
  $("theme-btn").addEventListener("click", (e) => { e.stopPropagation(); toggleThemeMenu(); });
  $("theme-close-btn").addEventListener("click", () => { toggleThemeMenu(false); $("theme-btn").focus(); });
  document.addEventListener("click", (e) => {
    if (e.target.closest("a[download]")) return; // téléchargement lancé par l'appli (sauvegarde auto), pas un geste de l'utilisateur
    if (!$("theme-menu").classList.contains("hidden") && !e.target.closest("#theme-menu")) toggleThemeMenu(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !$("theme-menu").classList.contains("hidden")) { toggleThemeMenu(false); $("theme-btn").focus(); }
  });
  if (window.matchMedia) {
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    if (mq.addEventListener) mq.addEventListener("change", applyTheme);
  }
}
