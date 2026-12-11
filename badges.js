/* BadgeQuest Offline — logos des badges (SVG originaux, dessinés pour l'appli).
   Ce ne sont pas les images officielles de GitHub : seulement des pictos inspirés du thème de chaque badge. */
"use strict";

const BADGE_ART = {
  quickdraw: {
    from: "#fbbf24", to: "#ea580c",
    glyph: '<path d="M35.5 10 17 36h12.5L26 54l20.5-27.5H34z" fill="#fff"/>'
  },
  pull_shark: {
    from: "#22d3ee", to: "#2563eb",
    glyph: '<path d="M13 41c10-1 17-10 21-27 3 12 9 22 18 27z" fill="#fff"/>' +
      '<path d="M11 49q5.25-4.5 10.5 0t10.5 0 10.5 0 10.5 0" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round"/>'
  },
  yolo: {
    from: "#f0abfc", to: "#c026d3",
    glyph: '<path d="M32 9c8 6 11.5 16 9.5 29h-19C20.5 25 24 15 32 9z" fill="#fff"/>' +
      '<circle cx="32" cy="25" r="4.2" fill="{to}"/>' +
      '<path d="M22.8 31 15 41.5h8.6zM41.2 31l7.8 10.5h-8.6z" fill="#fff"/>' +
      '<path d="M27.5 42h9L32 53z" fill="#fff" opacity=".75"/>'
  },
  pair_extraordinaire: {
    from: "#4ade80", to: "#15803d",
    glyph: '<circle cx="24" cy="24" r="6.5" fill="#fff"/><circle cx="40" cy="24" r="6.5" fill="#fff" opacity=".85"/>' +
      '<path d="M12.5 48c0-8.5 5-13 11.5-13s11.5 4.5 11.5 13" fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round"/>' +
      '<path d="M28.5 48c0-8.5 5-13 11.5-13s11.5 4.5 11.5 13" fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round" opacity=".85"/>'
  },
  galaxy_brain: {
    from: "#a78bfa", to: "#5b21b6",
    glyph: '<circle cx="32" cy="33" r="10.5" fill="#fff"/>' +
      '<ellipse cx="32" cy="33" rx="21" ry="6.5" fill="none" stroke="#fff" stroke-width="3" transform="rotate(-22 32 33)"/>' +
      '<path d="M48 11l1.6 3.6 3.6 1.6-3.6 1.6L48 21.4l-1.6-3.6-3.6-1.6 3.6-1.6zM16 44l1.1 2.4 2.4 1.1-2.4 1.1L16 51l-1.1-2.4-2.4-1.1 2.4-1.1z" fill="#fff"/>'
  },
  starstruck: {
    from: "#fde047", to: "#f59e0b",
    glyph: '<path d="M32 10.5l6.4 13.8 15.1 1.7-11.3 10.2 3.2 14.9L32 43.5l-13.4 7.6 3.2-14.9L10.5 26l15.1-1.7z" fill="#fff" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>'
  },
  public_sponsor: {
    from: "#fb7185", to: "#e11d48",
    glyph: '<path d="M32 50C15 39 11 29.5 14.5 22.5c3.7-7.2 12.6-7.6 17.5-.8 4.9-6.8 13.8-6.4 17.5.8C53 29.5 49 39 32 50z" fill="#fff"/>'
  }
};

let badgeUid = 0;

/* Renvoie le SVG d'un badge. Un identifiant unique par appel évite les conflits de dégradés. */
function badgeSvg(id) {
  const art = BADGE_ART[id];
  if (!art) return "";
  const g = `bq-g${++badgeUid}`;
  const s = `bq-s${badgeUid}`;
  return `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
<defs>
<linearGradient id="${g}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${art.from}"/><stop offset="1" stop-color="${art.to}"/></linearGradient>
<linearGradient id="${s}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/></linearGradient>
</defs>
<rect x="2" y="2" width="60" height="60" rx="19" fill="url(#${g})"/>
<rect x="2" y="2" width="60" height="60" rx="19" fill="url(#${s})"/>
${art.glyph.replace(/\{to\}/g, art.to)}
</svg>`;
}

function badgeColor(id) {
  const art = BADGE_ART[id];
  return art ? { from: art.from, to: art.to } : { from: "#8b949e", to: "#30363d" };
}
