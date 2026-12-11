/* BadgeQuest Offline — HTML/CSS/JS pur, sauvegarde locale (localStorage). */
"use strict";

const STORAGE_KEY = "badgequest_offline_v1";
const SAVE_VERSION = 2;
const XP_PER_LEVEL = 150;
const LEVEL_NAMES = ["Novice", "Apprenti", "Contributeur", "Collaborateur", "Merger confirmé", "Maître du Merge"];
const BONUS = { sprint: 15, note: 5, notesPerDay: 5 };

/* ---------- Quêtes (règles GitHub publiques) ---------- */
const QUESTS = [
  {
    id: "quickdraw", title: "Quickdraw", xp: 120, kind: "solo",
    desc: "Fermer une issue ou une pull request moins de 5 minutes après son ouverture.",
    steps: [
      "Sur GitHub, ouvre l'onglet Issues de ton dépôt et clique sur « New issue ».",
      "Donne-lui un vrai titre (ex. « Ajouter un mode sombre »), puis crée-la.",
      "Lance tout de suite le Sprint 5 min ci-dessus.",
      "Ferme l'issue (« Close issue ») avant la fin du chrono, puis coche cette quête."
    ],
    warn: "Le chrono part de la création de l'issue, pas de ton clic ici : lance-le au même moment.",
    action: { label: "⚡ Lancer le sprint 5 min", run: () => startCountdown(300, "Quickdraw") }
  },
  {
    id: "pull_shark", title: "Pull Shark", xp: 150, kind: "solo",
    desc: "Faire fusionner 2 pull requests (palier bronze ; 16, 128, 1024 pour les suivants).",
    steps: [
      "Utilise « 2. Branche + PR » dans le générateur ci-dessous.",
      "Sur GitHub, clique sur « Compare & pull request », puis « Create pull request ».",
      "Clique sur « Merge pull request » puis « Confirm merge ».",
      "Fais « 4. Après merge » puis recommence avec une 2e vraie amélioration."
    ],
    warn: "Chaque PR doit apporter un vrai changement. Des PR vides en boucle peuvent être vues comme du spam."
  },
  {
    id: "yolo", title: "YOLO", xp: 100, kind: "solo",
    desc: "Fusionner une pull request sans revue de code.",
    steps: [
      "Ouvre une PR (voir Pull Shark).",
      "Ne demande aucune revue (« Reviewers » vide).",
      "Fusionne-la toi-même : le badge vient en même temps que Pull Shark."
    ],
    warn: "Si une règle de protection de branche exige une revue, le merge sera bloqué. Laisse-la désactivée sur ce dépôt."
  },
  {
    id: "pair_extraordinaire", title: "Pair Extraordinaire", xp: 180, kind: "ext",
    desc: "Avoir un commit co-écrit (Co-authored-by) dans une pull request fusionnée.",
    steps: [
      "Trouve un vrai co-auteur (ami, collègue) qui accepte de participer.",
      "Demande-lui l'e-mail lié à son compte GitHub (ou son adresse noreply).",
      "Remplis les champs Co-auteur, puis utilise « 3. Commit co-auteur ».",
      "Ouvre la PR et fusionne-la (pas seulement fermée)."
    ],
    warn: "N'utilise jamais l'e-mail de quelqu'un sans son accord. La ligne Co-authored-by doit être séparée du titre par une ligne vide."
  },
  {
    id: "galaxy_brain", title: "Galaxy Brain", xp: 160, kind: "ext",
    desc: "Avoir 2 réponses acceptées dans des Discussions GitHub.",
    steps: [
      "Va sur des dépôts publics qui ont l'onglet Discussions (catégorie Q&A).",
      "Réponds sérieusement à des questions auxquelles tu sais répondre.",
      "C'est l'auteur de la question qui marque ta réponse comme acceptée."
    ],
    warn: "Répondre à tes propres questions avec un 2e compte est interdit et peut faire suspendre le compte."
  },
  {
    id: "starstruck", title: "Starstruck", xp: 200, kind: "ext",
    desc: "Recevoir 16 étoiles sur un dépôt.",
    steps: [
      "Soigne le README (capture d'écran, lien vers la démo).",
      "Active GitHub Pages pour une démo en ligne.",
      "Partage le projet là où il peut vraiment être utile."
    ],
    warn: "Pas d'échange ni d'achat d'étoiles : GitHub les retire et peut sanctionner le compte."
  },
  {
    id: "public_sponsor", title: "Public Sponsor", xp: 150, kind: "paid",
    desc: "Parrainer publiquement un développeur ou un projet via GitHub Sponsors.",
    steps: [
      "Choisis un projet open source que tu utilises vraiment.",
      "Clique sur « Sponsor », choisis un montant et laisse le parrainage public."
    ],
    warn: "Ce badge coûte de l'argent réel. Il est facultatif."
  }
];

