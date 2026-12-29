/* BadgeQuest Offline — tests automatiques.
   Ouvre index.html?test dans un cadre, puis vérifie les fonctions principales.
   À lancer dans le navigateur (tests.html) ou en ligne de commande (node tests/run.mjs). */
"use strict";

const results = [];
const tests = [];
const test = (name, fn) => tests.push({ name, fn });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function assert(cond, msg) { if (!cond) throw new Error(msg || "assertion fausse"); }
function equal(a, b, msg) {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg || "valeurs différentes"} : attendu ${JSON.stringify(b)}, obtenu ${JSON.stringify(a)}`);
}

let w, t; // fenêtre de l'appli et API de test
const $ = (id) => w.document.getElementById(id);
const pageErrors = [];

function loadApp() {
  return new Promise((resolve) => {
    try { localStorage.removeItem("badgequest_test"); } catch (e) { /* ignoré */ }
    const frame = document.getElementById("app");
    frame.onload = () => {
      w = frame.contentWindow;
      t = w.__BQ_TEST__;
      w.addEventListener("error", (e) => pageErrors.push(e.message));
      resolve();
    };
    frame.src = "index.html?test";
  });
}

/* Remet l'appli à zéro entre deux tests. */
function freshState() {
  w.clearInterval(t.timerInterval); t.state = t.defaultState(); t.state.lang = "fr"; t.saveState(); t.renderAll();
}

/* ---------- Les tests ---------- */

test("La page se charge sans erreur JavaScript", () => {
  equal(pageErrors, [], "erreurs");
  assert(typeof t.init === "function", "le code de l'appli (js/) n'est pas chargé");
});

test("Les 7 badges s'affichent sur l'accueil", () => {
  equal(w.document.querySelectorAll("#badge-shelf .shelf-item").length, 7, "nombre de badges");
  equal(w.document.querySelectorAll("#quest-list .quest-item").length, 7, "nombre de quêtes");
});

test("Accessibilité : aucune célébration animée si la réduction des mouvements est active", () => {
  freshState();
  const originalMatchMedia = w.matchMedia;
  w.matchMedia = (query) => ({ matches: query === "(prefers-reduced-motion: reduce)", media: query });
  try {
    t.toggleQuest(t.questById("quickdraw"), true);
    equal(w.document.querySelectorAll(".confetti").length, 0, "aucun confetti");
    assert(!w.document.querySelector(".badge-logo.pop"), "aucune classe d'animation pop");
  } finally {
    w.matchMedia = originalMatchMedia;
    freshState();
  }
});

test("Règles du jeu : encadré présent, traduit, et Quickdraw demande un vrai travail", () => {
  freshState();
  const box = $("fair-play");
  assert(box && box.querySelectorAll("li").length === 5, "cinq règles");
  assert(!box.open, "replié au départ");
  const fr = box.textContent;
  w.setLang("en");
  try {
    box.querySelectorAll("summary, p, li").forEach((el) => assert(!fr.includes(el.textContent.trim()), `non traduit : ${el.textContent.trim()}`));
  } finally { w.setLang("fr"); }
  const q = t.questById("quickdraw");
  assert(q.steps[0].includes("vrai petit défaut") && q.warn.includes("vide"), "pas de fausse issue");
  equal(q.steps.length, q.en.steps.length, "étapes traduites");
});

test("Ta prochaine action : pseudo d'abord, puis une étape concrète", () => {
  freshState();
  const text = () => $("next-goal").textContent;
  assert(text().includes("Saisis ton pseudo GitHub"), "premier lancement");
  t.state.user = "Alice"; t.renderAll();
  equal(t.nextGoal().q.id, "pull_shark", "on commence par une vraie PR, pas par Quickdraw");
  assert(text().includes(t.questById("pull_shark").steps[0]), "première étape affichée");
  t.state.steps.pull_shark = [true]; t.renderAll();
  assert(text().includes(t.questById("pull_shark").steps[1]), "étape suivante affichée");
  assert($("action-box").contains($("daily-box")), "mission du jour dans le même bloc");
});

test("Ta prochaine action : palier le plus proche, jamais les étoiles ni le parrainage", () => {
  freshState();
  t.state.user = "Alice";
  t.state.completed = ["pull_shark", "yolo", "quickdraw"];
  t.state.counts = { pull_shark: 20, galaxy_brain: 1, starstruck: 15 };
  equal([t.nextGoal().q.id, t.nextGoal().pct], ["galaxy_brain", 50], "le plus avancé");
  t.state.completed.push("pair_extraordinaire", "galaxy_brain");
  t.state.counts = { pull_shark: 1024, pair_extraordinaire: 48, galaxy_brain: 32, starstruck: 15 };
  equal(t.nextGoal(), null, "ni Starstruck ni Public Sponsor");
  t.renderAll();
  assert($("next-goal").textContent.includes("Rien à faire de plus"), "message de fin");
  const en = Object.values(t.NEXT_ACTION).filter((x) => !(x in t.I18N_EN));
  equal(en, [], "actions traduites");
  freshState();
});

test("Ajuster avec mon profil : monte, redescend, et ne retire pas ce que la synchro montre", () => {
  freshState();
  t.state.user = "Alice";
  t.state.sync = { at: Date.now(), user: "Alice", data: { mergedPrs: 20, bestStars: 0, bestRepo: "", quickdraw: true, prs: [], coCommits: 0 } };
  t.state.counts = { pull_shark: 20, galaxy_brain: 9 };
  t.state.completed = ["pull_shark", "quickdraw", "yolo", "galaxy_brain"];
  const avant = JSON.stringify(t.state);
  const n = t.adjustedState({ pull_shark: 1, quickdraw: 0, yolo: 0, galaxy_brain: 1, pair_extraordinaire: 3, starstruck: 99 });
  equal(JSON.stringify(t.state), avant, "état actuel intact");
  equal([n.counts.pull_shark, n.completed.includes("quickdraw")], [20, true], "données publiques gardées");
  equal([n.completed.includes("yolo"), n.counts.galaxy_brain, n.counts.pair_extraordinaire], [false, 7, 24], "choix appliqués");
  equal(n.confirmed.starstruck, undefined, "palier impossible ignoré");
  equal(n.completed.length, new Set(n.completed).size, "pas de doublon");
  t.state = n;
  const src = (id) => t.sourceLabel(t.questById(id));
  equal([src("pull_shark"), src("galaxy_brain"), src("yolo")], ["Calculé, à vérifier sur ton profil", "Vérifié sur ton profil", ""], "origine affichée");
  t.state.confirmed = {}; t.state.completed.push("yolo");
  equal([src("pull_shark"), src("yolo")], ["Calculé", "Noté par toi"], "sans ajustement");
  freshState();
});

test("Ajuster avec mon profil : fenêtre, sauvegarde et anciennes sauvegardes", () => {
  freshState();
  t.state.user = "Alice"; t.renderAll();
  $("adjust-btn").click();
  equal(w.document.querySelectorAll("#adjust-rows select").length, 7, "sept badges");
  assert($("adjust-link").href.includes("/Alice?tab=achievements"), "lien vers le profil");
  const pick = (id, v) => { w.document.querySelector(`#adjust-rows select[data-id="${id}"]`).value = v; };
  assert([...w.document.querySelectorAll("#adjust-rows select")].every((s) => s.value === ""), "rien de prérempli");
  pick("yolo", "1"); pick("pull_shark", "2");
  $("adjust-cancel-btn").click();
  equal(t.state.completed, [], "annuler ne change rien");
  $("adjust-btn").click(); pick("yolo", "1"); pick("pull_shark", "2");
  $("adjust-save-btn").click();
  equal([t.state.completed.slice().sort(), t.state.counts.pull_shark], [["pull_shark", "yolo"], 16], "enregistré");
  assert(w.document.querySelector("#quest-list .tag.source").textContent === "Vérifié sur ton profil", "pastille sur la carte");
  equal(t.state.confirmed, { pull_shark: 2, yolo: 1 }, "seuls les choix faits sont vérifiés");
  equal(t.adjustedState({ yolo: null }).confirmed, { pull_shark: 2 }, "revenir à « Pas vérifié »");
  equal(t.parseBackup(JSON.stringify(t.state)).confirmed, t.state.confirmed, "repris dans la sauvegarde");
  equal(t.parseBackup('{"completed":["yolo"]}').confirmed, {}, "ancienne sauvegarde acceptée");
  equal(t.normalizeState({ completed: [], confirmed: { yolo: 9, inconnu: 1, pull_shark: "2", quickdraw: 0 } }).confirmed, { quickdraw: 0 }, "valeurs abîmées retirées");
  t.toggleQuest(t.questById("yolo"), false);
  equal("yolo" in t.state.confirmed, false, "décocher retire la vérification");
  freshState();
});

test("Cocher un badge donne de l'XP et le note dans le journal", () => {
  freshState();
  const before = t.computeXp();
  t.toggleQuest(t.questById('quickdraw'), true);
  equal(t.computeXp() - before, 120, "XP gagnée");
  assert(t.isDone(t.questById('quickdraw')), "Quickdraw devrait être obtenu");
  assert($("log-list").textContent.includes("Quickdraw"), "le journal devrait le mentionner");
  t.toggleQuest(t.questById('quickdraw'), false);
  equal(t.computeXp(), before, "XP après avoir décoché");
});

test("Paliers de Pull Shark (2, 16, 128, 1024)", () => {
  freshState();
  const tier = (n) => { t.state.counts.pull_shark = n; return t.tierIndex(t.questById('pull_shark')); };
  equal([tier(0), tier(1), tier(2), tier(15), tier(16), tier(128), tier(5000)], [0, 0, 1, 1, 2, 3, 4], "paliers");
});

test("Niveaux : 150 XP par niveau", () => {
  freshState();
  t.state.bonusXp = 310; t.renderStatus();;
  assert($("status-bar").textContent.startsWith("Niveau 3"), `barre d'état : ${$("status-bar").textContent}`);
});

test("Une sauvegarde abîmée ne casse pas l'appli", () => {
  const s = t.normalizeState({ completed: ['inconnu', 'yolo'], streak: 4, counts: { pull_shark: '7.9' }, theme: 'violet', lang: 'de' });
  equal(s.completed, ["yolo"], "badges inconnus retirés");
  equal(s.streak.count, 4, "ancienne série reprise");
  equal(s.counts.pull_shark, 7, "compteur arrondi");
  equal(s.theme, "auto", "thème invalide");
  equal(s.lang, null, "langue invalide");
  equal(t.normalizeState(null).completed, [], "sauvegarde vide");
});

test("Chrono : lancement, pause, reprise et remise à zéro", async () => {
  freshState();
  t.startCountdown(300, 'Sprint 3 min');
  assert(t.timerRunning(), "le chrono devrait tourner");
  t.togglePause();
  assert(!t.timerRunning(), "le chrono devrait être en pause");
  assert($("timer-label").textContent.includes("en pause"), "libellé de pause");
  t.togglePause();
  assert(t.timerRunning(), "le chrono devrait reprendre");
  t.resetCountdown();
  equal(t.state.timer, null, "chrono remis à zéro");
});

test("Chrono : la fin donne un sprint et de l'XP", async () => {
  freshState();
  t.startCountdown(1, 'Sprint 3 min');
  await sleep(1500);
  equal(t.state.sprints, 1, "sprints terminés");
  equal(t.state.bonusXp, 15, "XP du sprint");
});

test("Objectif du jour : même mission toute la journée, +20 XP une seule fois", () => {
  freshState();
  equal(t.dailyIndexFor('2026-12-11'), t.dailyIndexFor('2026-12-11'), "mission stable");
  const xp = t.computeXp();
  t.completeDaily(); t.completeDaily();;
  equal(t.computeXp() - xp, 20, "XP de l'objectif du jour");
  assert($("daily-done-btn").disabled, "bouton désactivé après validation");
});

test("Historique : seules les vraies PR GitHub sont gardées, plus récentes d'abord", () => {
  const prs = t.compactPrs([
    { number: 1, title: "A", html_url: "https://github.com/u/r/pull/1", repository_url: "https://api.github.com/repos/u/r", pull_request: { merged_at: "2026-12-01T10:00:00Z" } },
    { number: 2, title: "B", html_url: "javascript:alert(1)", repository_url: "https://api.github.com/repos/u/r", pull_request: { merged_at: "2026-12-02T10:00:00Z" } },
    { number: 3, title: "C", html_url: "https://github.com/u/r/pull/3", repository_url: "https://api.github.com/repos/u/r", pull_request: { merged_at: "2026-12-05T10:00:00Z" } }
  ]);
  equal(prs.map((p) => p.n), [3, 1], "PR gardées");
  equal(prs[0].repo, "u/r", "dépôt");
});

test("Graphique : PR comptées par semaine (lundi → dimanche)", () => {
  const counts = t.weeklyCounts([
    { at: "2026-12-07T09:00:00" }, { at: "2026-12-13T20:00:00" }, { at: "2026-12-14T08:00:00" }, { at: "2026-10-01T08:00:00" }
  ], new Date("2026-12-16T12:00:00")).map((x) => x.count);
  equal(counts.length, 8, "8 semaines");
  equal(counts.slice(-2), [2, 1], "deux dernières semaines");
  equal(counts.reduce((a, b) => a + b, 0), 3, "PR trop anciennes ignorées");
});


test("Quickdraw : dates valides, ordre chronologique et durée strictement inférieure à 5 min", () => {
  const start = "2026-12-20T10:00:00.000Z";
  assert(t.isQuickdrawItem({ created_at: start, closed_at: "2026-12-20T10:04:59.999Z" }), "4 min 59 doit être accepté");
  assert(!t.isQuickdrawItem({ created_at: start, closed_at: "2026-12-20T10:05:00.000Z" }), "5 min exactement doit être refusé");
  assert(!t.isQuickdrawItem({ created_at: "date invalide", closed_at: start }), "date invalide refusée");
  assert(!t.isQuickdrawItem({ created_at: "2026-12-20T10:01:00Z", closed_at: start }), "ordre inversé refusé");
  assert(!t.isQuickdrawItem({ created_at: start }), "date de fermeture absente refusée");
});

