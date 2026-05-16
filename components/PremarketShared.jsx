// ── PREMARKET SHARED — constants, palette, helpers, CSV parser ─────────────
// Match the dashboard's cooler accent system (cyan-anchored). Sentiments
// span hue cool→warm but share chroma so they live in the same world as the
// rest of the UI.

const PM_SENTIMENTS = ['Bullish','Cautiously Bullish','Neutral','Cautiously Bearish','Bearish'];
const PM_STRUCTURES = ['Bullish','Bearish','Neutral','Consolidation','Trending Up','Trending Down'];

// Tonal sentiment palette — derived from the site's slate-blue chrome (hue 250,
// low chroma) with a single cyan accent (#5ABCCC ≈ hue 200). All sentiments
// share the same desaturated neutral background; only the text and a thin
// accent rail carry directional hue. "Cautious" steps drop chroma further so
// strong/cautious live in the same family without competing colors.
//
// bullish → cyan (200)        same hue as the app's accent
// bearish → muted rose (15)   warm but desaturated, not Notion red
// neutral → slate (250)       same hue as the chrome itself
const _SENT_BG     = 'oklch(20% 0.014 250 / 0.55)';        // shared dim slate base
const _SENT_BORDER = 'oklch(36% 0.014 250 / 0.45)';        // shared neutral border

const PM_SENT_STYLE = {
  'Bullish': {
    bg:     _SENT_BG,
    border: _SENT_BORDER,
    text:   'oklch(78% 0.085 200)',
    dot:    'oklch(70% 0.10 200)',
    rail:   'oklch(70% 0.10 200)',
  },
  'Cautiously Bullish': {
    bg:     _SENT_BG,
    border: _SENT_BORDER,
    text:   'oklch(74% 0.045 200)',
    dot:    'oklch(64% 0.05 200)',
    rail:   'oklch(64% 0.05 200)',
  },
  'Neutral': {
    bg:     _SENT_BG,
    border: _SENT_BORDER,
    text:   'oklch(68% 0.010 250)',
    dot:    'oklch(55% 0.010 250)',
    rail:   'oklch(45% 0.010 250)',
  },
  'Cautiously Bearish': {
    bg:     _SENT_BG,
    border: _SENT_BORDER,
    text:   'oklch(72% 0.055 15)',
    dot:    'oklch(62% 0.06 15)',
    rail:   'oklch(62% 0.06 15)',
  },
  'Bearish': {
    bg:     _SENT_BG,
    border: _SENT_BORDER,
    text:   'oklch(74% 0.090 15)',
    dot:    'oklch(66% 0.10 15)',
    rail:   'oklch(66% 0.10 15)',
  },
};

const PM_STRUCT_STYLE = {
  'Bullish':       PM_SENT_STYLE['Bullish'],
  'Trending Up':   PM_SENT_STYLE['Bullish'],
  'Bearish':       PM_SENT_STYLE['Bearish'],
  'Trending Down': PM_SENT_STYLE['Bearish'],
  'Neutral':       PM_SENT_STYLE['Neutral'],
  'Consolidation':{
    bg:     _SENT_BG,
    border: _SENT_BORDER,
    text:   'oklch(72% 0.030 80)',
    dot:    'oklch(62% 0.04 80)',
    rail:   'oklch(62% 0.04 80)',
  },
};