const KIND_LABEL = { solo: ["solo", "Faisable seul"], ext: ["ext", "Besoin d'autres personnes"], paid: ["paid", "Payant"] };

/* ---------- État ---------- */
function defaultState() {
  return {
    version: SAVE_VERSION,
    completed: [],
    bonusXp: 0,
    sprints: 0,
    streak: { count: 0, lastDay: null },
    notesToday: { day: null, count: 0 },
    log: [],
    user: "", repo: "badgequest-offline", branch: "feat/quest-timer", coName: "", coEmail: "",
    sound: true, vibrate: true,
    timer: null // { endAt, pausedLeft, total, label }
  };
}

let state = loadState();
let timerInterval = null;
let warnedOneMinute = false;
let lastCommand = "";
let audioCtx = null;
let deferredInstall = null;

function normalizeState(raw) {
  const base = defaultState();
  if (!raw || typeof raw !== "object") return base;
  const s = Object.assign(base, raw);
  s.completed = Array.isArray(s.completed) ? s.completed.filter((id) => QUESTS.some((q) => q.id === id)) : [];
  s.log = Array.isArray(s.log) ? s.log.slice(0, 200) : [];
  // Ancien format : streak était un nombre
  if (typeof s.streak === "number") s.streak = { count: s.streak, lastDay: todayKey() };
  if (!s.streak || typeof s.streak !== "object") s.streak = base.streak;
  s.bonusXp = Number(s.bonusXp) || 0;
  s.sprints = Number(s.sprints) || 0;
  s.version = SAVE_VERSION;
  return s;
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return normalizeState(JSON.parse(raw));
  } catch (e) {
    console.warn("Sauvegarde locale illisible, on repart de zéro :", e);
  }
  return defaultState();
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    console.warn("Impossible d'enregistrer :", e);
  }
}

/* ---------- Outils ---------- */
const $ = (id) => document.getElementById(id);

function pad(n) { return String(n).padStart(2, "0"); }
function todayKey(d = new Date()) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function nowHHMM(d = new Date()) { return `${pad(d.getHours())}:${pad(d.getMinutes())}`; }
function yesterdayKey() { const d = new Date(); d.setDate(d.getDate() - 1); return todayKey(d); }

let toastTimer = null;
function toast(msg, isError = false) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.toggle("error", isError);
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}

function addLog(text) {
  state.log.unshift({ t: Date.now(), text: String(text).slice(0, 200) });
  state.log = state.log.slice(0, 200);
}

/* Série quotidienne : +1 si on agit un jour qui suit le précédent. */
function bumpStreak() {
  const today = todayKey();
  if (state.streak.lastDay === today) return;
  state.streak.count = state.streak.lastDay === yesterdayKey() ? state.streak.count + 1 : 1;
  state.streak.lastDay = today;
  if (state.streak.count > 1) toast(`🔥 Série de ${state.streak.count} jours !`);
}

function currentStreak() {
  const last = state.streak.lastDay;
  return last === todayKey() || last === yesterdayKey() ? state.streak.count : 0;
}

/* ---------- Son, vibration, notifications ---------- */
function unlockAudio() {
  if (audioCtx) return;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  try { audioCtx = new Ctx(); } catch (e) { audioCtx = null; }
}