test("CSV statistiques : BOM UTF-8, formules neutralisées et échappement", () => {
  const csv = t.buildStatsCsv([{ start: new Date("2026-12-07T12:00:00Z"), count: 3 }]);
  equal(csv.charCodeAt(0), 0xFEFF, "BOM UTF-8");
  assert(csv.includes("Semaine;PR_fusionnees"), "en-tête CSV");
  equal(t.csvCell("=1+1"), "'=1+1", "formule = neutralisée");
  equal(t.csvCell("+1"), "'+1", "formule + neutralisée");
  equal(t.csvCell("-1"), "'-1", "formule - neutralisée");
  equal(t.csvCell("@SUM(A1)"), "'@SUM(A1)", "formule @ neutralisée");
  equal(t.csvCell("\t1"), "'\t1", "tabulation initiale neutralisée");
  equal(t.csvCell('a;"b'), '"a;""b"', "séparateur et guillemets échappés");
});

test("Graphique : écart S-1 placé après cette semaine et décimales localisées", () => {
  freshState();
  const now = new Date();
  const previous = new Date(now);
  previous.setDate(previous.getDate() - 7);
  t.state.user = "alice";
  t.state.sync = { at: Date.now(), user: "alice", data: {
    mergedPrs: 3,
    prs: [
      { at: now.toISOString() },
      { at: now.toISOString() },
      { at: previous.toISOString() }
    ],
    prsComplete: true, historyTotal: 3, historyFetched: 3,
    bestStars: 0, bestRepo: "", quickdraw: null, projectStars: 0, coCommits: 0
  } };
  t.renderSync();
  let summary = $("chart-summary").textContent;
  assert(summary.startsWith("2 cette semaine (+1 vs S-1) • 3 sur 8 semaines"), summary);
  assert(summary.includes("moy. 0,4/sem."), summary);
  const quickdrawChip = [...w.document.querySelectorAll("#sync-chips .sync-chip")].find((el) => el.textContent.includes("Quickdraw"));
  assert(quickdrawChip && quickdrawChip.firstElementChild.textContent === "?", "Quickdraw inconnu doit afficher ?");
  $("lang-btn").click();
  summary = $("chart-summary").textContent;
  assert(summary.startsWith("2 this week (+1 vs previous week) • 3 over 8 weeks"), summary);
  assert(summary.includes("avg. 0.4/wk"), summary);
  $("lang-btn").click();
  freshState();
});

test("Graphique : la meilleure semaine garde un contraste dédié dans chaque thème", () => {
  const root = w.document.documentElement;
  const previous = root.dataset.theme;
  const themes = ["dark", "light", "neon", "deep", "pastel", "auto"];
  const colors = [];
  themes.forEach((theme) => {
    root.dataset.theme = theme;
    const value = w.getComputedStyle(root).getPropertyValue("--bar-best").trim();
    const card = w.getComputedStyle(root).getPropertyValue("--card").trim();
    assert(/^#[0-9a-f]{6}$/i.test(value) && /^#[0-9a-f]{6}$/i.test(card), `${theme} : couleur ou fond non hexadécimal`);
    const luminance = (hex) => hex.match(/[0-9a-f]{2}/gi).map((part) => parseInt(part, 16) / 255).map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
    const l1 = luminance(value), l2 = luminance(card);
    const contrast = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    assert(contrast >= 3, `${theme} : contraste ${contrast.toFixed(2)} inférieur à 3`);
    colors.push(value.toLowerCase());
  });
  assert(colors[0] !== colors[1], "thèmes sombre et clair doivent utiliser des couleurs adaptées");
  assert(colors[2] !== colors[4], "néon et pastel doivent utiliser des couleurs adaptées");
  root.dataset.theme = previous;
});

test("Générateur Git : le pseudo et le dépôt sont insérés", () => {
  freshState();
  t.state.user = 'Ana'; t.state.repo = 'mon-depot'; t.currentCmdKey = 'branch'; t.renderCommand();;
  assert($("git-output").textContent.includes("github.com/Ana/mon-depot/compare"), "lien de PR");
  t.state.user = 'a"b`c'; t.renderCommand();
  assert(!/["`]b/.test($("git-output").textContent.split("compare")[0].slice(-30)), "caractères dangereux retirés");
});

test("Anglais : le bouton FR / EN change toute la page", () => {
  freshState();
  $("lang-btn").click();
  equal(w.document.documentElement.lang, "en", "langue de la page");
  assert($("status-bar").textContent.startsWith("Level"), `barre d'état : ${$("status-bar").textContent}`);
  assert(w.document.querySelector("#timer-box h2").textContent.includes("Quest timer"), "titre du chrono");
  $("lang-btn").click();
  equal(w.document.documentElement.lang, "fr", "retour au français");
  assert(w.document.querySelector("#timer-box h2").textContent.includes("Chrono de quête"), "titre du chrono en français");
});

test("Anglais : le texte d'aide Starstruck est traduit dans index.html", async () => {
  const response = await fetch("index.html", { cache: "no-store" });
  assert(response.ok, "index.html accessible");
  const html = await response.text();
  const helpText = "Les étoiles sont cherchées dans tous tes dépôts publics originaux (jusqu'à 1 000) ; Quickdraw dans tes 100 issues ou PR les plus récentes. Si la recherche des étoiles est incomplète, la valeur reste inconnue.";
  assert(html.includes(helpText), "index.html contient le texte d'aide français à jour");
  assert(t.I18N_EN[helpText]?.startsWith("Stars are checked"), "la traduction anglaise commence par « Stars are checked »");
});

test("Anglais : chaque texte du code a sa traduction", async () => {
  const files = [...w.document.querySelectorAll("script[src]")].map((s) => s.getAttribute("src")).filter((f) => f.startsWith("js/"));
  assert(files.length >= 10, `fichiers de code trouvés : ${files.length}`);
  const src = (await Promise.all(files.map(async (f) => (await fetch(f, { cache: "no-store" })).text()))).join("\n");
  const dict = t.I18N_EN;
  const keys = [...src.matchAll(/\bT\("((?:[^"\\]|\\.)*)"/g)].map((m) => JSON.parse(`"${m[1]}"`));
  assert(keys.length > 100, `trop peu de textes trouvés (${keys.length})`);
  const missing = [...new Set(keys)].filter((k) => !(k in dict));
  equal(missing, [], "textes sans traduction");
  const quests = t.QUESTS.filter((q) => !q.en || !q.en.desc || q.en.steps.length !== q.steps.length).map((q) => q.id);
  equal(quests, [], "quêtes sans traduction complète");
  equal(t.DAILY_MISSIONS.filter((m) => !m.en).length, 0, "missions sans traduction");
});

test("Partage : l'image 1080×1080 se dessine", async () => {
  freshState();
  const canvas = await t.drawShareCard();
  equal([canvas.width, canvas.height], [1080, 1080], "taille de l'image");
});

test("Hors ligne : le service worker met en cache tous les fichiers de la page", async () => {
  const sw = await (await fetch("sw.js", { cache: "no-store" })).text();
  const html = await (await fetch("index.html", { cache: "no-store" })).text();
  const used = [...html.matchAll(/(?:src|href)="([^":#?]+\.(?:js|css|json|png))"/g)].map((m) => m[1]).filter((f) => !f.startsWith("tests"));
  const missing = [...new Set(used)].filter((f) => !sw.includes(`"./${f}"`));
  equal(missing, [], "fichiers absents du cache");
  assert(/const CACHE = "badgequest-v\d+"/.test(sw), "version du cache");
});

test("Accessibilité : chaque bouton et champ a un nom", () => {
  const unnamed = [...w.document.querySelectorAll("button, input, select, textarea, a[href]")]
    .filter((el) => !el.closest(".hidden") && el.type !== "hidden")
    .filter((el) => {
      const label = el.getAttribute("aria-label") || el.textContent.trim() || (el.labels && el.labels.length && el.labels[0].textContent.trim()) || el.getAttribute("title");
      return !label;
    })
    .map((el) => el.id || el.outerHTML.slice(0, 60));
  equal(unnamed, [], "éléments sans nom");
});

test("Étoile : le bouton ouvre le dépôt et affiche le nombre d'étoiles", () => {
  freshState();
  assert($("star-btn").href.startsWith("https://github.com/DarkAngelDaoud/badgequest-offline"), "lien du bouton");
  t.state.sync = { at: Date.now(), user: 'x', data: { mergedPrs: 0, prs: [], bestStars: 0, projectStars: 7 } }; t.renderSync();;
  assert($("star-count").textContent.includes("7"), `compteur : ${$("star-count").textContent}`);
});

test("Raccourcis : le manifeste les déclare et l'appli les reconnaît", async () => {
  const m = await (await fetch("manifest.json", { cache: "no-store" })).json();
  equal(m.shortcuts.map((x) => x.url), ["./index.html?raccourci=sprint", "./index.html?raccourci=synchro", "./index.html?raccourci=objectif"], "raccourcis");
  for (const sc of m.shortcuts) {
    const r = await fetch(sc.icons[0].src, { cache: "no-store" });
    assert(r.ok, `icône manquante : ${sc.icons[0].src}`);
  }
  freshState();
  t.runShortcut('sprint');
  assert(t.timerRunning(), "le raccourci sprint devrait lancer le chrono");
  t.resetCountdown();
});

test("Fiche d'installation : identifiant inchangé et captures présentes", async () => {
  const m = await (await fetch("manifest.json", { cache: "no-store" })).json();
  equal(m.id, "./", "identifiant de l'appli");
  assert(m.screenshots.some((x) => x.form_factor === "wide") && m.screenshots.some((x) => x.form_factor === "narrow"), "captures téléphone et ordinateur");
  for (const x of m.screenshots) {
    const img = new Image(); img.src = x.src; await img.decode();
    equal(`${img.naturalWidth}x${img.naturalHeight}`, x.sizes, x.src);
  }
});

test("Thèmes : les 6 palettes s'appliquent et le choix est retenu", () => {
  freshState();
  $("theme-btn").click();
  assert(!$("theme-menu").classList.contains("hidden"), "le menu devrait s'ouvrir");
  equal(w.document.querySelectorAll("#theme-options input").length, 6, "nombre de thèmes");
  const bgs = new Set();
  ["light", "dark", "neon", "pastel", "deep"].forEach((id) => {
    w.document.querySelector(`#theme-options input[value="${id}"]`).click();
    equal(w.document.documentElement.dataset.theme, id, "thème appliqué");
    bgs.add(w.getComputedStyle(w.document.documentElement).getPropertyValue("--bg").trim());
  });
  equal(bgs.size, 5, "chaque thème a son fond");
  equal(JSON.parse(localStorage.getItem(t.STORAGE_KEY)).theme, "deep", "choix enregistré");
  equal(t.normalizeState({ completed: [], theme: 'arc-en-ciel' }).theme, "auto", "thème inconnu");
  equal(t.normalizeState({ completed: [], theme: "auto" }).theme, "auto", "choix auto existant préservé");
  equal(t.normalizeState({ completed: [], theme: "dark" }).theme, "dark", "choix sombre existant préservé");
});

test("Guide Galaxy Brain : liens vers des Discussions sans réponse", () => {
  freshState();
  const links = [...w.document.querySelectorAll('details.quest-help[data-id="galaxy_brain"] .galaxy-links a')];
  assert(links.length >= 5, `liens trouvés : ${links.length}`);
  assert(links.every((a) => a.href.startsWith("https://github.com/")), "liens vers GitHub uniquement");
  assert(links.slice(1).every((a) => decodeURIComponent(a.href).includes("is:unanswered") && a.href.includes("type=discussions")), "recherche des questions sans réponse");
});

test("Calendrier : une case par jour, colorée selon les PR", () => {
  freshState();
  const today = t.todayKey();
  t.state.sync = { at: Date.now(), user: "x", data: { mergedPrs: 3, bestStars: 0, prs: [
    { n: 1, title: "a", url: "https://github.com/u/r/pull/1", repo: "u/r", at: new Date().toISOString() },
    { n: 2, title: "b", url: "https://github.com/u/r/pull/2", repo: "u/r", at: new Date().toISOString() },
    { n: 3, title: "c", url: "https://github.com/u/r/pull/3", repo: "u/r", at: new Date(Date.now() - 3 * 864e5).toISOString() }
  ] } }; t.renderSync();;
  equal(t.prsByDay(t.state.sync.data.prs)[today], 2, "PR du jour");
  equal(w.document.querySelectorAll("#cal-grid .cal-col").length, 18, "18 semaines");
  equal(w.document.querySelectorAll("#cal-grid .cal-cell.l2").length, 1, "jour à 2 PR");
  equal(w.document.querySelectorAll("#cal-grid .cal-cell.l1").length, 1, "jour à 1 PR");
  assert($("cal-summary").textContent.startsWith("2 jours"), $("cal-summary").textContent);
  equal([0, 1, 2, 3, 6, 7].map((n) => t.calLevel(n)), [0, 1, 2, 2, 3, 4], "niveaux de couleur");
});

test("Série de contributions : jours d'affilée et record", () => {
  const now = new Date('2026-12-11T15:00:00');
  const st = (days) => t.contributionStreak(Object.fromEntries(days.map((d) => [d, 1])), now);
  equal(st(["2026-12-09", "2026-12-10", "2026-12-11"]), { current: 3, best: 3, today: true }, "série jusqu'à aujourd'hui");
  equal(st(["2026-12-09", "2026-12-10"]), { current: 2, best: 2, today: false }, "série jusqu'à hier (pas encore cassée)");
  equal(st(["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-10"]), { current: 1, best: 4, today: false }, "record plus ancien");
  equal(st(["2026-12-05"]).current, 0, "série cassée");
  equal(st(["2026-11-30", "2026-12-01"]).best, 2, "passage d'un mois à l'autre");
});

test("Profil public : badges estimés et lien partageable", async () => {
  freshState();
  equal(t.estimateTier('pull_shark', 1), 0, "1 PR : pas encore");
  equal(t.estimateTier('pull_shark', 20), 2, "20 PR : Bronze");
  equal(t.profileLink('Ada-Lovelace'), "https://darkangeldaoud.github.io/badgequest-offline/?profil=Ada-Lovelace", "lien");
  // Mon profil : la dernière synchro suffit, sans réseau
  t.state.user = 'Alice'; t.state.sync = { at: Date.now(), user: 'Alice', data: { mergedPrs: 20, bestStars: 3, bestRepo: 'demo', quickdraw: true, prs: [] } };
  await t.openProfile('Alice');
  assert($("profile-dialog").open, "la fenêtre du profil devrait être ouverte");
  const items = w.document.querySelectorAll("#profile-badges .profile-badge");
  equal(items.length, 3, "badges vérifiables");
  equal(w.document.querySelectorAll("#profile-badges .got").length, 2, "Pull Shark et Quickdraw obtenus");
  assert(items[0].textContent.includes("Bronze"), "palier Bronze affiché");
  t.closeProfile();
  // Profil d'un autre pseudo : API GitHub simulée
  const realFetch = w.fetch;
  w.fetch = async (url) => {
    const body = url.includes("/search/repositories")
      ? { total_count: 1, incomplete_results: false, items: [{ name: "lib", stargazers_count: 40, fork: false }] }
      : url.includes("/users/bob") ? { login: "Bob", name: "Bob Martin" }
      : url.includes("is%3Amerged") || url.includes("is:merged") ? { total_count: 1, incomplete_results: false, items: [] }
      : { total_count: 0, incomplete_results: false, items: [] };
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => body };
  };
  try {
    await t.openProfile('bob');
    equal($("profile-title").textContent, "Profil de Bob", "titre");
    equal(w.document.querySelectorAll("#profile-badges .got").length, 1, "seul Starstruck (40 étoiles)");
  } finally {
    w.fetch = realFetch;
    t.closeProfile();
  }
});

test("Starstruck public : recherche triée, forks exclus et pagination contrôlée", async () => {
  const realFetch = w.fetch;
  let calls = 0;
  w.fetch = async (url) => {
    calls++;
    const page = Number(/[?&]page=(\d+)/.exec(url)?.[1] || 1);
    const items = page === 1
      ? Array.from({ length: 100 }, (_, i) => ({ name: "fork-" + i, stargazers_count: 200 - i, fork: true }))
      : [{ name: "source", stargazers_count: 50, fork: false }];
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ total_count: 101, incomplete_results: false, items }) };
  };
  try {
    const best = await t.fetchPublicBestRepo("bob");
    equal(best, { stars: 50, name: "source" }, "dépôt original trouvé page 2 après les forks");
    equal(calls, 2, "pagination arrêtée au premier dépôt original");
  } finally {
    w.fetch = realFetch;
  }
  w.fetch = async () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({ total_count: 1, incomplete_results: true, items: [{ name: "maybe", stargazers_count: 99, fork: false }] }) });
  try {
    equal(await t.fetchPublicBestRepo("bob"), null, "résultat incomplet = inconnu");
  } finally {
    w.fetch = realFetch;
  }
  w.fetch = async () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({ total_count: 1, incomplete_results: false, items: [{ name: "missing-flag", stargazers_count: 99 }] }) });
  try {
    equal(await t.fetchPublicBestRepo("bob"), null, "champ fork absent = inconnu");
  } finally {
    w.fetch = realFetch;
  }
  w.fetch = async () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({ total_count: 0, items: [] }) });
  try {
    equal(await t.fetchPublicBestRepo("bob"), null, "indicateur incomplete_results absent = inconnu");
  } finally {
    w.fetch = realFetch;
  }
});

