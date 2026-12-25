// Tests unitaires Lot 4 (KVES-DNA-PRIVACY-2026-12-24) : couvre les 15 cas de LOT-4 §11 (hors ligne, zéro réseau).
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const F = require('../js/fete.js');

let ok = 0, ko = 0;
function T(name, cond, detail) {
  if (cond) { console.log('OK  ', name); ok++; }
  else { console.error('FAIL', name, detail || ''); ko++; }
}
const dt = (y, m, d) => ({ y, m, d });

// 1. Frontières des saisons météorologiques (incl. années bissextiles 2028)
T('saisons : 28 févr. = hiver', F.saison(2) === 'hiver');
T('saisons : 29 févr. 2028 = hiver', F.resolveAuto(dt(2028, 2, 29), { hijriFn: () => null }).season === 'hiver');
T('saisons : 1er mars = printemps', F.saison(3) === 'printemps');
T('saisons : 31 mai = printemps', F.saison(5) === 'printemps');
T('saisons : 1er juin = ete', F.saison(6) === 'ete');
T('saisons : 31 août = ete', F.saison(8) === 'ete');
T('saisons : 1er sept. = automne', F.saison(9) === 'automne');
T('saisons : 30 nov. = automne', F.saison(11) === 'automne');
T('saisons : 1er déc. = hiver', F.saison(12) === 'hiver');
T('saisons : 16 déc. 2026 = hiver', F.resolveAuto(dt(2026, 12, 16)).key === 'hiver');

// 2. 1er janvier et fêtes nationales marocaines officielles (dont 31 oct. BO n° 7480)
const fixedChecks = [
  [2026, 1, 1, 'mille_etoiles'],
  [2027, 1, 11, 'maroc'],
  [2027, 1, 14, 'yennayer'],
  [2027, 7, 30, 'maroc'],
  [2026, 8, 14, 'maroc'],
  [2026, 8, 20, 'maroc'],
  [2026, 8, 21, 'maroc'],
  [2026, 10, 31, 'maroc'],
  [2026, 11, 6, 'maroc'],
  [2026, 11, 18, 'maroc']
];
for (const [y, m, d, expected] of fixedChecks) {
  const r = F.resolveAuto(dt(y, m, d), { hijriFn: () => ({ y: 1448, m: 4, d: 10 }) });
  T(`fixe ${y}-${m}-${d} = ${expected}`, r.key === expected, r);
}

// 3. 1er mai : aucun thème propre (laisse Ramadan actif, sinon printemps)
const mayWithRamadan = F.resolveAuto(dt(2030, 5, 1), { hijriFn: () => ({ y: 1451, m: 9, d: 15 }) });
const mayNoLong = F.resolveAuto(dt(2027, 5, 1), { hijriFn: () => ({ y: 1448, m: 11, d: 24 }) });
T('1er mai pendant Ramadan : Ramadan reste actif', mayWithRamadan.key === 'ramadan', mayWithRamadan);
T('1er mai hors période longue : saison printemps', mayNoLong.key === 'printemps', mayNoLong);

// 4. Événements musulmans via API simulée (mois 9, 1 Shawwal x2, 10 Dhou al-Hijja x2, 1 Moharrem, 12 Rabî al-Awwal)
const mockEvents = [
  [{ y: 1448, m: 9, d: 1 }, 'ramadan'],
  [{ y: 1448, m: 9, d: 30 }, 'ramadan'],
  [{ y: 1448, m: 10, d: 1 }, 'aid_fitr'],
  [{ y: 1448, m: 10, d: 2 }, 'aid_fitr'],
  [{ y: 1448, m: 10, d: 3 }, 'printemps'],
  [{ y: 1448, m: 12, d: 10 }, 'aid_adha'],
  [{ y: 1448, m: 12, d: 11 }, 'aid_adha'],
  [{ y: 1449, m: 1, d: 1 }, 'moharrem'],
  [{ y: 1449, m: 3, d: 12 }, 'mawlid']
];
for (const [h, exp] of mockEvents) {
  const r = F.resolveAuto(dt(2027, 4, 15), { hijriFn: () => h });
  T(`islamique ${h.y}-${h.m}-${h.d} = ${exp}`, r.key === exp, r);
}

