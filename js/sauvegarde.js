/* BadgeQuest Offline — Export / import, sauvegarde automatique chaque semaine et journal.
   Fichier chargé par index.html, dans l'ordre (voir js/README.md). */
"use strict";

/* ---------- Export / import ---------- */
let exportAwaitingConfirm = false;

function focusSaveTarget(ids) {
  for (const id of ids) {
    const el = $(id);
    if (el && !el.hidden && !el.closest(".hidden") && typeof el.focus === "function") {
      try { el.focus(); } catch (_) {}
      return;
    }
  }
}

function exportJson(auto = false) {
  const fromReminder = !!(document.activeElement && document.activeElement.id === "backup-now-btn");
  const data = JSON.stringify(Object.assign({ app: "BadgeQuest Offline", exportedAt: new Date().toISOString() }, state), null, 2);
  let url = null;
  try {
    const blob = new Blob([data], { type: "application/json" });
    url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `badgequest-sauvegarde-${todayKey()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  } catch (e) {
    if (url) try { URL.revokeObjectURL(url); } catch (_) {}
    exportAwaitingConfirm = false;
    renderBackup();
    if (fromReminder) focusSaveTarget(["backup-now-btn", "export-btn"]);
    toast(T("Export impossible ou bloqué par ce navigateur. Réessaie."), true);
    return false;
  }
  setTimeout(() => { try { URL.revokeObjectURL(url); } catch (_) {} }, 1000);
  // Ne pas marquer lastAt avant confirmation fiable : un téléchargement peut être annulé ou bloqué.
  exportAwaitingConfirm = true;
  renderBackup();
  if (fromReminder || !document.activeElement || document.activeElement === document.body) {
    focusSaveTarget(["backup-confirm-btn", "export-btn"]);
  }
  toast(auto ? T("💾 Sauvegarde lancée : vérifie le fichier puis confirme.") : T("💾 Téléchargement lancé : vérifie le fichier puis confirme."));
  return true;
}

function confirmExport() {
  exportAwaitingConfirm = false;
  const previousLastAt = state.backup.lastAt;
  const previousLog = state.log.slice();
  state.backup.lastAt = Date.now();
  addLog(T("💾 Sauvegarde confirmée"));
  if (!saveState()) {
    state.backup.lastAt = previousLastAt;
    state.log = previousLog;
    renderLog();
    renderBackup();
    focusSaveTarget(["export-btn"]);
    toast(T("Enregistrement impossible : la date de sauvegarde n'a pas été mise à jour."), true);
    return false;
  }
  renderLog();
  renderBackup();
  focusSaveTarget(["export-btn"]);
  toast(T("Date de sauvegarde mise à jour."));
  return true;
}

function dismissExport() {
  exportAwaitingConfirm = false;
  renderBackup();
  focusSaveTarget(["backup-now-btn", "export-btn"]);
  toast(T("Sauvegarde non enregistrée comme réussie."));
}

/* ---------- Rappel de sauvegarde chaque semaine ----------
   Aucun téléchargement surprise sur pointerdown/keydown : on affiche un rappel discret
   avec action explicite et confirmation avant de mettre à jour la date. */
const BACKUP_EVERY_MS = 7 * 24 * 60 * 60 * 1000;

const backupDue = (lastAt, now = Date.now()) => !lastAt || now - lastAt >= BACKUP_EVERY_MS;

function autoBackupIfDue(now = Date.now()) {
  if (!state.backup.auto || !backupDue(state.backup.lastAt, now)) return false;
  return exportJson(true) !== false;
}

function armAutoBackup() {
  renderBackup();
}

function renderBackup() {
  const b = state.backup;
  $("backup-toggle").checked = b.auto;
  const el = $("backup-status");
  const day = (ms) => formatDay(new Date(ms).toISOString());
  renderRescue();
  if (!b.lastAt) el.textContent = T("Aucune sauvegarde confirmée pour l'instant.");
  else el.textContent = T("Dernier export confirmé le {date}", { date: day(b.lastAt) }) + (b.auto ? T(" • prochaine vers le {date}", { date: day(b.lastAt + BACKUP_EVERY_MS) }) : "");
  const rem = $("backup-reminder");
  if (rem) rem.classList.toggle("hidden", !(b.auto && backupDue(b.lastAt) && !exportAwaitingConfirm));
  const cfm = $("backup-confirm-row");
  if (cfm) cfm.classList.toggle("hidden", !exportAwaitingConfirm);
}

function setupBackup() {
  $("backup-toggle").addEventListener("change", (e) => {
    const prevAuto = state.backup.auto;
    state.backup.auto = e.target.checked;
    if (!saveState()) {
      state.backup.auto = prevAuto;
      renderBackup();
      toast(T("Enregistrement impossible : réglage du rappel non modifié."), true);
      return;
    }
    renderBackup();
    toast(state.backup.auto ? T("💾 Rappel de sauvegarde chaque semaine activé") : T("Rappel de sauvegarde coupé"));
  });
  const nowBtn = $("backup-now-btn");
  if (nowBtn) nowBtn.addEventListener("click", () => exportJson(false));
  const cfmBtn = $("backup-confirm-btn");
  if (cfmBtn) cfmBtn.addEventListener("click", confirmExport);
  const disBtn = $("backup-dismiss-btn");
  if (disBtn) disBtn.addEventListener("click", dismissExport);
  renderBackup();
  document.addEventListener("visibilitychange", () => { if (!document.hidden) renderBackup(); });
}
function hasUnsafeKeys(o, d = 0) {
  if (d > 24 || !o || typeof o !== "object") return d > 24;
  if (Array.isArray(o)) return o.some((x) => hasUnsafeKeys(x, d + 1));
  for (const k of Object.getOwnPropertyNames(o)) {
    if (k === "__proto__" || k === "constructor" || k === "prototype") return true;
    if (hasUnsafeKeys(o[k], d + 1)) return true;
  }
  return false;
}

/* Lit une sauvegarde sans toucher à l'état : renvoie l'état prêt à installer, ou lance une erreur. */
function parseBackup(text) {
  const data = JSON.parse(text);
  if (!isObj(data) || hasUnsafeKeys(data) || !Array.isArray(data.completed)) throw new Error("format");
  const rawVer = data.version;
  if (typeof rawVer === "number" || (typeof rawVer === "string" && /^\d+(\.\d+)?$/.test(rawVer.trim()))) {
    const numVer = Number(rawVer);
    if (Number.isFinite(numVer) && numVer > SAVE_VERSION) {
      const err = new Error("future_version");
      err.code = "FUTURE_VERSION";
      err.fileVersion = rawVer;
      throw err;
    }
  }
  delete data.app;
  delete data.exportedAt;
  return normalizeState(data);
}

/* ---------- Copie de secours ----------
   Gardée à part avant tout remplacement (import, réinitialisation), pour pouvoir revenir en arrière. */
const RESCUE_KEY = `${STORAGE_KEY}_secours`;

function keepRescue() {
  try {
    localStorage.setItem(RESCUE_KEY, JSON.stringify({ at: Date.now(), state }));
    return true;
  } catch (e) {
    console.warn("Copie de secours impossible :", e);
    return false;
  }
}

function readRescue() {
  try {
    const r = JSON.parse(localStorage.getItem(RESCUE_KEY));
    return isObj(r) && isObj(r.state) && cleanTime(r.at) ? { at: r.at, state: normalizeState(r.state) } : null;
  } catch (e) { return null; }
}

function rawRescue() {
  try { return localStorage.getItem(RESCUE_KEY); } catch (e) { return null; }
}

function putRescue(raw) {
  try { if (raw) localStorage.setItem(RESCUE_KEY, raw); else localStorage.removeItem(RESCUE_KEY); } catch (e) { /* stockage bloqué */ }
}

function renderRescue() {
  const r = readRescue();
  $("rescue-row").classList.toggle("hidden", !r);
  if (r) $("rescue-text").textContent = T("Copie de secours du {date} à {time}.", { date: formatDay(new Date(r.at).toISOString()), time: nowHHMM(new Date(r.at)) });
}

/* Remplace tout l'état. La progression d'avant devient la copie de secours. */
function installState(next, logText, message) {
  const oldRescue = rawRescue();
  if (!keepRescue()) { toast(T("Copie de secours impossible : rien n'a été remplacé."), true); return false; }
  const previous = state;
  clearInterval(timerInterval);
  state = next;
  if (logText) addLog(logText);
  if (!saveState()) { // rien d'enregistré : on ne fait pas croire que c'est remplacé
    state = previous;
    putRescue(oldRescue);
    renderAll();
    if (state.timer && secondsLeft() > 0) resumeTimerAfterLoad();
    toast(T("Enregistrement impossible : rien n'a été remplacé."), true);
    return false;
  }
  renderAll();
  resumeTimerAfterLoad();
  toast(message);
  return true;
}

function undoReplace() {
  const r = readRescue();
  if (r) installState(r.state, null, T("↩️ Progression d'avant remise en place"));
}

/* Résumé d'un état, pour comparer avant de remplacer. */
function summaryOf(s) {
  const current = state;
  state = s;
  try {
    return [
      [T("Badges obtenus"), `${QUESTS.filter(isDone).length} / ${QUESTS.length}`],
      [T("XP"), String(computeXp())],
      [T("Lignes du journal"), String(s.log.length)],
      [T("Pseudo GitHub"), slug(s.user) || "–"]
    ];
  } finally { state = current; }
}

let pendingImport = null;
function askImport(next) {
  pendingImport = next;
  const before = summaryOf(state), after = summaryOf(next);
  const body = $("import-rows");
  body.innerHTML = "";
  before.forEach(([label, value], i) => {
    const tr = document.createElement("tr");
    const th = document.createElement("th");
    th.scope = "row";
    th.textContent = label;
    tr.appendChild(th);
    [value, after[i][1]].forEach((v) => { const td = document.createElement("td"); td.textContent = v; tr.appendChild(td); });
    body.appendChild(tr);
  });
  const dlg = $("import-dialog");
  if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
  $("import-cancel-btn").focus();
}

function closeImport(accept) {
  const next = pendingImport;
  pendingImport = null;
  const dlg = $("import-dialog");
  if (dlg.close) dlg.close(); else dlg.removeAttribute("open");
  if (accept && next) installState(next, T("📥 Progression importée"), T("📥 Progression restaurée !"));
}

function setupImport() {
  $("import-ok-btn").addEventListener("click", () => closeImport(true));
  $("import-cancel-btn").addEventListener("click", () => closeImport(false));
  $("import-dialog").addEventListener("cancel", () => { pendingImport = null; }); // touche Échap
  $("rescue-btn").addEventListener("click", undoReplace);
}

function importJson(file) {
  if (!file) return;
  if (file.size > 1024 * 1024) { toast(T("Fichier trop gros pour une sauvegarde."), true); return; }
  const reader = new FileReader();
  reader.onload = () => {
    let next;
    try { next = parseBackup(reader.result); } catch (e) {
      if (e && e.code === "FUTURE_VERSION") {
        toast(T("Cette sauvegarde vient d'une version plus récente ({v}) : mets BadgeQuest à jour avant de l'importer.", { v: String(e.fileVersion) }), true);
      } else {
        toast(T("Ce fichier n'est pas une sauvegarde BadgeQuest valide."), true);
      }
      return;
    }
    askImport(next);
  };
  reader.onerror = () => toast(T("Lecture du fichier impossible."), true);
  reader.readAsText(file);
}

let resetArmed = null;
function resetAll() {
  const btn = $("reset-all-btn");
  if (!resetArmed) {
    btn.textContent = T("⚠️ Appuie encore pour confirmer");
    resetArmed = setTimeout(() => { resetArmed = null; btn.textContent = T("🗑️ Tout réinitialiser"); }, 4000);
    return;
  }
  clearTimeout(resetArmed);
  resetArmed = null;
  btn.textContent = T("🗑️ Tout réinitialiser");
  installState(defaultState(), null, T("Progression remise à zéro."));
}

/* ---------- Journal ---------- */
const LOG_RESCUE_KEY = `${STORAGE_KEY}_journal_secours`;

function keepLogRescue() {
  try {
    localStorage.setItem(LOG_RESCUE_KEY, JSON.stringify({ at: Date.now(), log: state.log.slice() }));
    return true;
  } catch (e) {
    console.warn("Copie de secours du journal impossible :", e);
    return false;
  }
}

function readLogRescue() {
  try {
    const r = JSON.parse(localStorage.getItem(LOG_RESCUE_KEY));
    if (!isObj(r) || !cleanTime(r.at) || !Array.isArray(r.log)) return null;
    const log = r.log
      .filter((e) => isObj(e) && cleanTime(e.t) && cleanText(e.text))
      .slice(0, 200)
      .map((e) => ({ t: cleanTime(e.t), text: cleanText(e.text) }));
    return log.length ? { at: r.at, log } : null;
  } catch (e) { return null; }
}

function rawLogRescue() {
  try { return localStorage.getItem(LOG_RESCUE_KEY); } catch (e) { return null; }
}

function putLogRescue(raw) {
  try { if (raw) localStorage.setItem(LOG_RESCUE_KEY, raw); else localStorage.removeItem(LOG_RESCUE_KEY); } catch (e) { /* stockage bloqué */ }
}

function renderLogRescue() {
  const row = $("log-rescue-row");
  if (!row) return;
  const r = readLogRescue();
  row.classList.toggle("hidden", !r);
  if (r) {
    const txt = $("log-rescue-text");
    if (txt) txt.textContent = T("Journal sauvegardé le {date} à {time}.", { date: formatDay(new Date(r.at).toISOString()), time: nowHHMM(new Date(r.at)) });
  }
}

function restoreLogRescue() {
  const r = readLogRescue();
  if (!r) return false;
  const prevLog = state.log.slice();
  state.log = r.log.slice();
  if (!saveState()) {
    state.log = prevLog;
    renderLog();
    toast(T("Enregistrement impossible : journal non restauré."), true);
    return false;
  }
  renderLog();
  renderLogRescue();
  toast(T("↩️ Journal restauré"));
  return true;
}

let clearLogArmed = null;
function setupLog() {
  $("log-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const input = $("log-input");
    const text = input.value.trim();
    if (!text) return;
    const prevLog = state.log.slice();
    const prevNotesToday = { ...state.notesToday };
    const prevBonusXp = state.bonusXp;
    const prevStreak = { ...state.streak };
    addLog(`📝 ${text}`);
    const today = todayKey();
    if (state.notesToday.day !== today) state.notesToday = { day: today, count: 0 };
    if (state.notesToday.count < BONUS.notesPerDay) {
      state.notesToday.count += 1;
      state.bonusXp += BONUS.note;
    }
    const streakChanged = state.streak.lastDay !== today;
    if (streakChanged) {
      state.streak.count = state.streak.lastDay === yesterdayKey() ? state.streak.count + 1 : 1;
      state.streak.lastDay = today;
    }
    if (!saveState()) {
      state.log = prevLog;
      state.notesToday = prevNotesToday;
      state.bonusXp = prevBonusXp;
      state.streak = prevStreak;
      renderLog();
      renderStatus();
      toast(T("Enregistrement impossible : note conservée."), true);
      return;
    }
    input.value = "";
    if (streakChanged && state.streak.count > 1) toast(T("🔥 Série de {n} jours !", { n: state.streak.count }));
    renderLog();
    renderStatus();
  });
  const logRescueBtn = $("log-rescue-btn");
  if (logRescueBtn) logRescueBtn.addEventListener("click", restoreLogRescue);
  $("clear-log-btn").addEventListener("click", () => {
    if (!state.log.length) return;
    const btn = $("clear-log-btn");
    if (!clearLogArmed) {
      btn.textContent = T("Confirmer ?");
      clearLogArmed = setTimeout(() => { clearLogArmed = null; btn.textContent = T("Vider"); }, 4000);
      return;
    }
    clearTimeout(clearLogArmed);
    clearLogArmed = null;
    btn.textContent = T("Vider");
    const oldLogRescue = rawLogRescue();
    const prevLog = state.log.slice();
    if (!keepLogRescue()) {
      toast(T("Copie de secours impossible : journal conservé."), true);
      return;
    }
    state.log = [];
    if (!saveState()) {
      state.log = prevLog;
      putLogRescue(oldLogRescue);
      renderLog();
      renderLogRescue();
      toast(T("Enregistrement impossible : journal conservé."), true);
      return;
    }
    renderLog();
    renderLogRescue();
    renderBackup();
    toast(T("Journal vidé (copie de secours gardée)."));
  });
  renderLogRescue();
}