test("Amis suivis : une recherche Starstruck incomplète conserve la valeur précédente", async () => {
  freshState();
  t.state.friends = [{ user: "Eve", at: 0, error: "", data: { mergedPrs: 5, bestStars: 77, bestRepo: "ancien", bestStarsStale: false, prs: [] } }];
  const realFetch = w.fetch;
  w.fetch = async (url) => {
    if (url.includes("/users/eve")) return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ login: "Eve", name: "" }) };
    if (url.includes("/search/repositories")) return { ok: false, status: 403, headers: { get: () => null }, json: async () => ({ message: "rate limit" }) };
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ total_count: 8, incomplete_results: false, items: [] }) };
  };
  try {
    await t.refreshFriends();
    equal([t.state.friends[0].data.bestStars, t.state.friends[0].data.bestRepo, t.state.friends[0].data.bestStarsStale], [77, "ancien", true], "ancienne valeur conservée et marquée");
    const saved = t.normalizeState(JSON.parse(JSON.stringify(t.state)));
    equal(saved.friends[0].data.bestStarsStale, true, "marqueur conservé après normalisation");
    assert($("friend-list").textContent.includes("valeur précédente conservée"), "état ancien visible");
  } finally {
    w.fetch = realFetch;
  }
});

test("Amis suivis : ajout, classement, retrait et limite de 5", async () => {
  freshState();
  t.state.user = 'Alice'; t.state.sync = { at: Date.now(), user: 'Alice', data: { mergedPrs: 20, bestStars: 3, quickdraw: true, prs: [] } };
  const realFetch = w.fetch;
  w.fetch = async (url) => {
    const who = (/users\/([^/?]+)/.exec(url) || /author%3A([^+&]+)/.exec(url) || /user%3A([^+&]+)/.exec(url) || /author:([^+& ]+)/.exec(url) || [])[1] || "";
    if (who.toLowerCase() === "ghost") return { ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) };
    const prs = { carol: 40, dan: 2 }[who.toLowerCase()] || 0;
    const body = url.includes("/search/repositories")
      ? { total_count: 1, incomplete_results: false, items: [{ name: "x", stargazers_count: 1, fork: false }] }
      : url.includes("/search/") ? { total_count: prs, incomplete_results: false, items: [] }
      : { login: who.charAt(0).toUpperCase() + who.slice(1), name: "" };
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => body };
  };
  try {
    await t.addFriend('carol');
    await t.addFriend('@dan');
    await t.addFriend('ghost');
    await t.addFriend('alice');
    equal(t.state.friends.map((f) => f.user), ["Carol", "Dan"], "amis ajoutés (pas le pseudo inconnu, pas soi-même)");
    const names = [...w.document.querySelectorAll("#friend-list .friend-text strong")].map((e) => e.textContent);
    equal(names, ["Carol", "Alice (toi)", "Dan"], "classement par PR fusionnées");
    t.state.friends.push(...['e1','e2','e3'].map((u) => ({ user: u, data: null, at: 0, error: '' })));
    await t.addFriend('f6');
    equal(t.state.friends.length, 5, "5 amis au maximum");
    t.removeFriend('Dan');
    assert(!t.state.friends.some((f) => f.user === 'Dan'), "Dan retiré");
    equal(t.normalizeState(JSON.parse(JSON.stringify(t.state))).friends.length, 4, "amis gardés à la sauvegarde");
  } finally {
    w.fetch = realFetch;
  }
});

test("Pair Extraordinaire : seuls les co-auteurs humains comptent", () => {
  const c = (message) => ({ commit: { message } });
  equal(t.countHumanCoCommits([
    c("a\n\nCo-authored-by: Claude <noreply@anthropic.com>"),
    c("b\n\nCo-authored-by: Copilot <198982749+Copilot@users.noreply.github.com>"),
    c("c\n\nCo-authored-by: dependabot[bot] <49699333+dependabot[bot]@users.noreply.github.com>"),
    c("parle de co-authored-by sans co-auteur"),
    c("d\n\nCo-authored-by: Claude <noreply@anthropic.com>\nCo-authored-by: Sara <1+sara@users.noreply.github.com>")
  ]), 1, "un seul commit co-écrit avec une personne");
  equal(t.countHumanCoCommits(undefined), 0, "réponse vide");
});

test("Thème de fête (Lot 4) : saisons, fêtes marocaines, Mille Étoiles et choix manuel", async () => {
  freshState();
  localStorage.removeItem("badgequest-fete");
  localStorage.removeItem("badgequest-fete-offset");
  const at = (s) => t.feteFor(new Date(s));
  equal([at("2026-12-16T23:59"), at("2026-12-17T00:01"), at("2026-12-26T10:00"), at("2027-01-01T00:01"), at("2027-01-10T23:59"), at("2027-01-11T10:00"), at("2027-01-14T10:00"), at("2027-05-01T10:00"), at("2027-07-15T10:00"), at("2027-10-31T10:00")], ["hiver", "mille_etoiles", "mille_etoiles", "mille_etoiles", "mille_etoiles", "maroc", "yennayer", "printemps", "ete", "maroc"], "décor selon la date");
  const root = $("fetev").ownerDocument.documentElement;
  t.applyFete(new Date("2026-12-26T10:00")); equal(root.dataset.fete, "mille_etoiles", "décor Mille Étoiles posé");
  $("fete-on").checked = false; $("fete-on").dispatchEvent(new Event("change"));
  t.applyFete(new Date("2026-12-26T10:00")); equal(root.dataset.fete, undefined, "décor coupé par le réglage");
  localStorage.setItem("badgequest-fete", "0");
  t.applyFete(new Date("2026-12-26T10:00")); equal(root.dataset.fete, undefined, "migration héritée 0 reste désactivée");
  localStorage.setItem("badgequest-fete", "ramadan");
  t.applyFete(new Date("2026-12-26T10:00")); equal(root.dataset.fete, "ramadan", "choix manuel Ramadan actif");
  localStorage.setItem("badgequest-fete", "auto");
  localStorage.setItem("badgequest-fete-offset", "1");
  t.applyFete(new Date("2030-12-26T10:00")); equal(root.dataset.fete, "mille_etoiles", "ajustement lunaire +1");
  localStorage.setItem("badgequest-fete-offset", "0");
  t.applyFete(new Date("2030-12-26T10:00")); equal(root.dataset.fete, "ramadan", "ajustement lunaire 0");
  localStorage.removeItem("badgequest-fete");
  localStorage.removeItem("badgequest-fete-offset");
  t.applyFete(new Date("2027-01-12T10:00")); equal(root.dataset.fete, "hiver", "retour saison hiver");
  assert(!$("fete-choix").classList.contains("hidden"), "sélecteur accessible toute l'année");
  assert(!/2027/.test($("fetev").textContent), "pas d'année figée dans les vœux");
});

test("Alerte nouveau badge : la synchro signale les paliers franchis", () => {
  freshState();
  const data = (n) => ({ mergedPrs: n, bestStars: 0, bestRepo: "", prs: [], quickdraw: false, coCommits: 0 });
  t.applySync(data(20));
  equal(t.state.lastAlert, null, "pas d'alerte à la première synchro (rattrapage)");
  assert($("badge-alert").classList.contains("hidden"), "bandeau caché");
  t.applySync(data(130));
  equal(t.state.lastAlert.items, [{ id: "pull_shark", tier: 3 }], "Pull Shark Argent trouvé");
  assert(!$("badge-alert").classList.contains("hidden"), "bandeau affiché");
  assert($("badge-alert-text").textContent.includes("Pull Shark Argent"), $("badge-alert-text").textContent);
  t.applySync(data(131));
  equal(t.state.lastAlert.items[0].tier, 3, "pas de nouvelle alerte sans nouveau palier");
  $("badge-alert-close").click();
  assert($("badge-alert").classList.contains("hidden"), "bandeau fermé");
  equal(t.newBadges({ quickdraw: 0, yolo: 1 }, { quickdraw: 1, yolo: 1 }), [{ id: "quickdraw", tier: 1 }], "comparaison");
  equal(t.normalizeState({ completed: [], badgeAlert: false }).badgeAlert, false, "réglage gardé");
});

test("Sauvegarde auto : une fois par semaine, et le réglage est gardé", () => {
  freshState();
  const day = 864e5;
  equal([t.backupDue(null), t.backupDue(Date.now() - 3 * day), t.backupDue(Date.now() - 7 * day)], [true, false, true], "échéance");
  let exports = 0; const realExport = t.exportJson; t.exportJson = () => { exports++; t.state.backup.lastAt = Date.now(); t.renderBackup(); };
  try {
    equal(t.autoBackupIfDue(), true, "première sauvegarde");
    equal(t.autoBackupIfDue(), false, "pas deux fois la même semaine");
    equal(t.autoBackupIfDue(Date.now() + 8 * day), true, "semaine suivante");
    t.state.backup.auto = false;
    equal(t.autoBackupIfDue(Date.now() + 20 * day), false, "réglage coupé");
    equal(exports, 2, "nombre de téléchargements");
    assert($("backup-status").textContent.startsWith("Dernier export"), $("backup-status").textContent);
  } finally {
    t.exportJson = realExport;
  }
  equal(t.normalizeState({ completed: [], backup: { auto: false, lastAt: 'x' } }).backup, { auto: false, lastAt: null }, "sauvegarde abîmée");
});

test("Import : rien ne change sans accord, et le retour en arrière marche", () => {
  freshState();
  t.state.completed = ["yolo"]; t.state.bonusXp = 40; t.state.log = [{ t: Date.now(), text: "souvenir" }]; t.saveState();
  const before = JSON.stringify(t.state);
  for (const bad of ["", "{", "[]", "null", "5", '{"completed":1}', '{"completed":[],"__proto__":{"x":1}}']) {
    let refused = false;
    try { t.parseBackup(bad); } catch (e) { refused = true; }
    assert(refused, `fichier refusé : ${bad}`);
  }
  equal(JSON.stringify(t.state), before, "fichier refusé : état identique");
  t.askImport(t.parseBackup('{"completed":[]}'));
  assert($("import-dialog").hasAttribute("open"), "fenêtre de comparaison ouverte");
  equal($("import-rows").children.length, 4, "quatre lignes comparées");
  t.closeImport(false);
  equal(JSON.stringify(t.state), before, "annulé : état identique");
  t.askImport(t.parseBackup('{"completed":[]}'));
  t.closeImport(true);
  equal(t.state.completed, [], "accepté : état remplacé");
  assert(!$("rescue-row").classList.contains("hidden"), "copie de secours proposée");
  t.undoReplace();
  equal([t.state.completed, t.state.bonusXp, t.state.log.map((e) => e.text)], [["yolo"], 40, ["souvenir"]], "progression d'avant retrouvée");
  w.localStorage.removeItem(t.RESCUE_KEY);
});