// 5. Fallback local si Intl absent / lève exception / renvoie calendrier grégorien ou valeurs invalides
T('fallback si hijriFn renvoie null (2026-03-20 = aid_fitr)', (() => {
  const r = F.resolveAuto(dt(2026, 3, 20), { hijriFn: () => null });
  return r.key === 'aid_fitr' && r.source === 'fallback';
})());
T('fallback si hijriFn renvoie mois invalide (13)', (() => {
  const r = F.resolveAuto(dt(2026, 6, 16), { hijriFn: () => ({ y: 1448, m: 13, d: 1 }) });
  return r.key === 'moharrem' && r.source === 'fallback';
})());
const origIntl = global.Intl;
try {
  global.Intl = undefined;
  const r = F.resolveAuto(dt(2026, 5, 27));
  T('Intl absent -> fallback aid_adha', r.key === 'aid_adha' && r.source === 'fallback', r);
  const rOut = F.resolveAuto(dt(2040, 4, 10));
  T('année hors table (2040) + Intl absent -> saison sans date inventée', rOut.key === 'printemps' && rOut.source === 'season' && rOut.islamic === null && F.fallbackEvents(2040, 4, 10).covered === false, rOut);
} finally {
  global.Intl = origIntl;
}
try {
  global.Intl = { DateTimeFormat: function () { throw new Error('boom'); } };
  const r = F.resolveAuto(dt(2026, 8, 25));
  T('Intl lève exception -> fallback mawlid', r.key === 'mawlid' && r.source === 'fallback', r);
} finally {
  global.Intl = origIntl;
}

// 6. Cohérence exacte de la table de secours 2026–2035 avec Node 22 Intl icu (3 652 jours)
let fbDiffs = 0;
let cur = new Date(Date.UTC(2026, 0, 1, 12));
const end = new Date(Date.UTC(2035, 11, 31, 12));
while (cur <= end) {
  const p = dt(cur.getUTCFullYear(), cur.getUTCMonth() + 1, cur.getUTCDate());
  const a = F.resolveAuto(p);
  const b = F.resolveAuto(p, { hijriFn: () => null });
  if (a.key !== b.key) fbDiffs++;
  cur = new Date(cur.getTime() + 864e5);
}
T('table de secours 2026–2035 identique à Intl sur 3 652 jours', fbDiffs === 0, fbDiffs);

// 7. Chevauchements réels exigés par LOT-4 §11.13 & §11.14 (Umm al-Qura, offset 0)
const overlaps = [
  [2031, 1, 1, 'mille_etoiles'],
  [2031, 1, 2, 'ramadan'],
  [2031, 1, 11, 'maroc'],
  [2030, 1, 14, 'yennayer'],
  [2031, 1, 14, 'yennayer'],
  [2033, 1, 3, 'aid_fitr'],
  [2032, 1, 14, 'aid_fitr'],
  [2027, 8, 14, 'mawlid']
];
for (const [y, m, d, exp] of overlaps) {
  const r = F.resolveAuto(dt(y, m, d));
  T(`chevauchement ${y}-${m}-${d} = ${exp}`, r.key === exp, r);
}
// Fixture synthétique : 11 janvier 2030 en Ramadan -> Manifeste de l'Indépendance gagne
const fix20300111 = F.resolveAuto(dt(2030, 1, 11), { hijriFn: () => ({ y: 1451, m: 9, d: 7 }) });
const fix20300112 = F.resolveAuto(dt(2030, 1, 12), { hijriFn: () => ({ y: 1451, m: 9, d: 8 }) });
T('fixture 2030-01-11 (Ramadan) : Manifeste gagne', fix20300111.key === 'maroc', fix20300111);
T('fixture 2030-01-12 (Ramadan) : Ramadan reste actif', fix20300112.key === 'ramadan', fix20300112);