function beep(times = 1, freq = 880) {
  if (!state.sound || !audioCtx) return;
  try {
    if (audioCtx.state === "suspended") audioCtx.resume();
    for (let i = 0; i < times; i++) {
      const t0 = audioCtx.currentTime + i * 0.3;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.15, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.25);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.26);
    }
  } catch (e) { /* audio indisponible : on ignore */ }
}

function vibrate(pattern) {
  const active = !navigator.userActivation || navigator.userActivation.hasBeenActive;
  if (state.vibrate && navigator.vibrate && active) {
    try { navigator.vibrate(pattern); } catch (e) { /* ignoré */ }
  }
}

function notify(title, body) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  try {
    if (navigator.serviceWorker && navigator.serviceWorker.controller) {
      navigator.serviceWorker.ready.then((reg) => reg.showNotification(title, { body, icon: "icons/icon-192.png" }));
    } else {
      new Notification(title, { body, icon: "icons/icon-192.png" });
    }
  } catch (e) { /* certains navigateurs mobiles refusent new Notification() */ }
}

/* ---------- Rendu ---------- */
function computeXp() {
  const questXp = QUESTS.reduce((sum, q) => (state.completed.includes(q.id) ? sum + q.xp : sum), 0);
  return questXp + state.bonusXp;
}

function renderStatus() {
  const xp = computeXp();
  const level = Math.floor(xp / XP_PER_LEVEL) + 1;
  const xpInLevel = xp % XP_PER_LEVEL;
  const pct = Math.round((xpInLevel / XP_PER_LEVEL) * 100);
  const name = LEVEL_NAMES[Math.min(level - 1, LEVEL_NAMES.length - 1)];
  const streak = currentStreak();
  const done = state.completed.length;
  const questPct = Math.round((done / QUESTS.length) * 100);

  $("status-bar").textContent = `Niveau ${level} • ${xp} XP • Série : ${streak} jour${streak > 1 ? "s" : ""}`;
  $("level-name").textContent = name;
  $("xp-fill").style.width = `${pct}%`;
  $("xp-fill").parentElement.setAttribute("aria-valuenow", String(pct));
  $("xp-next").textContent = `${xpInLevel} / ${XP_PER_LEVEL} XP avant le niveau ${level + 1}`;
  $("stat-quests").textContent = `${done}/${QUESTS.length}`;
  $("stat-pct").textContent = `${questPct} %`;
  $("stat-streak").textContent = `${streak} 🔥`;
  $("stat-sprints").textContent = String(state.sprints);
  $("quest-pct").textContent = `${questPct} %`;
  $("quest-fill").style.width = `${questPct}%`;
  return level;
}

function renderQuests() {
  const list = $("quest-list");
  const openIds = new Set([...list.querySelectorAll("details[open]")].map((d) => d.dataset.id));
  list.innerHTML = "";

  QUESTS.forEach((q) => {
    const checked = state.completed.includes(q.id);
    const li = document.createElement("li");
    li.className = `quest-item${checked ? " done" : ""}`;

    const main = document.createElement("label");
    main.className = "quest-main";

    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = checked;
    box.setAttribute("aria-label", `Quête ${q.title} terminée`);
    box.addEventListener("change", () => toggleQuest(q, box.checked));

    const body = document.createElement("div");
    body.className = "quest-body";
    const title = document.createElement("div");
    title.className = "quest-title";
    title.textContent = q.title;
    const desc = document.createElement("div");
    desc.className = "quest-desc";
    desc.textContent = q.desc;
    const tags = document.createElement("div");
    tags.className = "tags";
    const [cls, label] = KIND_LABEL[q.kind];
    tags.innerHTML = `<span class="tag xp">+${q.xp} XP</span><span class="tag ${cls}">${label}</span>`;
    body.append(title, desc, tags);
    main.append(box, body);

    const help = document.createElement("details");
    help.className = "quest-help";
    help.dataset.id = q.id;
    if (openIds.has(q.id)) help.open = true;
    const sum = document.createElement("summary");
    sum.textContent = "Comment faire ?";
    const ol = document.createElement("ol");
    q.steps.forEach((s) => { const it = document.createElement("li"); it.textContent = s; ol.appendChild(it); });
    const warn = document.createElement("div");
    warn.className = "warn-box";
    warn.textContent = `🔔 ${q.warn}`;
    help.append(sum, ol, warn);
    if (q.action) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "full";
      b.style.cssText = "margin:0 12px 12px;width:calc(100% - 24px)";
      b.textContent = q.action.label;
      b.addEventListener("click", () => { unlockAudio(); q.action.run(); $("timer-box").scrollIntoView({ behavior: "smooth", block: "center" }); });
      help.appendChild(b);
    }

    li.append(main, help);
    list.appendChild(li);
  });
}