test("Import : des champs abîmés ne provoquent plus d'erreur", () => {
  const junk = [null, 5, "x", [], {}, [null], { a: 1 }];
  for (const key of Object.keys(t.defaultState())) {
    for (const v of junk) {
      if (key === "completed" && !Array.isArray(v)) continue;
      if (key === "version" && typeof v === "number" && v > t.SAVE_VERSION) continue;
      freshState();
      const s = t.parseBackup(JSON.stringify(Object.assign({ completed: [] }, { [key]: v })));
      s.lang = "fr";
      t.state = s;
      try { t.renderAll(); } catch (e) { throw new Error(`${key} = ${JSON.stringify(v)} : ${e.message}`); }
    }
  }
  const s = t.parseBackup(JSON.stringify({ completed: [], log: [null, { t: "x" }, { t: 1, text: "ok" }], sync: { at: 1, user: "a", data: { mergedPrs: "x", prs: [null, { url: "javascript:alert(1)", at: "2026-01-01" }] } } }));
  equal([s.log.length, s.sync.data.prs.length, s.sync.data.mergedPrs], [1, 0, 0], "lignes abîmées retirées, liens douteux refusés");
  freshState();
});

test("Données illisibles : message visible et ancien contenu gardé", () => {
  freshState();
  const raw = '{"completed":["yolo"],"log":[{"t":1,"text":"souven';
  for (const bad of [raw, "5", "[1]"]) {
    w.localStorage.setItem(t.STORAGE_KEY, bad);
    t.state = t.loadState(); t.state.lang = "fr"; t.renderStorageAlert();
    equal(t.state.completed, [], "nouvel état");
    assert(!$("unreadable-alert").classList.contains("hidden"), "message affiché");
    t.saveState(); t.saveState();
    equal(w.localStorage.getItem(t.UNREADABLE_KEY), bad, "ancien contenu intact après plusieurs enregistrements");
  }
  $("unreadable-close").click();
  assert($("unreadable-alert").classList.contains("hidden"), "message fermé");
  equal(w.localStorage.getItem(t.UNREADABLE_KEY), "[1]", "toujours gardé après fermeture");
  w.localStorage.removeItem(t.UNREADABLE_KEY); w.localStorage.removeItem(`${t.UNREADABLE_KEY}_vu`);
  freshState(); t.renderStorageAlert();
  assert($("unreadable-alert").classList.contains("hidden"), "pas de message quand tout va bien");
});

test("Stockage plein : avertissement visible, puis retour à la normale", () => {
  freshState();
  const proto = w.Storage.prototype, real = proto.setItem;
  proto.setItem = () => { throw new w.DOMException("plein", "QuotaExceededError"); };
  try {
    equal(t.saveState(), false, "échec signalé");
    assert(!$("save-alert").classList.contains("hidden"), "bandeau affiché");
    $("save-alert-retry").click();
    assert(!$("save-alert").classList.contains("hidden"), "bandeau gardé tant que ça échoue");
  } finally { proto.setItem = real; }
  $("save-alert-retry").click();
  assert($("save-alert").classList.contains("hidden"), "bandeau retiré après un enregistrement réussi");
  equal(t.saveFailed, false, "état normal");
});

test("Premier lancement : aucun pseudo, aucune requête, aucun badge d'un autre", async () => {
  freshState();
  equal([t.state.user, $("sync-user").value, t.state.completed], ["", "", []], "départ vide");
  assert(!$("sync-invite").classList.contains("hidden"), "invitation affichée");
  const real = w.fetch; let calls = 0; w.fetch = () => { calls++; return Promise.reject(new Error("réseau")); };
  try { await t.syncGithub(false); await t.syncGithub(true); } finally { w.fetch = real; }
  equal([calls, t.state.sync], [0, null], "aucune lecture de GitHub sans pseudo");
  equal(t.normalizeState({ completed: [], user: "alice" }).user, "alice", "pseudo existant gardé");
  $("sync-user").value = "alice"; $("sync-user").dispatchEvent(new Event("input"));
  equal(t.state.user, "alice", "pseudo enregistré");
  assert($("sync-invite").classList.contains("hidden"), "invitation retirée");
  freshState();
});

test("Deux onglets : ce que l'autre enregistre est repris, pas écrasé", () => {
  freshState();
  const other = JSON.parse(JSON.stringify(t.state));
  other.log = [{ t: Date.now(), text: "note de l'autre onglet" }]; other.completed = ["yolo"];
  w.dispatchEvent(new w.StorageEvent("storage", { key: t.STORAGE_KEY, newValue: JSON.stringify(other) }));
  equal([t.state.completed, t.state.log[0].text], [["yolo"], "note de l'autre onglet"], "état repris");
  assert($("log-list").textContent.includes("note de l'autre onglet"), "affichage à jour");
  const kept = JSON.stringify(t.state);
  for (const bad of [null, "", "{", "5", "[]"]) equal(t.adoptSaved(bad), false, `contenu ignoré : ${bad}`);
  w.dispatchEvent(new w.StorageEvent("storage", { key: "autre", newValue: "{}" }));
  equal(JSON.stringify(t.state), kept, "rien d'autre ne change l'état");
  freshState();
});

test("Changement de pseudo : les badges de l'ancien compte ne suivent pas sans accord", async () => {
  const data = (n) => ({ mergedPrs: n, prs: [], bestStars: 0, bestRepo: "", quickdraw: false, quickUrl: "", projectStars: 0, coCommits: 0 });
  const start = () => { freshState(); t.state.user = "alice"; t.applySync(data(20)); t.state.log.unshift({ t: Date.now(), text: "souvenir" }); t.state.user = "bob"; t.saveState(); t.renderAll(); };
  const real = w.fetch;
  const reply = (o) => Promise.resolve({ ok: true, status: 200, headers: { get: () => null }, json: () => Promise.resolve(o) });
  let calls = 0; w.fetch = (u) => { calls++; return reply(/\/repos\?/.test(u) ? [] : { total_count: 0, items: [], stargazers_count: 0 }); };
  try {
    start();
    assert(t.accountChanged() && !$("sync-changed").classList.contains("hidden"), "changement signalé");
    await t.syncGithub(false);
    equal(calls, 0, "pas de synchro automatique du nouveau compte");
    await t.syncGithub(true);
    assert($("account-dialog").hasAttribute("open"), "question posée");
    equal(t.state.completed, ["pull_shark"], "rien n'a changé avant la réponse");
    t.closeAccount(null);
    equal([t.state.completed, t.state.sync.user], [["pull_shark"], "alice"], "annulé : rien ne change");
    await t.syncGithub(true); t.closeAccount("new");
    equal([t.state.completed, t.state.counts.pull_shark, t.state.sync.user], [[], 0, "bob"], "nouveau compte : badges remis à zéro");
    assert(t.state.log.some((e) => e.text === "souvenir"), "journal gardé");
    assert(t.readRescue().state.completed.includes("pull_shark"), "copie de secours de l'ancien compte");
    start(); await t.syncGithub(true); t.closeAccount("keep");
    equal([t.state.completed, t.state.sync.user, t.accountChanged()], [["pull_shark"], "bob", false], "badges gardés sur demande");
    t.state.user = "BOB";
    equal(t.accountChanged(), false, "majuscules ignorées");
  } finally { w.fetch = real; w.localStorage.removeItem(t.RESCUE_KEY); }
  freshState();
});