// ── Helpers ─────────────────────────────────────────────────────────────────
const PM = {
  // YYYY-MM-DD for a Date in local TZ
  iso: (d) => {
    const y = d.getFullYear();
    const m = String(d.getMonth()+1).padStart(2,'0');
    const day = String(d.getDate()).padStart(2,'0');
    return `${y}-${m}-${day}`;
  },
  fromISO: (s) => new Date(s + 'T12:00:00'),
  // Mon-anchored DOW: 0=Mon, 6=Sun
  monDow: (d) => (d.getDay() + 6) % 7,
  // Money formatting matching the rest of the dashboard
  fmtSign: (v) => {
    const a = Math.abs(v);
    const s = a >= 1000 ? '$' + (a/1000).toFixed(1)+'k' : '$'+Math.round(a);
    return v >= 0 ? '+'+s : '-'+s;
  },
  // First/last day, weekend-skipping cells
  monthCells: (year, month) => {
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const firstDow = (new Date(year, month, 1).getDay() + 6) % 7; // Mon=0
    const padCount = firstDow < 5 ? firstDow : 0;
    const cells = [];
    for (let i=0; i<padCount; i++) cells.push(null);
    for (let d=1; d<=daysInMonth; d++) {
      const dt = new Date(year, month, d);
      const dow = (dt.getDay() + 6) % 7;
      if (dow < 5) cells.push(PM.iso(dt));
    }
    return cells;
  },
  // Week cells — always 5 weekdays (Mon–Fri) for the week containing date.
  // Weekends snap back to the Monday of the preceding work-week.
  weekCells: (date) => {
    const d = new Date(date);
    const dow = (d.getDay() + 6) % 7; // Mon=0 … Fri=4, Sat=5, Sun=6
    const monday = new Date(d);
    // Sat → back 5, Sun → back 6, weekdays → back their own dow value
    monday.setDate(d.getDate() - dow);
    const out = [];
    for (let i=0; i<5; i++) {
      const dt = new Date(monday);
      dt.setDate(monday.getDate() + i);
      out.push(PM.iso(dt));
    }
    return out;
  },
};

// ── Notion CSV parser (handles multi-line quoted cells) ───────────────────
function parseNotionCSV(text) {
  text = text.replace(/\r\n/g,'\n').replace(/\r/g,'\n');
  // Tokenize the entire text into rows of fields, respecting quoted cells
  // that may span multiple lines.
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (q && text[i+1] === '"') { cell += '"'; i++; }
      else q = !q;
    } else if (ch === ',' && !q) {
      row.push(cell); cell = '';
    } else if (ch === '\n' && !q) {
      row.push(cell); cell = '';
      if (row.length > 1 || row[0]) rows.push(row);
      row = [];
    } else {
      cell += ch;
    }
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  if (rows.length < 2) return [];

  const headers = rows[0].map(h => h.trim());
  const SKIP = /review|analysis|monthly|weekly|pre-market|post-market|gameplan/i;
  const extractTicker = (name) => {
    const raw = name.split('|')[0].trim();
    return raw.split(/\s+/)[0].toUpperCase();
  };
  const isTicker = (s) => /^[A-Z]{1,6}$/.test(s);
  const out = [];
  for (let i = 1; i < rows.length; i++) {
    if (!rows[i].length) continue;
    const obj = {};
    headers.forEach((h, idx) => { obj[h] = (rows[i][idx] || '').trim(); });
    const rawName = obj['Name'] || obj['name'] || '';
    if (!rawName || SKIP.test(rawName)) continue;
    const symbol = extractTicker(rawName);
    if (!isTicker(symbol)) continue;
    let date = '';
    const raw = obj['Date'] || obj['date'] || '';
    if (/^\d{4}-\d{2}-\d{2}T/.test(raw)) {
      // Datetime with time component (e.g. Notion exports "2026-05-02T00:00:00.000+08:00")
      // Must parse and use local-timezone date components to avoid UTC day shift
      const d = new Date(raw);
      if (!isNaN(d)) date = PM.iso(d);
    } else if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
      // Plain date string "YYYY-MM-DD" — safe to slice directly
      date = raw.slice(0, 10);
    } else if (raw) {
      const d = new Date(raw);
      if (!isNaN(d)) date = PM.iso(d);
    }
    if (!date) continue;
    out.push({
      date, symbol,
      structure1D:  obj['1D Structure']  || '',
      structure1H:  obj['1H Structure']  || '',
      structure15m: obj['15m Structure'] || '',
      sentiment:    obj['Sentiment']     || '',
      gameplan:     obj['Gameplan']      || '',
      keyLevels:    obj['Key Levels']    || obj['Levels'] || '',
    });
  }
  return out;
}

// ── Storage adapter ────────────────────────────────────────────────────────
const PM_STORE = {
  load: () => {
    try { return JSON.parse(localStorage.getItem('premarket_preps') || '{}'); }
    catch { return {}; }
  },
  save: (next) => localStorage.setItem('premarket_preps', JSON.stringify(next)),
  key:  (date, sym) => `${date}|${sym}`,
};

Object.assign(window, {
  PM_SENTIMENTS, PM_STRUCTURES, PM_SENT_STYLE, PM_STRUCT_STYLE,
  PM, parseNotionCSV, PM_STORE,
});