function toggleQuest(q, checked) {
  unlockAudio();
  const before = renderStatus();
  if (checked && !state.completed.includes(q.id)) {
    state.completed.push(q.id);
    bumpStreak();
    addLog(`✅ Quête « ${q.title} » validée (+${q.xp} XP)`);
    beep(2, 1046);
    vibrate([60, 40, 60]);
    toast(`+${q.xp} XP • ${q.title} débloqué !`);
  } else if (!checked) {
    state.completed = state.completed.filter((id) => id !== q.id);
    addLog(`↩️ Quête « ${q.title} » décochée`);
  }
  saveState();
  const after = renderStatus();
  if (after > before) {
    const name = LEVEL_NAMES[Math.min(after - 1, LEVEL_NAMES.length - 1)];
    setTimeout(() => toast(`🎉 Niveau ${after} : ${name} !`), 900);
    beep(3, 1318);
  }
  renderQuests();
  renderLog();
}

function renderLog() {
  const list = $("log-list");
  list.innerHTML = "";
  if (!state.log.length) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = "Rien pour l'instant. Chaque quête, sprint et note s'affiche ici.";
    list.appendChild(li);
    return;
  }
  state.log.slice(0, 50).forEach((entry) => {
    const d = new Date(entry.t);
    const li = document.createElement("li");
    const time = document.createElement("time");
    time.dateTime = d.toISOString();
    time.textContent = `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${nowHHMM(d)}`;
    li.append(time, document.createTextNode(entry.text));
    list.appendChild(li);
  });
}

/* ---------- Chrono (basé sur l'heure de fin : reste juste même en arrière-plan) ---------- */
function formatTime(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
}

function secondsLeft() {
  const t = state.timer;
  if (!t) return null;
  if (t.pausedLeft != null) return t.pausedLeft;
  return (t.endAt - Date.now()) / 1000;
}

function renderTimer() {
  const el = $("countdown");
  const t = state.timer;
  const left = secondsLeft();
  el.classList.remove("warn", "urgent", "done");
  if (!t) {
    el.textContent = "05:00";
    $("timer-label").textContent = "Prêt";
    $("pause-btn").textContent = "⏸️ Pause";
    document.title = "BadgeQuest Offline";
    return;
  }
  el.textContent = formatTime(left);
  if (left <= 0) el.classList.add("done");
  else if (left <= 60) el.classList.add("urgent");
  else if (left <= 120) el.classList.add("warn");
  const paused = t.pausedLeft != null && left > 0;
  $("pause-btn").textContent = paused ? "▶️ Reprendre" : "⏸️ Pause";
  $("timer-label").textContent = left <= 0
    ? `${t.label} terminé`
    : `${t.label}${paused ? " (en pause)" : ""} • fin prévue à ${nowHHMM(new Date(Date.now() + left * 1000))}`;
  document.title = left > 0 ? `${formatTime(left)} • BadgeQuest` : "BadgeQuest Offline";
}

function tick() {
  const left = secondsLeft();
  if (left == null) return;
  if (left <= 60 && left > 0 && !warnedOneMinute && state.timer.total > 60) {
    warnedOneMinute = true;
    beep(1, 660);
    vibrate(200);
    toast("⚠️ Plus qu'une minute !", true);
  }
  if (left <= 0 && state.timer.pausedLeft == null) {
    finishCountdown();
    return;
  }
  renderTimer();
}