test("Accessibilité : contraste suffisant (WCAG AA) dans chaque thème", async () => {
  const rgba = (c) => { const m = c.match(/[\d.]+/g).map(Number); const k = /^color\(srgb/.test(c) ? 255 : 1; return [m[0] * k, m[1] * k, m[2] * k, m[3] == null ? 1 : m[3]]; };
  const over = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
  const lum = (c) => { const [r, g, b] = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const weak = new Set();
  for (const theme of ["light", "dark", "neon", "pastel", "deep"]) {
    freshState();
    t.state.completed = ["yolo"]; t.state.counts.pull_shark = 20; t.state.theme = theme; t.state.user = "bob"; t.state.log = [{ t: Date.now(), text: "note" }];
    t.renderAll();
    w.document.querySelectorAll("details").forEach((d) => { d.open = true; });
    $("timer-box").classList.remove("flash");
    await sleep(500); // fin des transitions de couleur
    for (const el of w.document.querySelectorAll("main *")) {
      if (!el.getClientRects().length || el.disabled || el.closest(".sr-only")) continue;
      if (![...el.childNodes].some((n) => n.nodeType === 3 && /[\p{L}\d]/u.test(n.textContent))) continue;
      const layers = []; let node = el, alpha = 1, image = false;
      while (node) {
        const s = w.getComputedStyle(node); alpha *= Number(s.opacity);
        if (s.backgroundImage !== "none") { image = true; break; } // dégradé ou image : non mesurable ici
        const c = rgba(s.backgroundColor); layers.push(c);
        if (c[3] === 1) break;
        node = node.parentElement;
      }
      if (image) continue;
      const bg = layers.reverse().reduce((acc, l) => over(l, acc), [255, 255, 255, 1]);
      const st = w.getComputedStyle(el), fg = rgba(st.color); fg[3] *= alpha;
      const a = lum(over(fg, bg)), b = lum(bg), ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      const size = parseFloat(st.fontSize), large = size >= 24 || (size >= 18.66 && Number(st.fontWeight) >= 700);
      if (ratio < (large ? 3 : 4.5) - 0.01) weak.add(`${theme} ${el.id || el.className || el.tagName} ${ratio.toFixed(2)}`);
    }
  }
  w.document.querySelectorAll("details").forEach((d) => { d.open = false; });
  freshState();
  equal([...weak], [], "textes trop pâles");
});

test("Écriture refusée pendant un import ou un retour en arrière : rien n'est annoncé à tort", () => {
  freshState();
  t.state.completed = ["yolo"]; t.saveState();
  const proto = w.Storage.prototype, real = proto.setItem;
  const refuse = () => { proto.setItem = function (k, v) { if (k === t.STORAGE_KEY) throw new w.DOMException("plein", "QuotaExceededError"); return real.call(this, k, v); }; };
  try {
    refuse();
    equal(t.installState(t.parseBackup('{"completed":["quickdraw"]}'), null, "fait"), false, "import refusé");
    equal(t.state.completed, ["yolo"], "progression gardée à l'écran");
    assert($("toast").classList.contains("error") && $("toast").textContent !== "fait", "message d'échec");
    proto.setItem = real;
    equal(t.installState(t.parseBackup('{"completed":["quickdraw"]}'), null, "fait"), true, "import accepté");
    refuse(); t.undoReplace();
    equal([t.state.completed, t.readRescue().state.completed], [["quickdraw"], ["yolo"]], "retour en arrière refusé : rien ne change, copie de secours gardée");
  } finally { proto.setItem = real; }
  equal(JSON.parse(w.localStorage.getItem(t.STORAGE_KEY)).completed, ["quickdraw"], "stockage cohérent avec l'écran");
  t.saveState(); w.localStorage.removeItem(t.RESCUE_KEY); freshState();
});

test("Lecture refusée au démarrage : la progression n'est pas écrasée", () => {
  freshState();
  t.state.completed = ["yolo"]; t.saveState();
  const proto = w.Storage.prototype, real = proto.getItem;
  proto.getItem = () => { throw new w.DOMException("bloqué", "SecurityError"); };
  try {
    t.state = t.loadState(); t.state.lang = "fr";
    equal([t.readFailed, t.saveState(), t.retryRead()], [true, false, false], "aucune écriture");
    assert(!$("save-alert").classList.contains("hidden"), "bandeau affiché");
  } finally { proto.getItem = real; }
  equal(JSON.parse(w.localStorage.getItem(t.STORAGE_KEY)).completed, ["yolo"], "progression intacte");
  $("save-alert-retry").click();
  equal([t.state.completed, t.readFailed], [["yolo"], false], "progression retrouvée en réessayant");
  assert($("save-alert").classList.contains("hidden"), "bandeau retiré");
  freshState();
});

test("Prévision : date estimée pour Pull Shark Argent", () => {
  freshState();
  const now = new Date("2026-12-11T12:00:00Z");
  const prs = (n, daysAgo) => Array.from({ length: n }, (_, i) => ({ at: new Date(now.getTime() - (i % daysAgo) * 864e5).toISOString() }));
  const f = t.forecastPullShark(68, prs(60, 30), now);
  equal([f.target, f.tier, f.remaining, Math.round(f.perDay * 100) / 100, f.days], [128, 2, 60, 2.07, 29], "60 PR en 29 jours → ≈ 2 par jour");
  equal(t.forecastPullShark(61, prs(61, 1), now).days, 8, "débutant : 7 jours minimum de recul");
  equal(t.forecastPullShark(10, [], now).date, null, "aucune PR récente : pas de date");
  equal(t.forecastPullShark(10, [], now).target, 16, "Bronze visé");
  equal(t.forecastPullShark(2000, [], now).done, true, "Or atteint");
  t.state.sync = { at: Date.now(), user: "x", data: { mergedPrs: 68, bestStars: 0, prsComplete: true, prs: prs(60, 30).map(() => ({ at: new Date().toISOString() })) } };
  t.renderSync();
  assert(!$("forecast").classList.contains("hidden"), "prévision affichée");
  assert($("forecast").textContent.includes("Pull Shark Argent (128 PR)"), $("forecast").textContent);
});

test("Hors ligne : message clair, synchro en attente puis relancée au retour d'Internet", async () => {
  freshState(); t.state.user = "alice";
  w.dispatchEvent(new w.Event("offline"));
  assert(!t.isOnline(), "devrait se savoir hors ligne");
  await t.syncGithub(true);
  assert(t.syncPending, "synchro mise en attente");
  assert(!$("offline-note").classList.contains("hidden"), "message hors ligne affiché");
  assert($("offline-note").textContent.includes("se relancera toute seule"), $("offline-note").textContent);
  assert($("sync-btn").textContent.includes("En attente d'Internet"), $("sync-btn").textContent);
  const realFetch = w.fetch;
  w.fetch = async (url) => {
    const body = /\/users\/[^/]+\/repos/.test(url) ? [] : { total_count: 5, items: [], stargazers_count: 1 };
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => body };
  };
  try {
    w.dispatchEvent(new w.Event("online"));
    await sleep(400);
    assert(t.isOnline(), "de retour en ligne");
    assert(!t.syncPending, "plus rien en attente");
    equal(t.state.sync.data.mergedPrs, 5, "synchro faite automatiquement");
    assert($("offline-note").classList.contains("hidden"), "message caché");
  } finally {
    w.fetch = realFetch;
  }
});

test("Code découpé : chaque fichier js/ est petit, chargé et en cache", async () => {
  const headFiles = [...w.document.head.querySelectorAll("script[src]")].map((s) => s.getAttribute("src"));
  const bodyFiles = [...w.document.body.querySelectorAll("script[src]")].map((s) => s.getAttribute("src"));
  const files = [...headFiles, ...bodyFiles];
  equal(headFiles, ["js/fete.js", "js/boot.js"], "fête et pré-réglage dans <head>");
  equal(bodyFiles.slice(0, 2), ["i18n.js", "badges.js"], "traduction et logos d'abord");
  equal(bodyFiles[bodyFiles.length - 1], "js/demarrage.js", "démarrage en dernier");
  assert(!files.includes("app.js"), "l'ancien app.js ne doit plus être chargé");
  for (const f of files.filter((x) => x.startsWith("js/"))) {
    const r = await fetch(f, { cache: "no-store" });
    assert(r.ok, `fichier manquant : ${f}`);
    const lines = (await r.text()).split("\n").length;
    assert(lines < 700, `${f} est trop long (${lines} lignes)`);
  }
  assert(t.state && Array.isArray(t.state.completed), "état chargé au démarrage");
});

test("Documentation : js/README.md, README.md et ANDROID.md à jour", async () => {
  const jsFiles = [...w.document.querySelectorAll("script[src^='js/']")].map((s) => s.getAttribute("src").slice(3));
  const [jsReadme, readme, android] = await Promise.all([
    fetch("js/README.md", { cache: "no-store" }).then((r) => r.text()),
    fetch("README.md", { cache: "no-store" }).then((r) => r.text()),
    fetch("ANDROID.md", { cache: "no-store" }).then((r) => r.text())
  ]);
  for (const f of jsFiles) assert(jsReadme.includes("`" + f + "`"), `absent de js/README.md : ${f}`);
  assert(!/lettreApp|nomApp|-[O]\/-[M]/.test(jsReadme), "js/README.md ne mentionne plus lettreApp/nomApp/-O/-M");
  assert(readme.includes(`${jsFiles.length} petits fichiers`), `nombre exact attendu dans README.md (${jsFiles.length})`);
  assert(!android.includes("app.js"), "ANDROID.md ne référence plus app.js");
  assert(android.includes("i18n.js") && android.includes("badges.js") && android.includes("js"), "ANDROID.md copie i18n.js, badges.js et js/");
});

test("Première synchro GitHub incomplète : valeur inconnue conservée sans null ni prévision", () => {
  freshState();
  t.state.user = "alice";
  t.state.sync = { at: Date.now(), user: "alice", data: {
    mergedPrs: null, prs: null, bestStars: 0, bestRepo: "",
    quickdraw: null, quickUrl: null, projectStars: null, coCommits: null
  } };
  t.renderSync();
  assert(!$("sync-chips").textContent.includes("null"), "aucune valeur null visible dans les indicateurs");
  assert($("sync-chips").textContent.includes("?"), "le total inconnu est affiché par ?");
  assert($("forecast").classList.contains("hidden"), "prévision masquée tant que le total est inconnu");
  assert($("pr-list").textContent.includes("réponse GitHub incomplète"), "historique partiel expliqué");
  const restored = t.normalizeState({ user: "alice", sync: { at: Date.now(), user: "alice", data: {
    mergedPrs: null, prs: null, bestStars: 0, bestRepo: "", quickdraw: null
  } } });
  equal(restored.sync.data.mergedPrs, null, "null reste inconnu après normalisation");
  t.state = restored;
  t.renderSync();
  assert($("forecast").classList.contains("hidden"), "prévision toujours masquée après rechargement");
  assert(!$("sync-chips").textContent.includes("null"), "aucun null visible après rechargement");
});

test("Première synchro incomplète : inconnu cohérent sur tous les écrans", async () => {
  freshState();
  const now = Date.now();
  t.state.user = "alice";
  t.state.sync = { at: now, user: "alice", data: {
    mergedPrs: null, prs: null, bestStars: 0, bestRepo: "",
    quickdraw: null, quickUrl: null, projectStars: null, coCommits: null
  } };
  const restored = t.normalizeState(JSON.parse(JSON.stringify(t.state)));
  equal([restored.sync.data.mergedPrs, restored.sync.data.prs], [null, null], "total et historique restent inconnus après rechargement");
  t.state = restored;
  t.renderSync();
  assert($("pr-list").textContent.includes("Historique indisponible"), "historique indisponible expliqué");
  assert(!$("pr-list").textContent.includes("Aucune PR fusionnée trouvée"), "ne pas confondre inconnu et zéro PR");

  // Profil personnel : un total inconnu n'est pas présenté comme « pas encore ».
  await t.openProfile("alice");
  const profile = $("profile-badges").textContent;
  assert(profile.includes("non vérifié"), "Pull Shark marqué non vérifié");
  assert(!profile.includes("null") && !profile.includes("{n}"), "aucun null ni placeholder dans le profil");

  // Amis : le propriétaire apparaît avec ? ; le profil de l'ami est simulé sans réseau.
  const realFetch = w.fetch;
  w.fetch = async (url) => {
    if (/\/users\/bob$/.test(url)) return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ login: "bob", name: "Bob" }) };
    if (url.includes("/search/issues")) return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ total_count: 3, items: [], incomplete_results: false }) };
    if (url.includes("/users/bob/repos")) return { ok: true, status: 200, headers: { get: () => null }, json: async () => [] };
    throw new Error("Requête inattendue : " + url);
  };
  try {
    await t.addFriend("bob");
    const friends = $("friend-list").textContent;
    assert(friends.includes("? PR fusionnées"), "ligne du propriétaire affiche ? pour le total inconnu");
    assert(!friends.includes("null") && !friends.includes("{n}"), "aucun null ni placeholder dans la liste d'amis");
  } finally { w.fetch = realFetch; }

  // Image partagée : intercepte le texte dessiné par le canvas.
  const proto = w.CanvasRenderingContext2D && w.CanvasRenderingContext2D.prototype;
  assert(proto, "canvas 2D disponible pour le test");
  const realFillText = proto.fillText, drawn = [];
  proto.fillText = function (value, ...args) { drawn.push(String(value)); return realFillText.call(this, value, ...args); };
  try { await t.drawShareCard(); } finally { proto.fillText = realFillText; }
  assert(drawn.includes("?"), "image partagée affiche ? pour le total inconnu");
  assert(!drawn.some((value) => value.includes("null")), "aucun null dessiné dans l'image partagée");
  freshState();
});

test("Synchro partielle : un 403 en page 2 conserve la page 1 et masque la prévision", async () => {
  freshState();
  t.state.user = "alice";
  const reply = (body, status = 200) => ({
    ok: status >= 200 && status < 300, status,
    headers: { get: () => null }, json: async () => body
  });
  const makePrs = (start, count) => Array.from({ length: count }, (_, i) => ({
    number: start + i, title: `PR ${start + i}`,
    html_url: `https://github.com/alice/repo/pull/${start + i}`,
    repository_url: "https://api.github.com/repos/alice/repo",
    pull_request: { merged_at: new Date(Date.now() - (start + i) * 1000).toISOString() }
  }));
  const realFetch = w.fetch;
  w.fetch = async (url) => {
    if (url.includes("/search/issues") && url.includes("merged%3A%3E%3D")) {
      const page = Number((url.match(/[?&]page=(\d+)/) || [])[1] || 1);
      if (page === 1) return reply({ total_count: 120, items: makePrs(1, 100), incomplete_results: false });
      return reply({}, 403);
    }
    if (url.includes("/search/issues") && url.includes("is%3Amerged")) return reply({ total_count: 120, items: [], incomplete_results: false });
    if (url.includes("/search/issues")) return reply({ total_count: 0, items: [], incomplete_results: false });
    if (url.includes("/users/alice/repos")) return reply([]);
    if (url.includes("/repos/DarkAngelDaoud/badgequest-offline")) return reply({ stargazers_count: 0 });
    if (url.includes("/search/commits")) return reply({ total_count: 0, items: [], incomplete_results: false });
    throw new Error(`Requête inattendue : ${url}`);
  };
  try {
    await t.syncGithub(false);
    const d = t.state.sync.data;
    equal([d.mergedPrs, d.prs.length, d.historyFetched, d.historyTotal, d.prsComplete], [120, 100, 100, 120, false], "page 1 conservée et historique marqué partiel");
    t.renderSync();
    assert($("pr-list").textContent.includes("Historique partiel : 100/120"), "historique partiel annoncé");
    assert($("forecast").textContent.includes("Prévision masquée"), "prévision datée désactivée");
    assert(!t.forecastPullShark(120, d.prs, new Date(), false).date, "aucune date calculée sur données partielles");
  } finally {
    w.fetch = realFetch;
    freshState();
  }
});

test("Historique incomplet : un 403 en page 1 laisse l'état inconnu", async () => {
  freshState();
  t.state.user = "alice";
  const reply = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, headers: { get: () => null }, json: async () => body });
  const realFetch = w.fetch;
  w.fetch = async (url) => {
    if (url.includes("/search/issues") && url.includes("merged%3A%3E%3D")) return reply({}, 403);
    if (url.includes("/search/issues") && url.includes("is%3Amerged")) return reply({ total_count: 132, items: [], incomplete_results: false });
    if (url.includes("/search/issues")) return reply({ total_count: 0, items: [], incomplete_results: false });
    if (url.includes("/users/alice/repos")) return reply({}, 403);
    if (url.includes("/repos/DarkAngelDaoud/badgequest-offline")) return reply({ stargazers_count: 0 });
    if (url.includes("/search/commits")) return reply({ total_count: 0, items: [], incomplete_results: false });
    throw new Error(`Requête inattendue : ${url}`);
  };
  try {
    await t.syncGithub(false);
    const d = t.state.sync.data;
    equal([d.prs, d.prsComplete, d.historyTotal, d.historyFetched], [null, false, null, 0], "aucun tableau vide présenté comme un historique valide");
    t.renderSync();
    assert($("pr-list").textContent.includes("Historique indisponible"), "historique inconnu expliqué");
    assert($("log-list").textContent.includes("⭐ ? max"), "étoiles inconnues affichées par ? dans le journal");
    assert(!$("log-list").textContent.includes("null max"), "aucun null visible dans le journal");
  } finally { w.fetch = realFetch; freshState(); }
});

test("Historique incomplet_results : le total affiché est 5/? et non 5/5", async () => {
  freshState();
  t.state.user = "alice";
  const items = Array.from({ length: 5 }, (_, i) => ({
    number: i + 1, title: `PR ${i + 1}`, html_url: `https://github.com/alice/repo/pull/${i + 1}`,
    repository_url: "https://api.github.com/repos/alice/repo", pull_request: { merged_at: new Date().toISOString() }
  }));
  const reply = (body) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body });
  const realFetch = w.fetch;
  w.fetch = async (url) => {
    if (url.includes("/search/issues") && url.includes("merged%3A%3E%3D")) return reply({ total_count: 5, items, incomplete_results: true });
    if (url.includes("/search/issues") && url.includes("is%3Amerged")) return reply({ total_count: 132, items: [], incomplete_results: false });
    if (url.includes("/search/issues")) return reply({ total_count: 0, items: [], incomplete_results: false });
    if (url.includes("/users/alice/repos")) return reply([]);
    if (url.includes("/repos/DarkAngelDaoud/badgequest-offline")) return reply({ stargazers_count: 0 });
    if (url.includes("/search/commits")) return reply({ total_count: 0, items: [], incomplete_results: false });
    throw new Error(`Requête inattendue : ${url}`);
  };
  try {
    await t.syncGithub(false);
    const d = t.state.sync.data;
    equal([d.prs.length, d.prsComplete, d.historyTotal, d.historyFetched], [5, false, null, 5], "total inconnu après incomplete_results");
    t.renderSync();
    assert($("pr-list").textContent.includes("5/?"), "liste affiche 5/?");
    assert($("chart-summary").textContent.includes("5/?"), "graphique affiche 5/?");
    assert($("forecast").textContent.includes("Prévision masquée"), "prévision masquée sur historique partiel");
  } finally { w.fetch = realFetch; freshState(); }
});