// 8. Correction lunaire locale -1 / 0 / +1 (changement de mois/année + 2 janv. 2031 + limite 10 janv.)
T('offset 0 : 2030-12-25 = mille_etoiles, 2030-12-26 = ramadan', F.resolveAuto(dt(2030, 12, 25), { offset: 0 }).key === 'mille_etoiles' && F.resolveAuto(dt(2030, 12, 26), { offset: 0 }).key === 'ramadan');
T('offset -1 : 2030-12-25 = ramadan (avance 1 j)', F.resolveAuto(dt(2030, 12, 25), { offset: -1 }).key === 'ramadan');
T('offset +1 : 2030-12-26 = mille_etoiles, 2030-12-27 = ramadan (décale +1 j)', F.resolveAuto(dt(2030, 12, 26), { offset: 1 }).key === 'mille_etoiles' && F.resolveAuto(dt(2030, 12, 27), { offset: 1 }).key === 'ramadan');
T('offset -1/+1 sur 2031-01-02 : Ramadan actif', F.resolveAuto(dt(2031, 1, 2), { offset: -1 }).key === 'ramadan' && F.resolveAuto(dt(2031, 1, 2), { offset: 1 }).key === 'ramadan');
T('offset -1/+1 sur limite 2031-01-10 : Ramadan (vs décor)', F.resolveAuto(dt(2031, 1, 10), { offset: -1 }).key === 'ramadan' && F.resolveAuto(dt(2031, 1, 10), { offset: 1 }).key === 'ramadan');
T('offset +1 passage année : 2031-12-16 = hiver (pas encore ramadan), 2031-12-17 = ramadan', F.resolveAuto(dt(2031, 12, 16), { offset: 1 }).key === 'hiver' && F.resolveAuto(dt(2031, 12, 17), { offset: 1 }).key === 'ramadan');

// 9. Migration amk.fete = '0' et modes manuels
T('migration "0" reste off', F.normalizeMode('0') === 'off' && F.resolve(dt(2026, 12, 20), { mode: '0' }).key === null);
T('mode "season" renvoie la saison même pendant fête', F.resolve(dt(2031, 1, 1), { mode: 'season' }).key === 'hiver');
T('mode manuel "yennayer" prime sur automatique', F.resolve(dt(2026, 7, 15), { mode: 'yennayer' }).key === 'yennayer');
T('mode "auto" ou "1" rétablit le calcul automatique', F.normalizeMode('1') === 'auto' && F.resolve(dt(2026, 12, 20), { mode: 'auto' }).key === 'mille_etoiles');

// 10. Décor fin d'année hérité + budget 50 KiB (51 200 o)
T('décor 17 déc. – 10 janv. = mille_etoiles (anciens thèmes dispo en manuel)',
  F.resolveAuto(dt(2026, 12, 17), { hijriFn: () => ({ y: 1448, m: 7, d: 1 }) }).key === 'mille_etoiles' &&
  F.resolveAuto(dt(2026, 12, 25), { hijriFn: () => ({ y: 1448, m: 7, d: 9 }) }).key === 'mille_etoiles' &&
  F.resolveAuto(dt(2027, 1, 2), { hijriFn: () => ({ y: 1448, m: 7, d: 17 }) }).key === 'mille_etoiles' &&
  F.resolveAuto(dt(2027, 1, 10), { hijriFn: () => ({ y: 1448, m: 7, d: 25 }) }).key === 'mille_etoiles' &&
  F.resolve(dt(2026, 7, 15), { mode: 'neige' }).key === 'neige' &&
  F.resolve(dt(2026, 7, 15), { mode: 'zellige' }).key === 'zellige' &&
  F.resolve(dt(2026, 7, 15), { mode: 'feux' }).key === 'feux'
);
const root = path.resolve(__dirname, '..');
const svgs = ['fete-neige.svg', 'fete-zellige.svg', 'fete-feux.svg', 'fete-toits.svg'];
const totalBytes = svgs.reduce((s, f) => s + fs.statSync(path.join(root, 'icons', f)).size, 0);
T(`budget actifs SVG conservés (${totalBytes} o <= 51 200 o)`, totalBytes === 13231 && totalBytes <= 51200, totalBytes);

console.log(`${ok} OK, ${ko} échecs`);
process.exit(ko ? 1 : 0);