function startCountdown(seconds, label) {
  unlockAudio();
  clearInterval(timerInterval);
  warnedOneMinute = false;
  state.timer = { endAt: Date.now() + seconds * 1000, pausedLeft: null, total: seconds, label };
  addLog(`⏱️ ${label} lancé à ${nowHHMM()} (fin ${nowHHMM(new Date(state.timer.endAt))})`);
  saveState();
  renderLog();
  renderTimer();
  timerInterval = setInterval(tick, 250);
  toast(`${label} : c'est parti !`);
}

function finishCountdown() {
  clearInterval(timerInterval);
  const label = state.timer.label;
  state.timer.pausedLeft = 0;
  state.sprints += 1;
  state.bonusXp += BONUS.sprint;
  bumpStreak();
  addLog(`🏁 ${label} terminé à ${nowHHMM()} (+${BONUS.sprint} XP)`);
  saveState();
  renderTimer();
  renderStatus();
  renderLog();
  beep(3, 880);
  vibrate([300, 100, 300, 100, 300]);
  $("timer-box").classList.remove("flash");
  void $("timer-box").offsetWidth;
  $("timer-box").classList.add("flash");
  toast("⏰ Temps écoulé !", true);
  notify("⏰ Temps écoulé", `${label} terminé. Vérifie que l'issue ou la PR est bien fermée.`);
}

function togglePause() {
  const t = state.timer;
  if (!t || secondsLeft() <= 0) return;
  if (t.pausedLeft != null) {
    t.endAt = Date.now() + t.pausedLeft * 1000;
    t.pausedLeft = null;
    timerInterval = setInterval(tick, 250);
  } else {
    t.pausedLeft = secondsLeft();
    clearInterval(timerInterval);
  }
  saveState();
  renderTimer();
}

function resetCountdown() {
  clearInterval(timerInterval);
  state.timer = null;
  saveState();
  renderTimer();
}

function resumeTimerAfterLoad() {
  const t = state.timer;
  if (!t) return;
  if (t.pausedLeft != null) { renderTimer(); return; }
  if (secondsLeft() <= 0) {
    // Le chrono s'est terminé pendant que l'appli était fermée.
    finishCountdown();
    return;
  }
  warnedOneMinute = secondsLeft() <= 60;
  timerInterval = setInterval(tick, 250);
  renderTimer();
}