test("Synchro partielle : le dernier historique complet est conservé sur 403 ou incomplete_results", async () => {
  freshState();
  t.state.user = "alice";
  const makePrs = (n) => Array.from({ length: n }, (_, i) => ({
    n: i + 1, title: `PR ${i + 1}`, url: `https://github.com/alice/repo/pull/${i + 1}`,
    repo: "alice/repo", at: new Date(Date.now() - i * 1000).toISOString()
  }));
  const previous = makePrs(132);
  t.state.sync = { at: Date.now() - 120000, user: "alice", data: {
    mergedPrs: 132, prs: previous, prsComplete: true, historyTotal: 132,
    historyFetched: 132, historySince: "2026-08-16", historyStale: false,
    bestStars: 4, bestRepo: "repo", quickdraw: false, quickUrl: "",
    projectStars: 0, coCommits: 0
  } };
  const makeItems = (n) => Array.from({ length: n }, (_, i) => ({
    number: i + 1, title: `PR ${i + 1}`, html_url: `https://github.com/alice/repo/pull/${i + 1}`,
    repository_url: "https://api.github.com/repos/alice/repo",
    pull_request: { merged_at: new Date(Date.now() - i * 1000).toISOString() }
  }));
  const reply = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, headers: { get: () => null }, json: async () => body });
  let mode = "403-first";
  const realFetch = w.fetch;
  w.fetch = async (url) => {
    if (url.includes("/search/issues") && url.includes("merged%3A%3E%3D")) {
      const page = Number((url.match(/[?&]page=(\d+)/) || [])[1] || 1);
      if (mode === "403-first") return reply({}, 403);
      if (mode === "incomplete") return reply({ total_count: 5, items: makeItems(5), incomplete_results: true });
      if (page === 1) return reply({ total_count: 132, items: makeItems(100), incomplete_results: false });
      return reply({}, 403);
    }
    if (url.includes("/search/issues") && url.includes("is%3Amerged")) return reply({ total_count: 132, items: [], incomplete_results: false });
    if (url.includes("/search/issues")) return reply({ total_count: 0, items: [], incomplete_results: false });
    if (url.includes("/users/alice/repos")) return reply([]);
    if (url.includes("/repos/DarkAngelDaoud/badgequest-offline")) return reply({ stargazers_count: 0 });
    if (url.includes("/search/commits")) return reply({ total_count: 0, items: [], incomplete_results: false });
    throw new Error(`Requête inattendue : ${url}`);
  };
  try {
    for (const nextMode of ["403-first", "incomplete", "403-second"]) {
      mode = nextMode;
      await t.syncGithub(false);
      const d = t.state.sync.data;
      equal([d.prs.length, d.prsComplete, d.historyTotal, d.historyFetched, d.historySince, d.historyStale],
        [132, true, 132, 132, "2026-08-16", true], `${nextMode} : dernier historique complet conservé`);
      t.renderSync();
      assert($("chart-summary").textContent.includes("Historique complet conservé"), `${nextMode} : graphique signale l'ancien relevé`);
      assert($("pr-list").textContent.includes("Historique complet conservé"), `${nextMode} : liste signale l'ancien relevé`);
    }
  } finally { w.fetch = realFetch; freshState(); }
});

test("Synchro : un 403 en page 1 conserve le dernier historique partiel du même compte", async () => {
  freshState();
  t.state.user = "alice";
  const previous = Array.from({ length: 100 }, (_, i) => ({
    n: i + 1, title: `PR ${i + 1}`, url: `https://github.com/alice/repo/pull/${i + 1}`,
    repo: "alice/repo", at: new Date(Date.now() - i * 1000).toISOString()
  }));
  t.state.sync = { at: Date.now() - 120000, user: "alice", data: {
    mergedPrs: 120, prs: previous, prsComplete: false, historyTotal: 120,
    historyFetched: 100, historySince: "2026-08-16", historyStale: false,
    bestStars: 4, bestRepo: "repo", quickdraw: false, quickUrl: "",
    projectStars: 0, coCommits: 0
  } };
  const reply = (body, status = 200) => ({
    ok: status >= 200 && status < 300, status,
    headers: { get: () => null }, json: async () => body
  });
  const realFetch = w.fetch;
  w.fetch = async (url) => {
    if (url.includes("/search/issues") && url.includes("merged%3A%3E%3D")) return reply({}, 403);
    if (url.includes("/search/issues") && url.includes("is%3Amerged")) return reply({ total_count: 120, items: [], incomplete_results: false });
    if (url.includes("/search/issues")) return reply({ total_count: 0, items: [], incomplete_results: false });
    if (url.includes("/users/alice/repos")) return reply([]);
    if (url.includes("/repos/DarkAngelDaoud/badgequest-offline")) return reply({ stargazers_count: 0 });
    if (url.includes("/search/commits")) return reply({ total_count: 0, items: [], incomplete_results: false });
    throw new Error(`Requête inattendue : ${url}`);
  };
  try {
    await t.syncGithub(false);
    let d = t.state.sync.data;
    equal([d.prs.length, d.prsComplete, d.historyTotal, d.historyFetched, d.historySince, d.historyStale],
      [100, false, 120, 100, "2026-08-16", true], "échantillon partiel précédent conservé et marqué ancien");
    t.renderSync();
    assert($("pr-list").textContent.includes("Historique partiel conservé"), "liste signale l'ancien historique partiel");
    assert($("chart-summary").textContent.includes("Graphique partiel conservé"), "graphique signale l'ancien historique partiel");
    assert($("cal-summary").textContent.includes("Données partielles conservées"), "calendrier signale l'ancien historique partiel");
    assert($("forecast").textContent.includes("Prévision masquée"), "prévision masquée sur l'historique partiel");

    const restored = t.normalizeState(JSON.parse(JSON.stringify(t.state)));
    t.state = restored;
    d = t.state.sync.data;
    equal([d.prs.length, d.prsComplete, d.historyTotal, d.historyFetched, d.historyStale],
      [100, false, 120, 100, true], "état partiel ancien conservé après normalisation");
    t.renderSync();
    assert($("pr-list").textContent.includes("Historique partiel conservé"), "mention conservée après rechargement");
    assert($("chart-summary").textContent.includes("Graphique partiel conservé"), "note du graphique conservée après rechargement");
  } finally {
    w.fetch = realFetch;
    freshState();
  }
});

test("Historique : singulier et séparation lisible dans le résumé", () => {
  freshState();
  t.state.sync = { at: Date.now(), user: "alice", data: {
    mergedPrs: 1, prs: [{ n: 1, title: "PR", url: "https://github.com/alice/repo/pull/1", repo: "alice/repo", at: new Date().toISOString() }],
    prsComplete: true, historyTotal: 1, historyFetched: 1
  } };
  t.renderSync();
  const info = $("pr-info").textContent;
  assert(info.includes("1 PR fusionnée au total"), "singulier correct");
  assert(!info.includes("1 PR fusionnées"), "pas d'accord pluriel incorrect");
  assert(info.includes("pour alice • Historique limité"), "séparateur présent après le pseudo");
  freshState();
});

test("Historique : 131 PR paginées, 72 et 59 par semaine, conservées après normalisation", async () => {
  freshState();
  t.state.user = "alice";
  const now = new Date();
  const currentMonday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  currentMonday.setDate(currentMonday.getDate() - ((currentMonday.getDay() + 6) % 7));
  const previousMonday = new Date(currentMonday);
  previousMonday.setDate(previousMonday.getDate() - 7);
  currentMonday.setHours(12, 0, 0, 0);
  previousMonday.setHours(12, 0, 0, 0);
  const makePr = (n, at) => ({
    number: n, title: `PR ${n}`,
    html_url: `https://github.com/alice/repo/pull/${n}`,
    repository_url: "https://api.github.com/repos/alice/repo",
    created_at: "2019-01-01T00:00:00Z",
    pull_request: { merged_at: at }
  });
  const items = [
    ...Array.from({ length: 72 }, (_, i) => makePr(i + 1, currentMonday.toISOString())),
    ...Array.from({ length: 59 }, (_, i) => makePr(i + 73, previousMonday.toISOString()))
  ];
  const reply = (body) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body });
  const realFetch = w.fetch;
  w.fetch = async (url) => {
    if (url.includes("/search/issues") && url.includes("merged%3A%3E%3D")) {
      const page = Number((url.match(/[?&]page=(\d+)/) || [])[1] || 1);
      return reply({ total_count: 131, items: items.slice((page - 1) * 100, page * 100), incomplete_results: false });
    }
    if (url.includes("/search/issues") && url.includes("is%3Amerged")) return reply({ total_count: 131, items: [], incomplete_results: false });
    if (url.includes("/search/issues")) return reply({ total_count: 0, items: [], incomplete_results: false });
    if (url.includes("/users/alice/repos")) return reply([]);
    if (url.includes("/repos/DarkAngelDaoud/badgequest-offline")) return reply({ stargazers_count: 0 });
    if (url.includes("/search/commits")) return reply({ total_count: 0, items: [], incomplete_results: false });
    throw new Error(`Requête inattendue : ${url}`);
  };
  try {
    await t.syncGithub(false);
    const d = t.state.sync.data;
    equal([d.mergedPrs, d.prs.length, d.historyFetched, d.historyTotal, d.prsComplete], [131, 131, 131, 131, true], "deux pages intégralement lues");
    const restored = t.normalizeState(JSON.parse(JSON.stringify(t.state)));
    equal(restored.sync.data.prs.length, 131, "les 131 PR survivent à normalizeState");
    equal(t.weeklyCounts(restored.sync.data.prs, now).slice(-2).map((x) => x.count), [59, 72], "répartition hebdomadaire exacte");
    t.state = restored;
    t.renderSync();
    assert($("chart-summary").textContent.includes("131 sur 8 semaines"), "le graphique utilise tout l'échantillon chargé");
    assert($("cal-summary").textContent.includes("Série et record calculés sur les 18 dernières semaines"), "la portée du record est précisée");
  } finally {
    w.fetch = realFetch;
    freshState();
  }
});

test("Historique : 500 PR plafonnées à 300 et marquées partielles", async () => {
  freshState();
  t.state.user = "alice";
  const makePrs = (start, count) => Array.from({ length: count }, (_, i) => ({
    number: start + i, title: `PR ${start + i}`,
    html_url: `https://github.com/alice/repo/pull/${start + i}`,
    repository_url: "https://api.github.com/repos/alice/repo",
    pull_request: { merged_at: new Date(Date.now() - (start + i) * 1000).toISOString() }
  }));
  const reply = (body) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body });
  const realFetch = w.fetch;
  w.fetch = async (url) => {
    if (url.includes("/search/issues") && url.includes("merged%3A%3E%3D")) {
      const page = Number((url.match(/[?&]page=(\d+)/) || [])[1] || 1);
      return reply({ total_count: 500, items: makePrs((page - 1) * 100 + 1, 100), incomplete_results: false });
    }
    if (url.includes("/search/issues") && url.includes("is%3Amerged")) return reply({ total_count: 500, items: [], incomplete_results: false });
    if (url.includes("/search/issues")) return reply({ total_count: 0, items: [], incomplete_results: false });
    if (url.includes("/users/alice/repos")) return reply([]);
    if (url.includes("/repos/DarkAngelDaoud/badgequest-offline")) return reply({ stargazers_count: 0 });
    if (url.includes("/search/commits")) return reply({ total_count: 0, items: [], incomplete_results: false });
    throw new Error(`Requête inattendue : ${url}`);
  };
  try {
    await t.syncGithub(false);
    const d = t.state.sync.data;
    equal([d.mergedPrs, d.prs.length, d.historyFetched, d.historyTotal, d.prsComplete], [500, 300, 300, 500, false], "maximum de 300 et état partiel");
    const restored = t.normalizeState(JSON.parse(JSON.stringify(t.state)));
    equal([restored.sync.data.prs.length, restored.sync.data.prsComplete], [300, false], "300 PR et statut partiel persistés");
    t.state = restored;
    t.renderSync();
    assert($("pr-list").textContent.includes("300/500"), "historique partiel explicite");
    assert($("forecast").textContent.includes("Prévision masquée"), "pas de date de prévision");
  } finally {
    w.fetch = realFetch;
    freshState();
  }
});

test("Historique : PR anciennes et compte vide distingués", async () => {
  freshState();
  t.state.user = "alice";
  let total = 1;
  const reply = (body) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body });
  const oldPr = {
    number: 1, title: "Ancienne PR",
    html_url: "https://github.com/alice/repo/pull/1",
    repository_url: "https://api.github.com/repos/alice/repo",
    pull_request: { merged_at: "2026-06-01T12:00:00Z" }
  };
  const realFetch = w.fetch;
  w.fetch = async (url) => {
    if (url.includes("/search/issues") && url.includes("merged%3A%3E%3D")) return reply({ total_count: total, items: total ? [oldPr] : [], incomplete_results: false });
    if (url.includes("/search/issues") && url.includes("is%3Amerged")) return reply({ total_count: total, items: [], incomplete_results: false });
    if (url.includes("/search/issues")) return reply({ total_count: 0, items: [], incomplete_results: false });
    if (url.includes("/users/alice/repos")) return reply([]);
    if (url.includes("/repos/DarkAngelDaoud/badgequest-offline")) return reply({ stargazers_count: 0 });
    if (url.includes("/search/commits")) return reply({ total_count: 0, items: [], incomplete_results: false });
    throw new Error(`Requête inattendue : ${url}`);
  };
  try {
    await t.syncGithub(false);
    t.renderSync();
    assert($("pr-list").textContent.includes("Aucune PR fusionnée au cours des 18 dernières semaines"), "PR anciennes distinguées du compte vide");
    assert(!$("pr-list").textContent.includes("Aucune PR fusionnée trouvée"), "ne pas annoncer zéro PR au total");
    total = 0;
    await t.syncGithub(false);
    t.renderSync();
    assert($("pr-list").textContent.includes("Aucune PR fusionnée trouvée"), "compte réellement vide");
  } finally {
    w.fetch = realFetch;
    freshState();
  }
});

test("Sauvegarde historique : ancienne liste de 100 non déclarée complète si le total est supérieur", () => {
  freshState();
  const prs = Array.from({ length: 100 }, (_, i) => ({
    n: i + 1, title: `PR ${i + 1}`, url: `https://github.com/alice/repo/pull/${i + 1}`,
    repo: "alice/repo", at: new Date(Date.now() - i * 1000).toISOString()
  }));
  const old = t.normalizeState({ sync: { at: Date.now(), user: "alice", data: { mergedPrs: 500, prs } } });
  equal([old.sync.data.prs.length, old.sync.data.prsComplete], [100, false], "ancienne sauvegarde marquée incomplète");
  const full = t.normalizeState({ sync: { at: Date.now(), user: "alice", data: {
    mergedPrs: 3, prs: prs.slice(0, 3)
  } } });
  equal(full.sync.data.prsComplete, true, "ancienne sauvegarde intégrale reconnue");
});


