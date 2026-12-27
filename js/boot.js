/* BadgeQuest Offline — Application immédiate du thème, de la langue et du décor de fête avant le premier affichage (évite les flashs et sauts de page). */
(function () {
  "use strict";
  var TEST = /[?&]test=1\b/.test(location.search);
  var KEY = TEST ? "badgequest_test" : "badgequest_offline_v1";
  var THEME_COLOR = { light: "#EEF3F7", dark: "#0B1621", neon: "#07030f", pastel: "#fbf6fb", deep: "#000000" };
  var VALID = { auto: 1, light: 1, dark: 1, neon: 1, pastel: 1, deep: 1 };
  var theme = "auto", lang = null;
  try {
    var raw = localStorage.getItem(KEY);
    if (raw) {
      var st = JSON.parse(raw);
      if (st && typeof st === "object") {
        if (VALID[st.theme]) theme = st.theme;
        if (st.lang === "fr" || st.lang === "en") lang = st.lang;
      }
    }
  } catch (e) {}
  if (!lang) {
    var nav = (navigator.language || "fr").toLowerCase();
    lang = nav.indexOf("en") === 0 ? "en" : "fr";
  }
  var root = document.documentElement;
  root.dataset.theme = theme;
  root.lang = lang;
  root.dataset.bqReady = "0";
  window.__bqReadyTimer = setTimeout(function () { root.dataset.bqReady = "1"; }, 1200);
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    var isLight = window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches;
    var ck = theme === "auto" ? (isLight ? "light" : "dark") : theme;
    meta.setAttribute("content", THEME_COLOR[ck] || THEME_COLOR.light);
  }
  try {
    if (window.KVES_FETES) {
      var mode = window.KVES_FETES.normalizeMode(localStorage.getItem("badgequest-fete"));
      var offset = window.KVES_FETES.normalizeOffset(localStorage.getItem("badgequest-fete-offset"));
      var now = new Date();
      var res = window.KVES_FETES.resolve({ y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() }, { mode: mode, offset: offset });
      if (res && res.key) root.dataset.fete = res.key;
      else delete root.dataset.fete;
    }
  } catch (e) {}
})();