/* ---------- Générateur de commandes Git ---------- */
const clean = (v) => String(v || "").trim().replace(/["`$\\]/g, "");
const slug = (v) => clean(v).replace(/\s+/g, "-");

function cmdValues() {
  return {
    user: slug(state.user) || "VOTRE_PSEUDO",
    repo: slug(state.repo) || "badgequest-offline",
    branch: slug(state.branch) || "feat/quest-timer",
    coName: clean(state.coName) || "Prénom Nom",
    coEmail: clean(state.coEmail) || "email@exemple.com"
  };
}

const GIT_COMMANDS = {
  config: {
    hint: "À faire une seule fois par ordinateur. Mets l'e-mail vérifié de ton compte GitHub (ou ton adresse noreply, visible dans Settings > Emails).",
    build: (v) => `git config --global user.name "${v.user}"
git config --global user.email "ton-email-verifie@exemple.com"
git config --global init.defaultBranch main`
  },
  init: {
    hint: "Crée d'abord le dépôt PUBLIC vide sur github.com/new (sans README), puis lance ces commandes dans le dossier du projet.",
    build: (v) => `git init
git add .
git commit -m "feat: première version de BadgeQuest Offline"
git branch -M main
git remote add origin https://github.com/${v.user}/${v.repo}.git
git push -u origin main`
  },
  branch: {
    hint: "Modifie au moins un fichier avant le commit. Ensuite, ouvre le lien de comparaison pour créer la PR.",
    build: (v) => `git switch main
git pull
git switch -c ${v.branch}
# … fais ta modification, puis :
git add .
git commit -m "feat: amélioration du chrono"
git push -u origin ${v.branch}
# Ouvre la PR : https://github.com/${v.user}/${v.repo}/compare/${v.branch}?expand=1`
  },
  coauthor: {
    hint: "Seulement avec l'accord du co-auteur. Son e-mail doit être lié à son compte GitHub.",
    build: (v) => `git switch main
git pull
git switch -c ${v.branch}-coauteur
# … faites la modification ensemble, puis :
git add .
git commit -m "feat: amélioration écrite à deux" -m "Co-authored-by: ${v.coName} <${v.coEmail}>"
git push -u origin ${v.branch}-coauteur
# Ouvre la PR : https://github.com/${v.user}/${v.repo}/compare/${v.branch}-coauteur?expand=1`
  },
  sync: {
    hint: "Après avoir fusionné la PR sur GitHub : récupère main et supprime la branche locale.",
    build: (v) => `git switch main
git pull
git branch -d ${v.branch}`
  },
  check: {
    hint: "Badge absent ? L'e-mail affiché doit apparaître dans github.com/settings/emails.",
    build: () => `git config user.email
git log -3 --format="%h %an <%ae> %s"`
  }
};

let currentCmdKey = null;

function renderCommand() {
  if (!currentCmdKey) return;
  const def = GIT_COMMANDS[currentCmdKey];
  lastCommand = def.build(cmdValues());
  $("git-output").textContent = lastCommand;
  let hint = def.hint;
  if (!state.user.trim() && currentCmdKey !== "check") hint = "⚠️ Renseigne ton pseudo GitHub. " + hint;
  if (currentCmdKey === "coauthor" && (!state.coName.trim() || !state.coEmail.trim())) hint = "⚠️ Renseigne le nom et l'e-mail du co-auteur. " + hint;
  $("cmd-hint").textContent = hint;
  document.querySelectorAll("[data-cmd]").forEach((b) => b.classList.toggle("active", b.dataset.cmd === currentCmdKey));
}

function fallbackCopy(text) {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.cssText = "position:fixed;top:0;left:0;opacity:0;";
  document.body.appendChild(ta);
  ta.select();
  ta.setSelectionRange(0, text.length);
  let ok = false;
  try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
  document.body.removeChild(ta);
  return ok;
}

function selectOutput() {
  const range = document.createRange();
  range.selectNodeContents($("git-output"));
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
}

async function copyCommand() {
  if (!lastCommand) { toast("Choisis d'abord une commande.", true); return; }
  let ok = false;
  if (navigator.clipboard && window.isSecureContext) {
    try { await navigator.clipboard.writeText(lastCommand); ok = true; } catch (e) { ok = false; }
  }
  if (!ok) ok = fallbackCopy(lastCommand);
  if (ok) {
    toast("📋 Commande copiée !");
  } else {
    selectOutput();
    toast("Copie bloquée : le texte est sélectionné, fais Ctrl+C (ou Copier).", true);
  }
}

function setupGitHelper() {
  const fields = { "gh-user": "user", "gh-repo": "repo", "gh-branch": "branch", "co-name": "coName", "co-email": "coEmail" };
  Object.entries(fields).forEach(([id, key]) => {
    const input = $(id);
    input.value = state[key] || "";
    input.addEventListener("input", () => {
      state[key] = input.value;
      saveState();
      renderCommand();
    });
  });
  document.querySelectorAll("[data-cmd]").forEach((btn) => {
    btn.addEventListener("click", () => {
      currentCmdKey = btn.dataset.cmd;
      renderCommand();
    });
  });
  $("copy-cmd-btn").addEventListener("click", copyCommand);
}

/* ---------- Export / import ---------- */
function exportJson() {
  const data = JSON.stringify(Object.assign({ app: "BadgeQuest Offline", exportedAt: new Date().toISOString() }, state), null, 2);
  const blob = new Blob([data], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `badgequest-sauvegarde-${todayKey()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  addLog("💾 Progression exportée");
  saveState();
  renderLog();
  toast("💾 Sauvegarde téléchargée");
}

function importJson(file) {
  if (!file) return;
  if (file.size > 1024 * 1024) { toast("Fichier trop gros pour une sauvegarde.", true); return; }
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      if (!data || typeof data !== "object" || !Array.isArray(data.completed)) throw new Error("format");
      delete data.app;
      delete data.exportedAt;
      clearInterval(timerInterval);
      state = normalizeState(data);
      addLog("📥 Progression importée");
      saveState();
      renderAll();
      resumeTimerAfterLoad();
      toast("📥 Progression restaurée !");
    } catch (e) {
      toast("Ce fichier n'est pas une sauvegarde BadgeQuest valide.", true);
    }
  };
  reader.onerror = () => toast("Lecture du fichier impossible.", true);
  reader.readAsText(file);
}

let resetArmed = null;
function resetAll() {
  const btn = $("reset-all-btn");
  if (!resetArmed) {
    btn.textContent = "⚠️ Appuie encore pour confirmer";
    resetArmed = setTimeout(() => { resetArmed = null; btn.textContent = "🗑️ Tout réinitialiser"; }, 4000);
    return;
  }
  clearTimeout(resetArmed);
  resetArmed = null;
  btn.textContent = "🗑️ Tout réinitialiser";
  clearInterval(timerInterval);
  state = defaultState();
  saveState();
  renderAll();
  toast("Progression remise à zéro.");
}

/* ---------- Journal ---------- */
function setupLog() {
  $("log-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const input = $("log-input");
    const text = input.value.trim();
    if (!text) return;
    addLog(`📝 ${text}`);
    const today = todayKey();
    if (state.notesToday.day !== today) state.notesToday = { day: today, count: 0 };
    if (state.notesToday.count < BONUS.notesPerDay) {
      state.notesToday.count += 1;
      state.bonusXp += BONUS.note;
    }
    bumpStreak();
    input.value = "";
    saveState();
    renderLog();
    renderStatus();
  });
  $("clear-log-btn").addEventListener("click", () => {
    state.log = [];
    saveState();
    renderLog();
  });
}

/* ---------- PWA ---------- */
function setupPwa() {
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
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

function setupNotifications() {
  const btn = $("notif-btn");
  if (!("Notification" in window)) { btn.classList.add("hidden"); return; }
  const refresh = () => {
    if (Notification.permission === "granted") btn.textContent = "🔔 Notifications actives";
    else if (Notification.permission === "denied") btn.textContent = "🔕 Notifications bloquées";
  };
  refresh();
  btn.addEventListener("click", async () => {
    if (Notification.permission === "default") {
      try { await Notification.requestPermission(); } catch (e) { /* ignoré */ }
    } else if (Notification.permission === "denied") {
      toast("Autorise les notifications dans les réglages du navigateur.", true);
    }
    refresh();
  });
}

/* ---------- Démarrage ---------- */
function renderAll() {
  $("sound-toggle").checked = state.sound;
  $("vibrate-toggle").checked = state.vibrate;
  ["gh-user", "gh-repo", "gh-branch", "co-name", "co-email"].forEach((id, i) => {
    $(id).value = state[["user", "repo", "branch", "coName", "coEmail"][i]] || "";
  });
  renderStatus();
  renderQuests();
  renderTimer();
  renderLog();
  renderCommand();
}

function init() {
  $("start-5-btn").addEventListener("click", () => startCountdown(300, "Sprint Quickdraw 5 min"));
  $("start-3-btn").addEventListener("click", () => startCountdown(180, "Sprint 3 min"));
  $("pause-btn").addEventListener("click", togglePause);
  $("reset-btn").addEventListener("click", resetCountdown);
  $("sound-toggle").addEventListener("change", (e) => { state.sound = e.target.checked; unlockAudio(); saveState(); });
  $("vibrate-toggle").addEventListener("change", (e) => { state.vibrate = e.target.checked; saveState(); });
  $("export-btn").addEventListener("click", exportJson);
  $("import-file").addEventListener("change", (e) => { importJson(e.target.files[0]); e.target.value = ""; });
  $("reset-all-btn").addEventListener("click", resetAll);
  document.addEventListener("pointerdown", unlockAudio, { once: true });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });

  setupGitHelper();
  setupLog();
  setupPwa();
  setupNotifications();
  renderAll();
  resumeTimerAfterLoad();
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
else init();