test("Synchro : 130 → total temporairement incomplet → 130 sans régression", async () => {
  freshState();
  t.state.user = "alice";
  const makePrs = (n, offset = 0) => Array.from({ length: n }, (_, i) => ({
    number: i + offset + 1, title: `PR ${i + offset + 1}`,
    html_url: `https://github.com/alice/repo/pull/${i + offset + 1}`,
    repository_url: "https://api.github.com/repos/alice/repo",
    pull_request: { merged_at: new Date(Date.now() - (i + offset) * 1000).toISOString() }
  }));
  const previousAlert = { at: Date.now() - 60000, items: [{ id: "pull_shark", tier: 3 }], seen: true };
  t.state.completed = ["pull_shark"];
  t.state.counts.pull_shark = 130;
  t.state.sync = { at: Date.now() - 120000, user: "alice", data: {
    mergedPrs: 130, prs: makePrs(130), prsComplete: true, bestStars: 0, bestRepo: "",
    quickdraw: false, quickUrl: "", projectStars: 0, coCommits: 0
  } };
  t.state.lastAlert = previousAlert;
  const reply = (body) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body });
  let round = 0, historyRound = 0;
  const realFetch = w.fetch;
  w.fetch = async (url) => {
    if (url.includes("/search/issues") && url.includes("merged%3A%3E%3D")) {
      const page = Number((url.match(/[?&]page=(\d+)/) || [])[1] || 1);
      if (page === 1) historyRound = round - 1;
      const count = [130, 5, 130][historyRound];
      return reply({
        total_count: count,
        items: makePrs(Math.min(100, Math.max(0, count - (page - 1) * 100)), (page - 1) * 100),
        incomplete_results: historyRound === 1
      });
    }
    if (url.includes("/search/issues") && url.includes("is%3Amerged")) {
      const counts = [130, 5, 130];
      const current = counts[round++];
      return reply({ total_count: current, items: [], incomplete_results: round === 2 });
    }
    if (url.includes("/search/issues")) return reply({ total_count: 0, items: [], incomplete_results: false });
    if (url.includes("/users/alice/repos")) return reply([]);
    if (url.includes("/repos/DarkAngelDaoud/badgequest-offline")) return reply({ stargazers_count: 0 });
    if (url.includes("/search/commits")) return reply({ total_count: 0, items: [], incomplete_results: false });
    throw new Error(`Requête inattendue : ${url}`);
  };
  try {
    await t.syncGithub(false);
    await t.syncGithub(false);
    equal([t.state.counts.pull_shark, t.state.sync.data.mergedPrs], [130, 130], "total temporairement inconnu conservé");
    equal([t.state.sync.data.prs.length, t.state.sync.data.prsComplete, t.state.sync.data.historyStale], [130, true, true], "dernier historique complet conservé pendant le résultat partiel");
    await t.syncGithub(false);
    equal([t.state.counts.pull_shark, t.state.sync.data.mergedPrs], [130, 130], "compteur cumulé conservé");
    equal([t.state.sync.data.prs.length, t.state.sync.data.prsComplete], [130, true], "historique complet rétabli");
    equal(t.state.lastAlert, previousAlert, "aucune nouvelle alerte de palier");
  } finally {
    w.fetch = realFetch;
    freshState();
  }
});

test("Starstruck : ignore les forks et retient le maximum des dépôts originaux", async () => {
  freshState();
  t.state.user = "alice";
  const reply = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, headers: { get: () => null }, json: async () => body });
  const realFetch = w.fetch;
  let repoCalls = 0;
  w.fetch = async (url) => {
    if (url.includes("/search/issues") && url.includes("merged%3A%3E%3D")) return reply({ total_count: 0, items: [], incomplete_results: false });
    if (url.includes("/search/issues") && url.includes("is%3Amerged")) return reply({ total_count: 0, items: [], incomplete_results: false });
    if (url.includes("/users/alice/repos")) {
      repoCalls++;
      return reply([
        { name: "original", fork: false, stargazers_count: 7 },
        { name: "autre-original", fork: false, stargazers_count: 3 },
        { name: "fork", fork: true, stargazers_count: 999 }
      ]);
    }
    if (url.includes("/search/issues")) return reply({ total_count: 0, items: [], incomplete_results: false });
    if (url.includes("/repos/DarkAngelDaoud/badgequest-offline")) return reply({ stargazers_count: 1 });
    if (url.includes("/search/commits")) return reply({ total_count: 0, items: [], incomplete_results: false });
    throw new Error("Requête inattendue : " + url);
  };
  try {
    await t.syncGithub(false);
    equal([t.state.sync.data.bestStars, t.state.sync.data.bestRepo], [7, "original"], "maximum calculé uniquement sur les dépôts originaux");
    equal(repoCalls, 1, "une page suffit si elle est complète");
  } finally { w.fetch = realFetch; freshState(); }
});

test("Starstruck : parcourt la page suivante pour trouver un ancien dépôt très étoilé", async () => {
  freshState();
  t.state.user = "alice";
  const reply = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, headers: { get: () => null }, json: async () => body });
  const realFetch = w.fetch;
  const pages = [];
  w.fetch = async (url) => {
    if (url.includes("/search/issues") && url.includes("merged%3A%3E%3D")) return reply({ total_count: 0, items: [], incomplete_results: false });
    if (url.includes("/search/issues") && url.includes("is%3Amerged")) return reply({ total_count: 0, items: [], incomplete_results: false });
    if (url.includes("/users/alice/repos")) {
      const page = Number((url.match(/[?&]page=(\d+)/) || [])[1] || 1);
      pages.push(page);
      if (page === 1) return reply(Array.from({ length: 100 }, (_, i) => ({ name: "recent-" + i, fork: false, stargazers_count: i })));
      if (page === 2) return reply([{ name: "ancien-tres-etoile", fork: false, stargazers_count: 800 }, { name: "fork", fork: true, stargazers_count: 900 }]);
      return reply([]);
    }
    if (url.includes("/search/issues")) return reply({ total_count: 0, items: [], incomplete_results: false });
    if (url.includes("/repos/DarkAngelDaoud/badgequest-offline")) return reply({ stargazers_count: 1 });
    if (url.includes("/search/commits")) return reply({ total_count: 0, items: [], incomplete_results: false });
    throw new Error("Requête inattendue : " + url);
  };
  try {
    await t.syncGithub(false);
    equal([t.state.sync.data.bestStars, t.state.sync.data.bestRepo], [800, "ancien-tres-etoile"], "maximum de toutes les pages");
    equal(pages, [1, 2], "pagination séquentielle");
  } finally { w.fetch = realFetch; freshState(); }
});

test("Starstruck : une erreur en pagination conserve la dernière valeur complète du même compte", async () => {
  freshState();
  t.state.user = "alice";
  t.state.counts.starstruck = 42;
  t.state.sync = { at: Date.now() - 120000, user: "alice", data: {
    mergedPrs: 0, prs: [], prsComplete: true, historyTotal: 0, historyFetched: 0,
    bestStars: 42, bestRepo: "ancien", quickdraw: false, quickUrl: "", projectStars: 1, coCommits: 0
  } };
  const reply = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, headers: { get: () => null }, json: async () => body });
  const realFetch = w.fetch;
  w.fetch = async (url) => {
    if (url.includes("/search/issues") && url.includes("merged%3A%3E%3D")) return reply({ total_count: 0, items: [], incomplete_results: false });
    if (url.includes("/search/issues") && url.includes("is%3Amerged")) return reply({ total_count: 0, items: [], incomplete_results: false });
    if (url.includes("/users/alice/repos")) {
      const page = Number((url.match(/[?&]page=(\d+)/) || [])[1] || 1);
      if (page === 1) return reply(Array.from({ length: 100 }, (_, i) => ({ name: "repo-" + i, fork: false, stargazers_count: 100 + i })));
      return reply({}, 403);
    }
    if (url.includes("/search/issues")) return reply({ total_count: 0, items: [], incomplete_results: false });
    if (url.includes("/repos/DarkAngelDaoud/badgequest-offline")) return reply({ stargazers_count: 1 });
    if (url.includes("/search/commits")) return reply({ total_count: 0, items: [], incomplete_results: false });
    throw new Error("Requête inattendue : " + url);
  };
  try {
    await t.syncGithub(false);
    equal([t.state.sync.data.bestStars, t.state.sync.data.bestRepo], [42, "ancien"], "aucun maximum partiel ne remplace la valeur connue");
    equal(t.state.counts.starstruck, 42, "progression existante inchangée");
  } finally { w.fetch = realFetch; freshState(); }
});

test("Starstruck : au-delà de 1 000 dépôts, le résultat reste inconnu", async () => {
  freshState();
  t.state.user = "alice";
  const reply = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, headers: { get: () => null }, json: async () => body });
  const realFetch = w.fetch;
  const pages = [];
  w.fetch = async (url) => {
    if (url.includes("/search/issues") && url.includes("merged%3A%3E%3D")) return reply({ total_count: 0, items: [], incomplete_results: false });
    if (url.includes("/search/issues") && url.includes("is%3Amerged")) return reply({ total_count: 0, items: [], incomplete_results: false });
    if (url.includes("/users/alice/repos")) {
      const page = Number((url.match(/[?&]page=(\d+)/) || [])[1] || 1);
      pages.push(page);
      return page <= 10
        ? reply(Array.from({ length: 100 }, (_, i) => ({ name: "repo-" + page + "-" + i, fork: false, stargazers_count: page * 100 + i })))
        : reply([{ name: "repo-au-dela-limite", fork: false, stargazers_count: 99999 }]);
    }
    if (url.includes("/search/issues")) return reply({ total_count: 0, items: [], incomplete_results: false });
    if (url.includes("/repos/DarkAngelDaoud/badgequest-offline")) return reply({ stargazers_count: 1 });
    if (url.includes("/search/commits")) return reply({ total_count: 0, items: [], incomplete_results: false });
    throw new Error("Requête inattendue : " + url);
  };
  try {
    await t.syncGithub(false);
    equal(t.state.sync.data.bestStars, null, "aucun résultat présenté comme complet");
    equal(pages, [1,2,3,4,5,6,7,8,9,10,11], "dix pages de données et une page de contrôle");
  } finally { w.fetch = realFetch; freshState(); }
});

/* ---------- Lancement ---------- */
test("Noms de fichiers : sans suffixe -O / -M et restauration des sauvegardes -O / -M", () => {
  assert(typeof t.lettreApp === "undefined" && typeof t.nomApp === "undefined", "lettreApp et nomApp retirés");
  const day = t.todayKey();
  const names = [];
  const origClick = w.HTMLAnchorElement.prototype.click;
  const origCreate = w.URL.createObjectURL;
  const origRevoke = w.URL.revokeObjectURL;
  const prevBad = w.localStorage.getItem(t.UNREADABLE_KEY);
  const prevLastAt = t.state.backup.lastAt;
  const prevLog = t.state.log.slice();
  w.HTMLAnchorElement.prototype.click = function () { names.push(this.download); };
  w.URL.createObjectURL = () => "blob:test";
  w.URL.revokeObjectURL = () => {};
  try {
    t.exportJson(false);
    w.localStorage.setItem(t.UNREADABLE_KEY, "{casse");
    t.downloadUnreadable();
  } finally {
    w.HTMLAnchorElement.prototype.click = origClick;
    w.URL.createObjectURL = origCreate;
    w.URL.revokeObjectURL = origRevoke;
    t.state.backup.lastAt = prevLastAt;
    t.state.log = prevLog;
    t.saveState();
    t.renderBackup();
    if (prevBad == null) w.localStorage.removeItem(t.UNREADABLE_KEY); else w.localStorage.setItem(t.UNREADABLE_KEY, prevBad);
  }
  equal(names[0], `badgequest-sauvegarde-${day}.json`, "exportJson sans lettre");
  equal(names[1], `badgequest-contenu-abime-${day}.txt`, "downloadUnreadable sans lettre");

  // Les sauvegardes déjà créées avec -O ou -M restent restaurables (le nom n'est jamais vérifié)
  const sO = t.parseBackup(JSON.stringify({ app: "BadgeQuest Offline", completed: ["yolo"] }));
  const sM = t.parseBackup(JSON.stringify({ app: "BadgeQuest Offline", completed: ["quickdraw"] }));
  equal(sO.completed, ["yolo"], "sauvegarde -O restaurable");
  equal(sM.completed, ["quickdraw"], "sauvegarde -M restaurable");
});

