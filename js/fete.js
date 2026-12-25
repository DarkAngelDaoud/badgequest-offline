/* BadgeQuest Offline · Lot 4 (KVES-DNA-PRIVACY-2026-12-24) : moteur commun de thèmes saisonniers, fêtes marocaines et calendrier musulman hors ligne (FR/EN/AR). */
(function (root) {
  'use strict';

  const STORE_MODE = 'badgequest-fete';
  const STORE_OFFSET = 'badgequest-fete-offset';

  // Catalogue officiel des clés de thèmes (référencé par LOT-4 §13).
  const THEME_IDS = [
    'printemps', 'ete', 'automne', 'hiver',
    'ramadan', 'aid_fitr', 'aid_adha', 'moharrem', 'mawlid',
    'maroc', 'yennayer', 'mille_etoiles',
    'neige', 'zellige', 'feux'
  ];

  // Décor de fin d'année hérité (17 décembre – 10 janvier), conservé avec les 4 SVG historiques (13 231 octets, << 51 200 o).
  const FETES = [
    ['neige', '12-17', '12-24'],
    ['zellige', '12-25', '12-31'],
    ['feux', '01-01', '01-10']
  ];

  // Fêtes nationales marocaines officielles à thème propre (BO n° 7480 du 05/02/2026 : 31 oct. inclus).
  // Le 1er mai (Fête du Travail) est volontairement absent : aucun thème propre, laisse Ramadan/période longue ou la saison active.
  const MAROC_FIXES = {
    '01-11': 'fete.maroc.manifeste',
    '07-30': 'fete.maroc.trone',
    '08-14': 'fete.maroc.oued',
    '08-20': 'fete.maroc.revolution',
    '08-21': 'fete.maroc.jeunesse',
    '10-31': 'fete.maroc.unite',
    '11-06': 'fete.maroc.marche',
    '11-18': 'fete.maroc.independance'
  };

  // Table de secours locale Umm al-Qura (horizon initial 2026–2035 inclus, vérifiée via Node 22 Intl icu).
  // Utilisée uniquement si Intl.DateTimeFormat('en-u-ca-islamic-umalqura') est absent, lève une erreur ou renvoie des valeurs invalides.
  const FALLBACK_MIN_YEAR = 2026;
  const FALLBACK_MAX_YEAR = 2035;
  const FETE_FALLBACK = {
    ramadan: [
      ['2026-02-18', '2026-03-19'],
      ['2027-02-08', '2027-03-08'],
      ['2028-01-28', '2028-02-25'],
      ['2029-01-16', '2029-02-13'],
      ['2030-01-05', '2030-02-03'],
      ['2030-12-26', '2031-01-23'],
      ['2031-12-16', '2032-01-13'],
      ['2032-12-04', '2033-01-02'],
      ['2033-11-23', '2033-12-22'],
      ['2034-11-12', '2034-12-11'],
      ['2035-11-01', '2035-11-30']
    ],
    aid_fitr: [
      ['2026-03-20', '2026-03-21'],
      ['2027-03-09', '2027-03-10'],
      ['2028-02-26', '2028-02-27'],
      ['2029-02-14', '2029-02-15'],
      ['2030-02-04', '2030-02-05'],
      ['2031-01-24', '2031-01-25'],
      ['2032-01-14', '2032-01-15'],
      ['2033-01-03', '2033-01-04'],
      ['2033-12-23', '2033-12-24'],
      ['2034-12-12', '2034-12-13'],
      ['2035-12-01', '2035-12-02']
    ],
    aid_adha: [
      ['2026-05-27', '2026-05-28'],
      ['2027-05-16', '2027-05-17'],
      ['2028-05-05', '2028-05-06'],
      ['2029-04-24', '2029-04-25'],
      ['2030-04-13', '2030-04-14'],
      ['2031-04-02', '2031-04-03'],
      ['2032-03-22', '2032-03-23'],
      ['2033-03-12', '2033-03-13'],
      ['2034-03-01', '2034-03-02'],
      ['2035-02-19', '2035-02-20']
    ],
    moharrem: [
      '2026-06-16', '2027-06-06', '2028-05-25', '2029-05-14', '2030-05-04',
      '2031-04-23', '2032-04-11', '2033-04-01', '2034-03-22', '2035-03-11'
    ],
    mawlid: [
      '2026-08-25', '2027-08-14', '2028-08-03', '2029-07-24', '2030-07-13',
      '2031-07-02', '2032-06-20', '2033-06-10', '2034-05-30', '2035-05-20'
    ]
  };

  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function toIso(y, m, d) { return y + '-' + pad2(m) + '-' + pad2(d); }
  function toMd(m, d) { return pad2(m) + '-' + pad2(d); }

  function localParts(dateInput) {
    if (dateInput && typeof dateInput === 'object' && typeof dateInput.y === 'number') {
      return { y: dateInput.y, m: dateInput.m, d: dateInput.d };
    }
    const dt = dateInput instanceof Date ? dateInput : new Date();
    const y = dt.getFullYear();
    if (!Number.isFinite(y) || y < 1970 || y > 2100) return null;
    return { y: y, m: dt.getMonth() + 1, d: dt.getDate() };
  }

  // Décale une date civile (y, m, d) sans jamais passer par une chaîne YYYY-MM-DD analysée en UTC.
  function addDays(y, m, d, delta) {
    const dt = new Date(Date.UTC(y, m - 1, d + delta, 12, 0, 0));
    return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
  }

  function saison(m) {
    // Saisons météorologiques (décision 1 validée) : mars/juin/septembre/décembre.
    if (m >= 3 && m <= 5) return 'printemps';
    if (m >= 6 && m <= 8) return 'ete';
    if (m >= 9 && m <= 11) return 'automne';
    return 'hiver';
  }

  function decorFinAnnee(md) {
    // Décision propriétaire 24/12/2026 (#8045761114) : « Le Royaume des Mille Étoiles » du 17 déc. au 10 janv.
    // Les anciens décors (neige, zellige, feux) restent disponibles dans le sélecteur manuel avec leurs 4 SVG intacts.
    if (md >= '12-17' || md <= '01-10') return 'mille_etoiles';
    return null;
  }

  function defaultIntlHijri(y, m, d) {
    if (typeof Intl === 'undefined' || typeof Intl.DateTimeFormat !== 'function') return null;
    try {
      const fmt = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
        year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'UTC'
      });
      // Vérifie que le moteur accepte réellement un calendrier islamique (et ne retombe pas sur grégorien).
      const opts = fmt.resolvedOptions && fmt.resolvedOptions();
      if (!opts || !opts.calendar || opts.calendar.indexOf('islamic') !== 0) return null;
      const parts = fmt.formatToParts(new Date(Date.UTC(y, m - 1, d, 12, 0, 0)));
      const map = {};
      for (let i = 0; i < parts.length; i++) map[parts[i].type] = parts[i].value;
      const hy = parseInt(map.year, 10);
      const hm = parseInt(map.month, 10);
      const hd = parseInt(map.day, 10);
      if (!Number.isFinite(hy) || !Number.isFinite(hm) || !Number.isFinite(hd)) return null;
      if (hm < 1 || hm > 12 || hd < 1 || hd > 30 || hy < 1300 || hy > 1600) return null;
      return { y: hy, m: hm, d: hd };
    } catch {
      return null;
    }
  }

  function fallbackEvents(y, m, d) {
    if (y < FALLBACK_MIN_YEAR || y > FALLBACK_MAX_YEAR) return { punctual: null, ramadan: false, covered: false };
    const iso = toIso(y, m, d);
    for (let i = 0; i < FETE_FALLBACK.aid_fitr.length; i++) {
      const r = FETE_FALLBACK.aid_fitr[i];
      if (iso >= r[0] && iso <= r[1]) return { punctual: 'aid_fitr', ramadan: false, covered: true };
    }
    for (let i = 0; i < FETE_FALLBACK.aid_adha.length; i++) {
      const r = FETE_FALLBACK.aid_adha[i];
      if (iso >= r[0] && iso <= r[1]) return { punctual: 'aid_adha', ramadan: false, covered: true };
    }
    if (FETE_FALLBACK.moharrem.indexOf(iso) !== -1) return { punctual: 'moharrem', ramadan: false, covered: true };
    if (FETE_FALLBACK.mawlid.indexOf(iso) !== -1) return { punctual: 'mawlid', ramadan: false, covered: true };
    for (let i = 0; i < FETE_FALLBACK.ramadan.length; i++) {
      const r = FETE_FALLBACK.ramadan[i];
      if (iso >= r[0] && iso <= r[1]) return { punctual: null, ramadan: true, covered: true };
    }
    return { punctual: null, ramadan: false, covered: true };
  }

  function resolveIslamic(y, m, d, offset, hijriFn) {
    // Un réglage +1 décale la date affichée de +1 jour grégorien (on évalue donc la veille côté Umm al-Qura).
    const shifted = addDays(y, m, d, -offset);
    const h = (hijriFn || defaultIntlHijri)(shifted.y, shifted.m, shifted.d);
    if (h && Number.isFinite(h.m) && Number.isFinite(h.d) && h.m >= 1 && h.m <= 12 && h.d >= 1 && h.d <= 30) {
      if (h.m === 10 && (h.d === 1 || h.d === 2)) return { source: 'intl', punctual: 'aid_fitr', ramadan: false, hijri: h };
      if (h.m === 12 && (h.d === 10 || h.d === 11)) return { source: 'intl', punctual: 'aid_adha', ramadan: false, hijri: h };
      if (h.m === 1 && h.d === 1) return { source: 'intl', punctual: 'moharrem', ramadan: false, hijri: h };
      if (h.m === 3 && h.d === 12) return { source: 'intl', punctual: 'mawlid', ramadan: false, hijri: h };
      if (h.m === 9) return { source: 'intl', punctual: null, ramadan: true, hijri: h };
      return { source: 'intl', punctual: null, ramadan: false, hijri: h };
    }
    const fb = fallbackEvents(shifted.y, shifted.m, shifted.d);
    return { source: fb.covered ? 'fallback' : 'none', punctual: fb.punctual, ramadan: fb.ramadan, hijri: null };
  }

  function normalizeOffset(v) {
    const n = parseInt(v, 10);
    if (n === -1 || n === 1) return n;
    return 0;
  }

  function normalizeMode(raw) {
    // Migration héritée LOT-4 §11.12 : '0' reste strictement désactivé ('off'), jamais converti en 'auto'.
    if (raw === '0' || raw === 'off') return 'off';
    if (raw === 'season') return 'season';
    if (raw && THEME_IDS.indexOf(raw) !== -1) return raw;
    return 'auto';
  }

  function resolveAuto(dateInput, options) {
    const opts = options || {};
    const parts = localParts(dateInput);
    if (!parts) return { key: null, season: null, reason: 'invalid_date', voeu: null, source: 'none', islamic: null };
    const { y, m, d } = parts;
    const md = toMd(m, d);
    const sea = saison(m);
    const off = normalizeOffset(opts.offset);
    const isl = resolveIslamic(y, m, d, off, opts.hijriFn);

    // 2a. Aïd al-Fitr / Aïd al-Adha (2 jours) : priorité absolue parmi les événements ponctuels.
    if (isl.punctual === 'aid_fitr' || isl.punctual === 'aid_adha') {
      return { key: isl.punctual, season: sea, reason: isl.punctual, voeu: 'fete.v.' + isl.punctual, source: isl.source, islamic: isl.hijri };
    }
    // 2b. 1er janvier : « Le Royaume des Mille Étoiles », même pendant Ramadan ou le décor.
    if (md === '01-01') {
      return { key: 'mille_etoiles', season: sea, reason: 'nouvel_an', voeu: 'fete.v.mille_etoiles', source: 'civil', islamic: isl.hijri };
    }
    // 2c. 14 janvier : Yennayer (prioritaire sur Ramadan, après l'Aïd al-Fitr).
    if (md === '01-14') {
      return { key: 'yennayer', season: sea, reason: 'yennayer', voeu: 'fete.v.yennayer', source: 'civil', islamic: isl.hijri };
    }
    // 2d. Autres fêtes religieuses ponctuelles (1er Moharrem, Mawlid).
    if (isl.punctual === 'moharrem' || isl.punctual === 'mawlid') {
      return { key: isl.punctual, season: sea, reason: isl.punctual, voeu: 'fete.v.' + isl.punctual, source: isl.source, islamic: isl.hijri };
    }
    // 2e. Fêtes nationales marocaines officielles à thème propre (le 1er mai n'en a pas).
    if (MAROC_FIXES[md]) {
      return { key: 'maroc', season: sea, reason: md, voeu: MAROC_FIXES[md], source: 'civil', islamic: isl.hijri };
    }
    // 3a. Période longue : Ramadan (prioritaire sur le décor de fin d'année).
    if (isl.ramadan) {
      return { key: 'ramadan', season: sea, reason: 'ramadan', voeu: 'fete.v.ramadan', source: isl.source, islamic: isl.hijri };
    }
    // 3b. Période longue : décor de fin d'année (17 déc. – 10 janv. : « Le Royaume des Mille Étoiles »).
    const fin = decorFinAnnee(md);
    if (fin) {
      return { key: fin, season: sea, reason: 'fin_annee', voeu: 'fete.v.' + fin, source: 'civil', islamic: isl.hijri };
    }
    // 4. Saison météorologique.
    return { key: sea, season: sea, reason: 'saison', voeu: 'fete.v.' + sea, source: 'season', islamic: isl.hijri };
  }

  function resolve(dateInput, options) {
    const opts = options || {};
    const mode = normalizeMode(opts.mode);
    const auto = resolveAuto(dateInput, opts);
    if (mode === 'off') return { key: null, mode: 'off', auto: auto, voeu: null, season: auto.season, source: 'manual' };
    if (mode === 'season') {
      const sk = auto.season;
      return { key: sk, mode: 'manual', selected: 'season', auto: auto, voeu: sk ? 'fete.v.' + sk : null, season: sk, source: 'manual' };
    }
    if (mode !== 'auto') {
      return { key: mode, mode: 'manual', selected: mode, auto: auto, voeu: mode === 'feux' ? 'fete.an' : (mode === 'neige' || mode === 'zellige' ? 'fete.fin' : 'fete.v.' + mode), season: auto.season, source: 'manual' };
    }
    return { key: auto.key, mode: 'auto', selected: 'auto', auto: auto, voeu: auto.voeu, season: auto.season, source: auto.source };
  }

  const API = {
    STORE_MODE, STORE_OFFSET, THEME_IDS, FETES, MAROC_FIXES, FETE_FALLBACK,
    FALLBACK_MIN_YEAR, FALLBACK_MAX_YEAR,
    addDays, saison, decorFinAnnee, defaultIntlHijri, fallbackEvents,
    normalizeOffset, normalizeMode, resolveAuto, resolve
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
    return;
  }
  root.KVES_FETES = API;
})(typeof globalThis !== 'undefined' ? globalThis : window);
