/* BadgeQuest Offline — « Ajuster avec mon profil GitHub » et origine de chaque badge affiché.
   Fichier chargé par index.html, dans l'ordre (voir js/README.md). */
"use strict";

/* ---------- Ajuster avec le vrai profil ----------
   Aucune API publique ne donne la liste des badges : la personne indique ce qu'elle voit sur son profil. */

/* Palier que les données publiques de la dernière synchro suffisent à montrer (0 si elles ne disent rien). */
function syncTier(q) {
  const d = state.sync && state.sync.data;
  if (!d || accountChanged()) return 0;
  const reached = (n) => q.tiers.filter((v) => Number(n) >= v).length;
  if (q.id === "pull_shark") return reached(d.mergedPrs);
  if (q.id === "starstruck") return reached(d.bestStars);
  if (q.id === "quickdraw") return d.quickdraw === true ? 1 : 0;
  if (q.id === "pair_extraordinaire") return d.coCommits > 0 ? 1 : 0;
  return 0;
}

/* D'où vient ce qui est affiché : vérifié sur le profil, calculé, estimé, ou noté à la main. */
function sourceLabel(q) {
  const ti = tierIndex(q);
  if (!ti) return "";
  const seen = state.confirmed[q.id];
  if (seen >= ti) return T("Vérifié sur ton profil");
  if (syncTier(q) < ti) return T("Noté par toi");
  if (seen != null) return T("Calculé, à vérifier sur ton profil");
  return q.id === "pair_extraordinaire" ? T("Estimé") : T("Calculé");
}

/* Renvoie l'état ajusté, sans toucher à l'actuel. Un palier montré par les données publiques n'est jamais retiré :
   GitHub affiche parfois un badge en retard, et la synchro suivante le remettrait. */
function adjustedState(choices) {
  const next = normalizeState(JSON.parse(JSON.stringify(state)));
  QUESTS.forEach((q) => {
    const seen = choices[q.id];
    if (seen === null) { delete next.confirmed[q.id]; return; }
    if (!Number.isInteger(seen) || seen < 0 || seen > maxTier(q)) return;
    next.confirmed[q.id] = seen;
    const tier = Math.max(seen, syncTier(q));
    const n = next.counts[q.id] || 0;
    next.completed = next.completed.filter((id) => id !== q.id);
    if (!tier) {
      if (q.tiers) next.counts[q.id] = Math.min(n, q.tiers[0] - 1);
      return;
    }
    next.completed.push(q.id);
    next.steps[q.id] = q.steps.map(() => true);
    if (q.tiers) next.counts[q.id] = Math.min(Math.max(n, q.tiers[tier - 1]), tier < q.tiers.length ? q.tiers[tier] - 1 : Infinity);
  });
  return next;
}

function openAdjust() {
  const rows = $("adjust-rows");
  rows.innerHTML = "";
  QUESTS.forEach((q) => {
    const label = document.createElement("label");
    label.className = "adjust-row";
    const name = document.createElement("span");
    name.textContent = q.title;
    const sel = document.createElement("select");
    sel.dataset.id = q.id;
    const names = q.tiers ? q.tiers.map((_, i) => (i ? `${tierName(i)} (x${i + 1})` : tierName(i))) : [T("Obtenu")];
    // « Pas vérifié » par défaut : enregistrer sans regarder ne doit rien marquer comme vérifié.
    sel.add(new Option(T("Pas vérifié"), ""));
    [T("Pas affiché"), ...names].forEach((txt, i) => sel.add(new Option(txt, String(i))));
    const seen = state.confirmed[q.id];
    sel.value = seen == null ? "" : String(seen);
    label.append(name, sel);
    rows.appendChild(label);
  });
  const user = slug(state.user);
  const link = $("adjust-link");
  link.classList.toggle("hidden", !user);
  if (user) link.href = PROFILE_URL(user);
  const dlg = $("adjust-dialog");
  if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
}

function closeAdjust(save) {
  const dlg = $("adjust-dialog");
  if (save) {
    const choices = {};
    dlg.querySelectorAll("select").forEach((s) => { choices[s.dataset.id] = s.value === "" ? null : Number(s.value); });
    installState(adjustedState(choices), T("🎯 Badges ajustés avec le profil GitHub"), T("🎯 C'est ajusté avec ton profil"));
  }
  if (dlg.close) dlg.close(); else dlg.removeAttribute("open");
}

function setupAdjust() {
  $("adjust-btn").addEventListener("click", openAdjust);
  $("adjust-save-btn").addEventListener("click", () => closeAdjust(true));
  $("adjust-cancel-btn").addEventListener("click", () => closeAdjust(false));
}