test("BQ-1 : vider le journal est isolé de RESCUE_KEY, préserve 2 badges après réinitialisation et gère l'échec saveState()", () => {
  freshState();
  w.localStorage.removeItem(t.RESCUE_KEY);
  w.localStorage.removeItem(t.LOG_RESCUE_KEY);

  // Scénario obligatoire : 2 badges -> tout réinitialiser -> ajouter une note -> Vider confirmé -> 2 badges récupérables
  t.state.completed = ["yolo", "quickdraw"];
  t.saveState();
  t.resetAll();
  t.resetAll();
  equal(t.state.completed, [], "après réinitialisation : progression vidée");
  const rAfterReset = t.readRescue();
  assert(rAfterReset && rAfterReset.state.completed.includes("yolo") && rAfterReset.state.completed.includes("quickdraw"), "RESCUE_KEY contient les 2 badges");

  t.state.log = [{ t: Date.now(), text: "Note importante" }];
  t.saveState();
  t.renderAll();
  const btn = $("clear-log-btn");
  btn.click();
  equal(t.state.log.length, 1, "1er clic : journal intact");
  equal(btn.textContent, "Confirmer ?", "1er clic : libellé de confirmation");
  btn.click();
  equal(t.state.log.length, 0, "2e clic : journal vidé");

  // Vérifier que RESCUE_KEY (2 badges) est restée INTACTE
  const rAfterClear = t.readRescue();
  assert(rAfterClear && rAfterClear.state.completed.includes("yolo") && rAfterClear.state.completed.includes("quickdraw"), "RESCUE_KEY toujours intacte avec les 2 badges");

  // Vérifier la copie de secours séparée du journal
  const lr = t.readLogRescue();
  assert(lr && lr.log.length === 1 && lr.log[0].text === "Note importante", "LOG_RESCUE_KEY contient la note");
  assert(!$("log-rescue-row").classList.contains("hidden"), "bandeau de secours du journal visible");
  assert(t.restoreLogRescue(), "restauration du journal réussie");
  equal(t.state.log.length, 1, "note du journal restaurée");

  // Vérifier que undoReplace() récupère bien les 2 badges
  t.undoReplace();
  assert(t.state.completed.includes("yolo") && t.state.completed.includes("quickdraw"), "les 2 badges sont récupérables via undoReplace");

  // Échec de keepLogRescue : journal conservé et pas de faux succès
  t.state.log = [{ t: Date.now(), text: "Note protégée" }];
  t.saveState();
  const origSet = w.Storage.prototype.setItem;
  w.Storage.prototype.setItem = function (k, v) { if (k === t.LOG_RESCUE_KEY) throw new Error("quota"); return origSet.call(this, k, v); };
  try {
    btn.click();
    btn.click();
    equal(t.state.log.length, 1, "copie journal impossible : journal conservé");
    assert(!/Journal vidé/i.test($("toast").textContent), "pas de faux succès sur échec de copie journal");
  } finally {
    w.Storage.prototype.setItem = origSet;
  }

  // Échec de saveState() : journal restauré, LOG_RESCUE_KEY annulée et pas de faux succès
  const oldLrRaw = w.localStorage.getItem(t.LOG_RESCUE_KEY);
  w.Storage.prototype.setItem = function (k, v) { if (k === t.STORAGE_KEY) throw new Error("quota-state"); return origSet.call(this, k, v); };
  try {
    btn.click();
    btn.click();
    equal(t.state.log.length, 1, "échec saveState() : journal conservé");
    equal(w.localStorage.getItem(t.LOG_RESCUE_KEY), oldLrRaw, "échec saveState() : LOG_RESCUE_KEY annulée");
    assert(!/Journal vidé/i.test($("toast").textContent), "échec saveState() : pas de faux succès");
    assert(/Enregistrement impossible/i.test($("toast").textContent), "échec saveState() : message d'erreur explicite");
  } finally {
    w.Storage.prototype.setItem = origSet;
    t.saveState(); // réinitialise saveFailed proprement
    w.localStorage.removeItem(t.RESCUE_KEY);
    w.localStorage.removeItem(t.LOG_RESCUE_KEY);
  }
});

test("BQ-2 : vérification nuancée de la persistance du stockage et rafraîchissement FR/EN", async () => {
  freshState();
  const res = {
    already: await t.checkStoragePersistence({ persisted: async () => true, persist: async () => { throw new Error("inutile"); } }),
    granted: await t.checkStoragePersistence({ persisted: async () => false, persist: async () => true }),
    denied: await t.checkStoragePersistence({ persisted: async () => false, persist: async () => false }),
    noPersist: await t.checkStoragePersistence({ persisted: async () => false }),
    absent: await t.checkStoragePersistence(null),
    err: await t.checkStoragePersistence({ persisted: async () => { throw new Error("bloque"); } })
  };
  equal(res, { already: "persisted", granted: "persisted", denied: "denied", noPersist: "denied", absent: "unsupported", err: "error" }, "tous les cas d'API gérés");
  t.renderStorageStatus("persisted");
  assert(/non garanti/i.test($("storage-status").textContent), "pas de promesse absolue");
  t.renderStorageStatus("denied");
  assert(/non accordé/i.test($("storage-status").textContent), "refus affiché");
  t.renderStorageStatus("unsupported");
  assert(/non pris en charge/i.test($("storage-status").textContent), "API absente affichée");

  // Bascule FR -> EN -> FR via renderAll() / #lang-btn
  t.state.lang = "fr";
  t.renderAll();
  t.renderStorageStatus("denied");
  assert(/non accordé/i.test($("storage-status").textContent), "FR initial");
  $("lang-btn").click();
  assert(/not granted/i.test($("storage-status").textContent), "bascule FR -> EN met à jour #storage-status");
  $("lang-btn").click();
  assert(/non accordé/i.test($("storage-status").textContent), "bascule EN -> FR met à jour #storage-status");
});

test("BQ-3 : exportJson ne marque pas lastAt avant confirmation et restaure le focus clavier", () => {
  freshState();
  t.closeProfile();
  const origClick = w.HTMLAnchorElement.prototype.click;
  const origCreate = w.URL.createObjectURL;
  const origRevoke = w.URL.revokeObjectURL;
  w.URL.createObjectURL = () => "blob:bq3";
  w.URL.revokeObjectURL = () => {};
  try {
    // 1) Téléchargement bloqué (click lève une erreur)
    w.HTMLAnchorElement.prototype.click = function () { throw new Error("blocked"); };
    const blocked = t.exportJson(false);
    equal([blocked, t.state.backup.lastAt], [false, null], "bloqué : retourne false et lastAt inchangé");
    assert($("backup-confirm-row").classList.contains("hidden"), "bloqué : pas de demande de confirmation");

    // 2) Depuis #backup-now-btn -> focus va sur #backup-confirm-btn (jamais BODY)
    w.HTMLAnchorElement.prototype.click = function () {};
    t.renderBackup();
    $("backup-now-btn").focus();
    const launched = t.exportJson(false);
    equal([launched, t.state.backup.lastAt], [true, null], "lancé : lastAt reste null avant confirmation");
    assert(!$("backup-confirm-row").classList.contains("hidden"), "confirmation visible");
    equal(w.document.activeElement.id, "backup-confirm-btn", "focus placé sur backup-confirm-btn");

    // 3) Annulation -> focus revient sur #backup-now-btn (jamais BODY)
    t.dismissExport();
    equal(t.state.backup.lastAt, null, "annulé : lastAt reste null");
    assert(!$("backup-reminder").classList.contains("hidden"), "rappel discret réaffiché");
    equal(w.document.activeElement.id, "backup-now-btn", "focus restauré sur backup-now-btn après annulation");

    // 4) Confirmation -> focus revient sur #export-btn (jamais BODY)
    t.renderBackup();
    $("backup-now-btn").focus();
    t.exportJson(false);
    t.confirmExport();
    assert(typeof t.state.backup.lastAt === "number" && t.state.backup.lastAt > 0, "confirmé : lastAt enregistré");
    assert($("backup-confirm-row").classList.contains("hidden"), "confirmation refermée");
    assert($("backup-reminder").classList.contains("hidden"), "rappel masqué après confirmation");
    equal(w.document.activeElement.id, "export-btn", "focus restauré sur export-btn après confirmation");
  } finally {
    w.HTMLAnchorElement.prototype.click = origClick;
    w.URL.createObjectURL = origCreate;
    w.URL.revokeObjectURL = origRevoke;
  }
});

test("BQ-3 : confirmExport restaure l'état et n'annonce aucun succès si saveState() échoue", () => {
  freshState();
  const previousLastAt = 123456789;
  t.state.backup.lastAt = previousLastAt;
  t.state.log = [{ t: Date.now(), text: "Avant confirmation" }];
  assert(t.saveState(), "état initial enregistré");
  const storedBefore = w.localStorage.getItem(t.STORAGE_KEY);
  const previousLog = JSON.stringify(t.state.log);
  const proto = w.Storage.prototype, realSetItem = proto.setItem;
  proto.setItem = function (key, value) {
    if (key === t.STORAGE_KEY) throw new w.DOMException("plein", "QuotaExceededError");
    return realSetItem.call(this, key, value);
  };
  try {
    equal(t.confirmExport(), false, "échec saveState() propagé");
    equal(t.state.backup.lastAt, previousLastAt, "ancienne date de sauvegarde restaurée");
    equal(JSON.stringify(t.state.log), previousLog, "journal restauré");
    equal(w.localStorage.getItem(t.STORAGE_KEY), storedBefore, "stockage persistant inchangé");
    assert(/Enregistrement impossible/i.test($("toast").textContent), "message d'erreur visible");
    assert(!/Date de sauvegarde mise à jour/i.test($("toast").textContent), "aucun faux succès");
    assert($("toast").classList.contains("error"), "toast en erreur");
  } finally {
    proto.setItem = realSetItem;
    t.saveState(); // rétablit l'état de test et réinitialise saveFailed
  }
});

test("BQ-3 : échec saveState() du rappel restaure l'état et n'annonce pas de succès", () => {
  freshState();
  t.state.backup.auto = false;
  assert(t.saveState(), "état initial enregistré");
  t.renderBackup();
  const storedBefore = w.localStorage.getItem(t.STORAGE_KEY);
  const proto = w.Storage.prototype, realSetItem = proto.setItem;
  proto.setItem = function (key, value) {
    if (key === t.STORAGE_KEY) throw new w.DOMException("plein", "QuotaExceededError");
    return realSetItem.call(this, key, value);
  };
  try {
    const toggle = $("backup-toggle");
    toggle.checked = true;
    toggle.dispatchEvent(new w.Event("change"));
    equal(t.state.backup.auto, false, "réglage rappel restauré en mémoire");
    equal(toggle.checked, false, "case à cocher restaurée");
    equal(w.localStorage.getItem(t.STORAGE_KEY), storedBefore, "stockage inchangé");
    assert(/Enregistrement impossible/i.test($("toast").textContent), "message d'erreur affiché");
    assert(!/activé|coupé/i.test($("toast").textContent), "aucune annonce de rappel enregistré");
    assert($("toast").classList.contains("error"), "toast en erreur");
  } finally {
    proto.setItem = realSetItem;
    t.saveState();
  }
});

test("BQ-1 : échec saveState() lors de l'ajout d'une note préserve la saisie et restaure l'état", () => {
  freshState();
  t.state.log = [{ t: Date.now(), text: "Note existante" }];
  t.state.notesToday = { day: "", count: 0 };
  t.state.bonusXp = 5;
  t.state.streak = { count: 1, lastDay: "" };
  assert(t.saveState(), "état initial enregistré");
  t.renderAll();
  const storedBefore = w.localStorage.getItem(t.STORAGE_KEY);
  const logBefore = JSON.stringify(t.state.log);
  const notesBefore = JSON.stringify(t.state.notesToday);
  const streakBefore = JSON.stringify(t.state.streak);
  const input = $("log-input");
  input.value = "Ma saisie à préserver";
  const proto = w.Storage.prototype, realSetItem = proto.setItem;
  proto.setItem = function (key, value) {
    if (key === t.STORAGE_KEY) throw new w.DOMException("plein", "QuotaExceededError");
    return realSetItem.call(this, key, value);
  };
  try {
    $("log-form").dispatchEvent(new w.Event("submit", { cancelable: true }));
    equal(input.value, "Ma saisie à préserver", "contenu du formulaire conservé");
    equal(JSON.stringify(t.state.log), logBefore, "journal restauré");
    equal(JSON.stringify(t.state.notesToday), notesBefore, "compteur du jour restauré");
    equal(t.state.bonusXp, 5, "bonusXp restauré");
    equal(JSON.stringify(t.state.streak), streakBefore, "série restaurée");
    equal(w.localStorage.getItem(t.STORAGE_KEY), storedBefore, "stockage inchangé");
    assert(/Enregistrement impossible/i.test($("toast").textContent), "message d'erreur visible");
    assert(!/Série de/i.test($("toast").textContent), "pas de faux toast de série");
    assert($("toast").classList.contains("error"), "toast en erreur");
  } finally {
    input.value = "";
    proto.setItem = realSetItem;
    t.saveState();
  }
});

test("BQ-4 : refus explicite des sauvegardes de version future", () => {
  freshState();
  for (const v of [t.SAVE_VERSION + 1, 999, String(t.SAVE_VERSION + 10)]) {
    let err = null;
    try { t.parseBackup(JSON.stringify({ version: v, completed: ["quickdraw"] })); } catch (e) { err = e; }
    assert(err && err.code === "FUTURE_VERSION", `version ${v} refusée`);
  }
  const okCurrent = t.parseBackup(JSON.stringify({ version: t.SAVE_VERSION, completed: ["yolo"] }));
  equal(okCurrent.completed, ["yolo"], "version courante acceptée");
  const okLegacy = t.parseBackup(JSON.stringify({ completed: ["quickdraw"] }));
  equal(okLegacy.completed, ["quickdraw"], "ancienne sauvegarde sans version acceptée");
});

test("BQ-5 : ghGet expire proprement avec AbortController et nettoie le timer", async () => {
  const origFetch = w.fetch;
  const origClear = w.clearTimeout;
  let aborted = false, cleared = 0;
  w.clearTimeout = function (id) { cleared++; return origClear.call(w, id); };
  w.fetch = function (_url, opts) {
    return new Promise((_resolve, reject) => {
      if (opts && opts.signal) {
        opts.signal.addEventListener("abort", () => {
          aborted = true;
          const e = new Error("Aborted");
          e.name = "AbortError";
          reject(e);
        });
      }
    });
  };
  try {
    let err = null;
    try { await t.ghGet("/users/octocat", 40); } catch (e) { err = e; }
    assert(err && err.kind === "timeout", "erreur timeout levée");
    assert(aborted, "signal AbortController déclenché");
    assert(cleared >= 1, "clearTimeout appelé");
  } finally {
    w.fetch = origFetch;
    w.clearTimeout = origClear;
  }
});

async function run() {
  await loadApp();
  await sleep(300);
  const list = document.getElementById("results");
  for (const t of tests) {
    const li = document.createElement("li");
    try {
      await t.fn();
      li.className = "pass";
      li.textContent = `✅ ${t.name}`;
      results.push({ name: t.name, ok: true });
    } catch (e) {
      li.className = "fail";
      li.textContent = `❌ ${t.name}`;
      const small = document.createElement("small");
      small.textContent = e && e.message ? e.message : String(e);
      li.appendChild(small);
      results.push({ name: t.name, ok: false, error: small.textContent });
    }
    list.appendChild(li);
  }
  try { freshState(); localStorage.removeItem("badgequest_test"); } catch (e) { /* ignoré */ }
  const failed = results.filter((r) => !r.ok).length;
  const summary = document.getElementById("summary");
  summary.className = failed ? "ko" : "ok";
  summary.textContent = failed ? `❌ ${failed} test(s) en échec sur ${results.length}` : `✅ ${results.length} tests réussis`;
  window.TEST_RESULTS = results;
}

run();
