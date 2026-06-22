// ─── Server Storage Shim ──────────────────────────────────────────────────
// Intercepts localStorage reads/writes and syncs them to the server's /data
// endpoint. Locally this is the Python server; in production it's the
// Cloudflare Worker API. Falls back silently to localStorage-only if
// the server is unreachable.

// On localhost use the relative Python server; everywhere else use the
// deployed Worker. Update this URL after running: wrangler deploy
// Always use the cloud Worker as the single source of truth — this keeps
// localhost:8080 and the Cloudflare URL in sync with each other.
const API_BASE = 'https://trading-dashboard-api.kenivljh.workers.dev';

const SYNC_KEYS = new Set([
  'ibkr_trades', 'trade_journals', 'custom_setups',
  'trade_plan_log', 'session_logs', 'start_bal',
  'trading_rules_shown', 'trading_review_shown', 'cash_flows',
  'home_grid_layout', 'stats_layout', 'custom_mindset',
  'premarket_preps', '_lastModified',
]);

// Keep originals before we override
const _lsSet    = localStorage.setItem.bind(localStorage);
const _lsRemove = localStorage.removeItem.bind(localStorage);
let   _syncTimer = null;
let   _dirty     = false;   // true whenever a SYNC_KEY changed but push hasn't confirmed yet

localStorage.setItem = function(key, value) {
  _lsSet(key, value);
  if (SYNC_KEYS.has(key)) { _dirty = true; _scheduleSync(); }
};
localStorage.removeItem = function(key) {
  _lsRemove(key);
  if (SYNC_KEYS.has(key)) { _dirty = true; _scheduleSync(); }
};

function _scheduleSync() {
  clearTimeout(_syncTimer);
  _syncTimer = setTimeout(_pushToServer, 200); // debounce: 200ms — fast enough to beat a refresh
}

function _buildPayload() {
  const payload = {};
  SYNC_KEYS.forEach(k => {
    const v = localStorage.getItem(k);
    if (v !== null) payload[k] = v;
  });
  return payload;
}

function _setSyncBadge(state) {
  // state: 'saving' | 'saved' | 'error'
  let badge = document.getElementById('_syncBadge');
  if (!badge) {
    badge = document.createElement('div');
    badge.id = '_syncBadge';
    Object.assign(badge.style, {
      position:'fixed', bottom:'12px', right:'12px', zIndex:99999,
      padding:'4px 10px', borderRadius:'6px', fontSize:'11px',
      fontFamily:'monospace', pointerEvents:'none', transition:'opacity 0.4s',
    });
    document.body.appendChild(badge);
  }
  const cfg = {
    saving: { text:'⏳ saving…', bg:'#444', color:'#fff' },
    saved:  { text:'✓ saved',   bg:'#2a6', color:'#fff' },
    error:  { text:'✗ sync failed', bg:'#c44', color:'#fff' },
  }[state];
  badge.textContent = cfg.text;
  badge.style.background = cfg.bg;
  badge.style.color = cfg.color;
  badge.style.opacity = '1';
  if (state !== 'saving') setTimeout(() => { badge.style.opacity = '0'; }, 3000);
}

async function _pushToServer() {
  clearTimeout(_syncTimer);
  _syncTimer = null;
  // Stamp localStorage with current time BEFORE building the payload so the
  // timestamp is included in the push and survives into KV.
  _lsSet('_lastModified', Date.now().toString());
  _setSyncBadge('saving');
  try {
    const res = await fetch(`${API_BASE}/data`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(_buildPayload()),
    });
    if (res.ok) { _dirty = false; _setSyncBadge('saved'); }
    else _setSyncBadge('error');
  } catch(e) {
    _setSyncBadge('error');
  }
}

// Flush any pending sync before the page unloads (refresh, close, navigate).
// sendBeacon is limited to 64KB; our payload is ~500KB so we use a synchronous
// XHR instead — deprecated but still supported in all browsers for beforeunload.
window.addEventListener('beforeunload', () => {
  // Send if there's a pending debounce timer OR if a push started but the
  // async fetch may have been aborted (_dirty is still true after _pushToServer
  // set _syncTimer=null but before it got its response).
  if (!_dirty && _syncTimer === null) return;
  clearTimeout(_syncTimer);
  _syncTimer = null;
  try {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE}/data`, false); // false = synchronous
    // text/plain is a CORS-safelisted type — no preflight needed, works during teardown
    xhr.setRequestHeader('Content-Type', 'text/plain');
    xhr.send(JSON.stringify(_buildPayload()));
  } catch(e) {}
});

async function _pullFromServer() {
  try {
    const res = await fetch(`${API_BASE}/data`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return;
    const data = await res.json();
    if (Object.keys(data).length === 0) {
      // KV is empty — seed it from localStorage (first run or server wipe).
      _pushToServer();
      return;
    }
    const localTs = parseInt(localStorage.getItem('_lastModified') || '0');
    const kvTs    = parseInt(data['_lastModified']                  || '0');

    if (kvTs > localTs && localTs > 0) {
      // KV is definitively newer AND local has a known timestamp
      // (i.e. this browser has synced before). Safe to pull.
      SYNC_KEYS.forEach(k => {
        if (data[k] !== undefined) _lsSet(k, data[k]);
      });
      // Notify components so they re-read from localStorage.
      // Without this, React state is stale — edits spread from old state
      // and silently overwrite the data we just pulled.
      window.dispatchEvent(new CustomEvent('dashboard:synced'));
    } else {
      // Either:
      //   a) localTs = 0  → this browser has never synced, so we don't know
      //      how old local data is. Push it rather than blindly overwriting it.
      //   b) localTs >= kvTs → local is newer or equal — trust local.
      // Either way, push local to KV so they stay in sync.
      _pushToServer();
    }
  } catch(e) { /* server unreachable — use whatever is in localStorage */ }
}

// ─── Config ────────────────────────────────────────────────────────────────
const SHEET_ID      = '1aRM17KjGkjGTIczNpbbs1Obptk-Ed0Nu7SPN-g9Khi8';
const BE_THRESHOLD  = 50;   // trades within ±$50 counted as break-even
const TICKERS       = ['TSLA','NVDA','AMD','PLTR','GOOG','META','SPY','QQQ','AAPL','MSFT'];

const DEFAULT_SETUPS = [
  'Pop and Fade',
  'Dip and Rip',
  'Gap and Go',
  'HTF Range Breakout',
  'HTF Support/Resistance Reclaim',
  'Trend Continuation',
  'Intraday Scalp',
];

// ─── State ─────────────────────────────────────────────────────────────────
let tradeStore  = null;   // [{date,symbol,desc,pnl,side}]
let sheetCache  = {};
let pnlChart    = null;
let calTooltip  = null;

// ─── Persistence ───────────────────────────────────────────────────────────
function loadStoredTrades() {
  try {
    const s = localStorage.getItem('ibkr_trades');
    if (!s) return;
    const data = JSON.parse(s);
    // Validate new format — must have id, qty, entryPrice
    if (Array.isArray(data) && data.length && data[0].id && data[0].qty !== undefined && data[0].entryPrice !== undefined) {
      tradeStore = data;
    } else {
      localStorage.removeItem('ibkr_trades'); // wipe old format
      tradeStore = null;
    }
  } catch(e) { tradeStore = null; }
}
function saveTradeStore(trades) {
  tradeStore = trades;
  try { localStorage.setItem('ibkr_trades', JSON.stringify(trades)); } catch(e) {}
}

// Module-level so both modal and save button can call it
function closeUploadModal() {
  document.getElementById('uploadModal')?.classList.add('hidden');
  document.getElementById('uploadPreview')?.classList.add('hidden');
  document.getElementById('uploadArea')?.classList.remove('hidden');
  const fi = document.getElementById('fileInput');
  if (fi) fi.value = ''; // reset so same file can be re-selected
}
function getStartBal()      { return parseFloat(localStorage.getItem('start_bal')) || null; }
function setStartBal(v)     { localStorage.setItem('start_bal', v); }

// ─── Cash Flow helpers ─────────────────────────────────────────────────────
function getCashFlows() {
  try { return JSON.parse(localStorage.getItem('cash_flows') || '[]'); }
  catch { return []; }
}
function saveCashFlows(flows) {
  localStorage.setItem('cash_flows', JSON.stringify(flows));
}
function addCashFlow(type, amount, date, note) {
  const flows = getCashFlows();
  flows.unshift({ id: Date.now().toString(), date, type, amount: parseFloat(amount), note: note || '' });
  saveCashFlows(flows);
}
function removeCashFlow(id) {
  saveCashFlows(getCashFlows().filter(f => f.id !== id));
}

// ─── Sheet fetching ────────────────────────────────────────────────────────
async function fetchSheetData(sheetName) {
  if (sheetCache[sheetName]) return sheetCache[sheetName];
  const url = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:json&sheet=${encodeURIComponent(sheetName)}`;
  try {
    const res  = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    const m    = text.match(/google\.visualization\.Query\.setResponse\(([\s\S]*)\);?\s*$/);
    if (!m) throw new Error('Invalid gviz response');
    const json = JSON.parse(m[1]);
    if (json.status !== 'ok') throw new Error(json.errors?.[0]?.message || 'Sheet error');
    const data = parseGvizTable(json.table);
    sheetCache[sheetName] = data;
    return data;
  } catch(err) { return { error: err.message, headers: [], rows: [] }; }
}

function parseGvizValue(cell, type) {
  if (!cell || cell.v === null || cell.v === undefined) return null;
  if (type === 'date') {
    const m = String(cell.v).match(/Date\((\d+),(\d+),(\d+)\)/);
    if (m) return new Date(+m[1], +m[2], +m[3]);
  }
  return cell.f !== undefined && cell.f !== null ? cell.f : cell.v;
}

function parseGvizTable(table) {
  if (!table?.cols) return { headers: [], rows: [] };
  const headers = table.cols.map(c => (c.label || c.id || '').trim());
  const types   = table.cols.map(c => c.type);
  const rows = (table.rows || [])
    .map(row => {
      const obj = {};
      (row.c || []).forEach((cell, i) => { if (headers[i]) obj[headers[i]] = parseGvizValue(cell, types[i]); });
      return obj;
    })
    .filter(r => Object.values(r).some(v => v !== null && v !== ''));
  return { headers: headers.filter(Boolean), rows };
}

// ─── Helpers ───────────────────────────────────────────────────────────────
function fmtCurrency(n, parens = false) {
  if (n === null || n === undefined) return '—';
  const abs = Math.abs(n).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
  if (parens && n < 0) return `(${abs})`;
  return (n >= 0 ? '' : '-') + abs;
}
function fmtPct(n)     { return n === null ? '—' : n.toFixed(1) + '%'; }
function fmtNum(n)     { return n === null ? '—' : n.toLocaleString(); }
function pnlCls(n)     { return n > 0 ? 'pos' : n < 0 ? 'neg' : ''; }

const TV_SLUGS = {
  'QQQ':  'invesco-qqq-trust',
  'NVDA': 'nvidia',
  'AMD':  'advanced-micro-devices',
  'TSLA': 'tesla',
  'PLTR': 'palantir',
  'GOOG': 'alphabet',
  'GOOGL':'alphabet',
  'META': 'meta-platforms',
  'HOOD': 'robinhood',
  'MU':   'micron-technology',
  'AAPL': 'apple',
  'MSFT': 'microsoft',
  'AMZN': 'amazon-com',
  'NFLX': 'netflix',
  'COIN': 'coinbase-global',
  'MSTR': 'microstrategy',
};

function tickerLogo(sym, size = 22) {
  // SPY: inline SVG matching TradingView's dark-circle "S" style
  if (sym === 'SPY') {
    return `<span class="ticker-logo-wrap" style="width:${size}px;height:${size}px;border-radius:50%;overflow:hidden">
      <svg width="${size}" height="${size}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
        <circle cx="50" cy="50" r="50" fill="#1a1a1a"/>
        <text x="50" y="68" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="60" fill="white" text-anchor="middle">S</text>
      </svg>
    </span>`;
  }
  const slug = TV_SLUGS[sym];
  const src  = slug
    ? `https://s3-symbol-logo.tradingview.com/${slug}--big.svg`
    : `https://financialmodelingprep.com/image-stock/${sym}.png`;
  return `<span class="ticker-logo-wrap" style="width:${size}px;height:${size}px">
    <img class="ticker-logo-img" src="${src}" alt="${sym}"
      onerror="this.style.display='none';this.nextElementSibling.style.display='flex'">
    <span class="ticker-logo-fb">${sym.slice(0,2)}</span>
  </span>`;
}
function parsePnL(v)   {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return v;
  const s = String(v).replace(/[$,\s]/g, '').replace(/\((.+)\)/, '-$1');
  const n = parseFloat(s); return isNaN(n) ? null : n;
}
function isoDate(d)    {
  if (!d) return '';
  if (d instanceof Date) return d.toISOString().slice(0,10);
  const s = String(d).replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3');
  return s.length >= 10 ? s.slice(0,10) : s;
}

// Win-rate colour: green ≥40%, orange 33–39%, red <33%
function wrCls(r) { return r >= 40 ? 'pos' : r >= 33 ? 'orange' : 'neg'; }

// ─── Stats ─────────────────────────────────────────────────────────────────
function computeStats(trades) {
  if (!trades?.length) return null;
  const wins   = trades.filter(t => t.pnl > BE_THRESHOLD);
  const losses = trades.filter(t => t.pnl < -BE_THRESHOLD);
  const be     = trades.filter(t => Math.abs(t.pnl) <= BE_THRESHOLD);
  const totalPnL     = trades.reduce((s,t) => s + t.pnl, 0);
  const winPnL       = wins.reduce((s,t) => s + t.pnl, 0);
  const lossPnL      = losses.reduce((s,t) => s + t.pnl, 0);
  const avgWin       = wins.length   ? winPnL / wins.length   : 0;
  const avgLoss      = losses.length ? lossPnL / losses.length : 0;
  const profitFactor = lossPnL ? +(Math.abs(winPnL / lossPnL)).toFixed(2) : null;
  const largestWin   = wins.length   ? Math.max(...wins.map(t=>t.pnl))   : 0;
  const largestLoss  = losses.length ? Math.min(...losses.map(t=>t.pnl)) : 0;
  const avgPnL       = totalPnL / trades.length;
  const decisive     = wins.length + losses.length; // exclude BE from rate calcs
  const winRate      = decisive ? wins.length / decisive : 0;
  const lossRate     = decisive ? losses.length / decisive : 0;
  const expectancy   = avgWin * winRate + avgLoss * lossRate;
  const longs        = trades.filter(t => t.side === 'long').length;
  const shorts       = trades.filter(t => t.side === 'short').length;
  // max drawdown
  const sorted = [...trades].sort((a,b) => a.date.localeCompare(b.date));
  let cum = 0, peak = 0, maxDD = 0;
  for (const t of sorted) { cum += t.pnl; if (cum>peak) peak=cum; maxDD = Math.max(maxDD, peak-cum); }
  const winLossRatio = losses.length ? +(Math.abs(avgWin / avgLoss)).toFixed(2) : null;
  return {
    totalPnL, wins: wins.length, losses: losses.length, be: be.length, total: trades.length,
    winRate: winRate * 100, avgWin, avgLoss, profitFactor, largestWin, largestLoss,
    avgPnL, expectancy, maxDD: -maxDD, winLossRatio,
    longPct: trades.length ? longs/trades.length*100 : 0,
    shortPct: trades.length ? shorts/trades.length*100 : 0,
  };
}

function computeBySetup(trades, journals) {
  const map = {};
  for (const t of trades) {
    const setup = journals[t.id]?.setup;
    if (!setup) continue;
    (map[setup] = map[setup] || []).push(t);
  }
  return Object.entries(map).map(([setup, ts]) => {
    const wins = ts.filter(t => t.pnl > BE_THRESHOLD).length;
    const net  = ts.reduce((s,t) => s + t.pnl, 0);
    return { setup, trades: ts.length, winRate: ts.length ? wins/ts.length*100 : 0, netPnL: net };
  }).sort((a,b) => b.trades - a.trades);
}

function computeBySymbol(trades) {
  const map = {};
  for (const t of trades) {
    (map[t.symbol] = map[t.symbol] || []).push(t);
  }
  return Object.entries(map).map(([sym, ts]) => {
    const wins  = ts.filter(t => t.pnl > BE_THRESHOLD).length;
    const net   = ts.reduce((s,t) => s+t.pnl, 0);
    return { symbol: sym, trades: ts.length, winRate: ts.length ? wins/ts.length*100 : 0, netPnL: net };
  }).sort((a,b) => a.symbol.localeCompare(b.symbol));
}

// ─── Generic table ─────────────────────────────────────────────────────────
function buildTable(data) {
  if (data.error) return `<div class="error-state"><p>${data.error}</p><p class="hint">Share your Google Sheet as "Anyone with the link can view" and refresh.</p></div>`;
  if (!data.rows.length) return `<div class="empty-state">No data in this sheet.</div>`;
  const h = data.headers;
  const cellCls = v => { const n = parsePnL(v); return n>0?'pos':n<0?'neg':''; };
  const disp = v => v instanceof Date ? v.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}) : v===null||v===undefined?'':String(v);
  return `<div class="table-scroll"><table class="data-table">
    <thead><tr>${h.map((hh,i)=>`<th class="sortable" data-col="${i}">${hh}<span class="sort-icon"> ↕</span></th>`).join('')}</tr></thead>
    <tbody>${data.rows.map(row=>`<tr>${h.map(hh=>`<td class="${cellCls(row[hh])}">${disp(row[hh])}</td>`).join('')}</tr>`).join('')}</tbody>
  </table></div>`;
}

function attachSort(container) {
  container.querySelectorAll('th.sortable').forEach(th => {
    th.addEventListener('click', () => {
      const table = th.closest('table'), col = +th.dataset.col;
      const asc = !th.classList.contains('sort-asc');
      table.querySelectorAll('th').forEach(t=>t.classList.remove('sort-asc','sort-desc'));
      th.classList.add(asc?'sort-asc':'sort-desc');
      const tbody = table.querySelector('tbody');
      [...tbody.querySelectorAll('tr')]
        .sort((a,b) => {
          const av = a.cells[col]?.textContent.trim() || '';
          const bv = b.cells[col]?.textContent.trim() || '';
          // Dates (YYYY-MM-DD) and times (HH:MM) sort correctly as strings
          if (/^\d{4}-\d{2}-\d{2}/.test(av) || /^\d{2}:\d{2}$/.test(av)) {
            return av.localeCompare(bv) * (asc ? 1 : -1);
          }
          const an = parsePnL(av), bn = parsePnL(bv);
          return an !== null && bn !== null
            ? (an - bn) * (asc ? 1 : -1)
            : av.localeCompare(bv) * (asc ? 1 : -1);
        })
        .forEach(r => tbody.appendChild(r));
    });
  });
}

// ─── Home ──────────────────────────────────────────────────────────────────
const MINDSET_DEFAULTS = [
  '🔵 I objectively identify my edges.',
  '⚠️ I completely accept the risk (or I\'m willing to let go of the trade).',
  '📋 I act on my edges without reservation or hesitation.',
  '💰 I pay myself as the market makes money available.',
  '📝 I continually monitor my susceptibility to making errors.',
  '✅ I understand the absolute necessity of these principles and never violate them.',
];

async function renderHome() {
  const main = document.getElementById('main-content');
  main.innerHTML = loadingHTML();
  if (!tradeStore) { main.innerHTML = renderUploadPrompt(); return; }

  const stats    = computeStats(tradeStore);
  const journals = loadJournals();
  const bySymbol = computeBySymbol(tradeStore);
  const bySetup  = computeBySetup(tradeStore, journals);
  const startBal = getStartBal();
  const sorted   = [...tradeStore].sort((a,b)=>a.date.localeCompare(b.date));
  let cum = startBal || 0;
  const equity   = sorted.map(t => { cum+=t.pnl; return { date:t.date, val:+cum.toFixed(2) }; });
  const homeData    = await fetchSheetData('Home');
  const customMind  = getCustomMindset();
  const mindsetItems = customMind ? customMind.items : extractMindset(homeData);
  const mindsetTitle = customMind ? customMind.title : "🏆 WINNER'S MINDSET";

  // ── Stats layout preset ──────────────────────────────────────────────────
  const statsLayout  = localStorage.getItem('stats_layout') || '2x8';
  const statsHeights = { '2x8': 3, '4x4': 4, '8x2': 7 };
  const statsLabels  = { '2x8': '2×8', '4x4': '4×4', '8x2': '8×2' };
  const statsH       = statsHeights[statsLayout] || 3;

  // ── Widget HTML helper ───────────────────────────────────────────────────
  function widget(id, title, bodyHtml, opts = {}) {
    const { x=0, w=12, h=4, noResize=false, extraHdr='', bodyCls='' } = opts;
    return `
    <div class="grid-stack-item" gs-id="${id}" gs-x="${x}" gs-w="${w}" gs-h="${h}"
      ${noResize ? 'gs-no-resize="true"' : ''}>
      <div class="grid-stack-item-content">
        <div class="widget">
          <div class="widget-hdr">
            <span class="wh-drag" title="Drag to move">⠿⠿</span>
            <span class="wh-title">${title}</span>
            ${extraHdr ? `<div class="wh-actions">${extraHdr}</div>` : ''}
          </div>
          <div class="widget-body${bodyCls ? ' '+bodyCls : ''}">${bodyHtml}</div>
        </div>
      </div>
    </div>`;
  }

  // ── Widget content builders ──────────────────────────────────────────────
  const statsBody = `
    <div class="stats-grid stats-layout-${statsLayout}" id="statsGrid">
      ${sc('TOTAL NET P&L',        fmtCurrency(stats.totalPnL),              pnlCls(stats.totalPnL))}
      ${sc('WIN RATE (EXCL. BE)',   fmtPct(stats.winRate),                    wrCls(stats.winRate))}
      ${sc('TOTAL TRADES',         fmtNum(stats.total),                       '')}
      ${sc('PROFIT FACTOR',        stats.profitFactor ?? '—',                 stats.profitFactor>=1?'pos':'neg')}
      ${sc('AVG WIN ($)',           fmtCurrency(stats.avgWin),                 'pos')}
      ${sc('AVG LOSS ($)',          fmtCurrency(stats.avgLoss,true),           'neg')}
      ${sc('LARGEST WIN',          fmtCurrency(stats.largestWin),             'pos')}
      ${sc('LARGEST LOSS',         fmtCurrency(stats.largestLoss,true),       'neg')}
      ${sc('WINS',                 stats.wins,                                'pos')}
      ${sc('LOSSES',               stats.losses,                              'neg')}
      ${sc('AVG P&L',              fmtCurrency(stats.avgPnL),                 pnlCls(stats.avgPnL))}
      ${sc('EXPECTANCY',           fmtCurrency(stats.expectancy),             pnlCls(stats.expectancy))}
      ${sc('MAX DD',               fmtCurrency(stats.maxDD,true),             'neg')}
      ${sc('WIN/LOSS RATIO',       stats.winLossRatio ?? '—',                 stats.winLossRatio >= 1 ? 'pos' : 'neg')}
      ${sc('LONG %',               fmtPct(stats.longPct),                     '')}
      ${sc('SHORT %',              fmtPct(stats.shortPct),                    '')}
    </div>`;

  const symbolBody = `
    <table class="sym-table sortable-table" id="symTable">
      <thead><tr>
        <th data-col="name">Symbol <span class="sort-arrow"></span></th>
        <th data-col="trades">Trades <span class="sort-arrow"></span></th>
        <th data-col="winrate">Win Rate <span class="sort-arrow"></span></th>
        <th data-col="pnl">Net P&amp;L <span class="sort-arrow"></span></th>
      </tr></thead>
      <tbody>
        ${bySymbol.map(r=>`<tr data-name="${r.symbol}" data-trades="${r.trades}" data-winrate="${r.winRate.toFixed(2)}" data-pnl="${r.netPnL.toFixed(2)}">
          <td class="sym-name">${tickerLogo(r.symbol)} ${r.symbol}</td>
          <td>${r.trades}</td>
          <td class="${wrCls(r.winRate)}">${fmtPct(r.winRate)}</td>
          <td class="${pnlCls(r.netPnL)}">${fmtCurrency(r.netPnL,true)}</td>
        </tr>`).join('')}
      </tbody>
    </table>`;

  const setupBody = `
    <table class="sym-table sortable-table" id="setupTable">
      <thead><tr>
        <th data-col="name">Setup <span class="sort-arrow"></span></th>
        <th data-col="trades">Trades <span class="sort-arrow"></span></th>
        <th data-col="winrate">Win Rate <span class="sort-arrow"></span></th>
        <th data-col="pnl">Net P&amp;L <span class="sort-arrow"></span></th>
      </tr></thead>
      <tbody>
        ${bySetup.map(r=>`<tr data-name="${r.setup}" data-trades="${r.trades}" data-winrate="${r.winRate.toFixed(2)}" data-pnl="${r.netPnL.toFixed(2)}">
          <td class="setup-name">${r.setup}</td>
          <td>${r.trades}</td>
          <td class="${wrCls(r.winRate)}">${fmtPct(r.winRate)}</td>
          <td class="${pnlCls(r.netPnL)}">${fmtCurrency(r.netPnL,true)}</td>
        </tr>`).join('')}
      </tbody>
    </table>`;

  // Mindset widget: auto-height snaps to fit all items
  // Row height = ~46px (15.5px font × 1.5 line-height + 22px vertical padding)
  // Overhead   = ~52px (widget header + list top/bottom padding)
  const mindsetH = Math.max(4, Math.ceil((mindsetItems.length * 46 + 52) / 70));

  const mindsetBody = `
    <div class="mindset-view-mode">
      <ul class="mindset-list">
        ${mindsetItems.map((m,i) => `<li data-idx="${i}">${m}</li>`).join('')}
      </ul>
    </div>
    <div class="mindset-edit-mode hidden">
      <div class="mindset-edit-title-row">
        <label class="mindset-edit-lbl">Widget Title</label>
        <input class="mindset-title-input jinput" type="text" value="${mindsetTitle.replace(/"/g,'&quot;')}" maxlength="80">
      </div>
      <div class="mindset-items-edit" id="mindsetItemsEdit">
        ${mindsetItems.map((m,i) => `
        <div class="mindset-item-row" data-idx="${i}">
          <span class="mindset-item-handle">⠿</span>
          <input class="jinput mindset-item-input" type="text" value="${m.replace(/"/g,'&quot;')}" maxlength="200">
          <button class="mindset-item-del" data-idx="${i}" title="Remove">✕</button>
        </div>`).join('')}
      </div>
      <button class="mindset-add-btn">＋ Add item</button>
      <div class="mindset-edit-footer">
        <button class="btn-secondary mindset-cancel-btn">Cancel</button>
        <button class="btn-primary mindset-save-btn">Save</button>
      </div>
    </div>`;

  const growthBody = startBal ? renderGrowthTable(startBal, stats.totalPnL) : renderStartBalInput();

  const equityHdr = `
    <button class="eq-mode eq-mode-active" data-mode="value">Value</button>
    <span class="eq-mode-sep">|</span>
    <button class="eq-mode" data-mode="performance">Performance</button>`;

  const equityBody = `
    <div class="eq-stat-row">
      <div class="eq-stat-value" id="eqStatValue"></div>
      <div class="eq-stat-label" id="eqStatLabel"></div>
    </div>
    <div class="eq-canvas-wrap"><canvas id="equityChart"></canvas></div>
    <div class="eq-filter-group">
      <button class="eq-filter" data-range="7D">1W</button>
      <button class="eq-filter" data-range="14D">2W</button>
      <div class="eq-month-wrap">
        <button class="eq-filter" data-range="MONTH" id="eqMonthBtn">MTD</button>
        <div class="eq-month-drop hidden" id="eqMonthDrop"></div>
      </div>
      <button class="eq-filter" data-range="YTD">YTD</button>
      <button class="eq-filter eq-active" data-range="MAX">All</button>
    </div>`;

  // ── Grid HTML ────────────────────────────────────────────────────────────
  main.innerHTML = `
<div class="overview-page">
  <div class="page-title">📊 TRADING DASHBOARD — PERFORMANCE OVERVIEW
    <button class="grid-reset-btn" id="gridResetBtn" title="Reset layout to default">↺ Reset Layout</button>
  </div>
  <div class="grid-stack" id="homeGrid">
    ${widget('w-stats',   '📊 STATISTICS',                statsBody,    { x:0, w:12, h:statsH, extraHdr:`
      <div class="stats-filter-group">
        <button class="stats-filter-btn active" data-filter="all">All</button>
        <button class="stats-filter-btn" data-filter="ytd">YTD</button>
        <button class="stats-filter-btn" data-filter="month">By Month</button>
        <select class="stats-month-sel hidden" id="statsMonthSel"></select>
      </div>
      <button class="stats-cycle-btn" data-layout="${statsLayout}" title="Cycle grid layout">${statsLabels[statsLayout]}</button>` })}
    ${widget('w-symbol',  '📈 PERFORMANCE BY SYMBOL',     symbolBody,   { x:0, w:5, h:7 })}
    ${widget('w-growth',  '📋 ACCOUNT GROWTH',            growthBody,   { x:5, w:7, h:5 })}
    ${widget('w-mindset', mindsetTitle,                    mindsetBody,  { x:5, w:7, h:mindsetH, extraHdr:'<button class="mindset-edit-btn" title="Edit mindset">✏️</button>' })}
    ${widget('w-equity',  '📉 EQUITY CHART',              equityBody,   { x:0, w:12, h:6, extraHdr: equityHdr, bodyCls:'widget-body-equity' })}
    ${bySetup.length ? widget('w-setup', '🎯 PERFORMANCE BY SETUP', setupBody, { x:0, w:12, h:5 }) : ''}
  </div>
</div>`;

  // ── Gridstack init ───────────────────────────────────────────────────────
  const DEFAULT_LAYOUT = [
    { id:'w-stats',   x:0, w:12, h:statsH  },
    { id:'w-symbol',  x:0, w:5,  h:7  },
    { id:'w-growth',  x:5, w:7,  h:5  },
    { id:'w-mindset', x:5, w:7,  h:mindsetH },
    { id:'w-equity',  x:0, w:12, h:6  },
    { id:'w-setup',   x:0, w:12, h:5  },
  ];

  // Apply saved positions to gs-* attrs BEFORE init (no flicker)
  const savedLayout = JSON.parse(localStorage.getItem('home_grid_layout') || 'null');
  if (savedLayout) {
    savedLayout.forEach(item => {
      const el = main.querySelector(`.grid-stack-item[gs-id="${item.id}"]`);
      if (!el) return;
      if (item.x !== undefined) el.setAttribute('gs-x', item.x);
      if (item.y !== undefined) el.setAttribute('gs-y', item.y);
      if (item.w !== undefined) el.setAttribute('gs-w', item.w);
      // skip h for w-stats (controlled by layout preset) and w-mindset (auto-sized by item count)
      if (item.h !== undefined && item.id !== 'w-stats' && item.id !== 'w-mindset') el.setAttribute('gs-h', item.h);
    });
  }

  const grid = GridStack.init({
    cellHeight: 70,
    margin: 10,
    float: false,
    handle: '.widget-hdr',
    column: 12,
    animate: true,
    resizable: { handles: 'se,s,e' },
  }, '#homeGrid');

  // Save layout on any move/resize
  grid.on('change', () => {
    localStorage.setItem('home_grid_layout', JSON.stringify(grid.save(false)));
  });

  // Resize handlers
  grid.on('resizestop', (_, el) => {
    const id = el.getAttribute('gs-id');

    // Equity chart — tell Chart.js to redraw at new size
    if (id === 'w-equity' && pnlChart) pnlChart.resize();

    // Stats widget — auto-snap to best preset based on new column width
    if (id === 'w-stats') {
      const colW   = parseInt(el.getAttribute('gs-w') || '12', 10);
      const snap   = colW >= 10 ? '2x8' : colW >= 6 ? '4x4' : '8x2';
      const heights = { '2x8': 3, '4x4': 4, '8x2': 7 };
      const labels  = { '2x8': '2×8', '4x4': '4×4', '8x2': '8×2' };
      const sg  = document.getElementById('statsGrid');
      const btn = main.querySelector('.stats-cycle-btn');
      const curr = btn?.dataset.layout || '2x8';
      if (snap !== curr) {
        sg?.classList.replace(`stats-layout-${curr}`, `stats-layout-${snap}`);
        if (btn) { btn.textContent = labels[snap]; btn.dataset.layout = snap; }
        grid.update(el, { h: heights[snap] });
        localStorage.setItem('stats_layout', snap);
      }
    }
  });

  // ── Reset layout button ──────────────────────────────────────────────────
  document.getElementById('gridResetBtn')?.addEventListener('click', () => {
    localStorage.removeItem('home_grid_layout');
    renderHome();
  });

  // ── Stats layout cycle ───────────────────────────────────────────────────
  main.querySelector('.stats-cycle-btn')?.addEventListener('click', function() {
    const order   = ['2x8', '4x4', '8x2'];
    const heights = { '2x8': 3, '4x4': 4, '8x2': 7 };
    const labels  = { '2x8': '2×8', '4x4': '4×4', '8x2': '8×2' };
    const curr    = this.dataset.layout || '2x8';
    const next    = order[(order.indexOf(curr) + 1) % 3];
    const sg      = document.getElementById('statsGrid');
    if (sg) { sg.classList.remove(`stats-layout-${curr}`); sg.classList.add(`stats-layout-${next}`); }
    this.textContent  = labels[next];
    this.dataset.layout = next;
    const statsEl = main.querySelector('.grid-stack-item[gs-id="w-stats"]');
    if (statsEl) grid.update(statsEl, { h: heights[next] });
    localStorage.setItem('stats_layout', next);
  });

  // ── Stats filter (All / YTD / By Month) ─────────────────────────────────
  (function initStatsFilter() {
    // Populate month dropdown from trade dates
    const monthSel = document.getElementById('statsMonthSel');
    if (monthSel && tradeStore?.length) {
      const months = [...new Set(tradeStore.map(t => t.date.slice(0,7)))].sort().reverse();
      months.forEach(m => {
        const [y, mo] = m.split('-');
        const label   = `${MONTH_NAMES[+mo - 1]} ${y}`;
        monthSel.insertAdjacentHTML('beforeend', `<option value="${m}">${label}</option>`);
      });
    }

    function getFilteredTrades(filter, monthVal) {
      if (!tradeStore) return [];
      if (filter === 'ytd') {
        const yr = new Date().getFullYear() + '';
        return tradeStore.filter(t => t.date.startsWith(yr));
      }
      if (filter === 'month' && monthVal) {
        return tradeStore.filter(t => t.date.startsWith(monthVal));
      }
      return tradeStore; // 'all'
    }

    function rebuildStatsGrid(filter, monthVal) {
      const filtered = getFilteredTrades(filter, monthVal);
      const s  = filtered.length ? computeStats(filtered) : null;
      const sg = document.getElementById('statsGrid');
      if (!sg || !s) return;
      sg.innerHTML = [
        sc('TOTAL NET P&L',       fmtCurrency(s.totalPnL),              pnlCls(s.totalPnL)),
        sc('WIN RATE (EXCL. BE)', fmtPct(s.winRate),                    wrCls(s.winRate)),
        sc('TOTAL TRADES',        fmtNum(s.total),                      ''),
        sc('PROFIT FACTOR',       s.profitFactor ?? '—',                s.profitFactor >= 1 ? 'pos' : 'neg'),
        sc('AVG WIN ($)',          fmtCurrency(s.avgWin),                'pos'),
        sc('AVG LOSS ($)',         fmtCurrency(s.avgLoss, true),         'neg'),
        sc('LARGEST WIN',         fmtCurrency(s.largestWin),            'pos'),
        sc('LARGEST LOSS',        fmtCurrency(s.largestLoss, true),     'neg'),
        sc('WINS',                s.wins,                               'pos'),
        sc('LOSSES',              s.losses,                             'neg'),
        sc('AVG P&L',             fmtCurrency(s.avgPnL),                pnlCls(s.avgPnL)),
        sc('EXPECTANCY',          fmtCurrency(s.expectancy),            pnlCls(s.expectancy)),
        sc('MAX DD',              fmtCurrency(s.maxDD, true),           'neg'),
        sc('WIN/LOSS RATIO',      s.winLossRatio ?? '—',                s.winLossRatio >= 1 ? 'pos' : 'neg'),
        sc('LONG %',              fmtPct(s.longPct),                    ''),
        sc('SHORT %',             fmtPct(s.shortPct),                   ''),
      ].join('');
    }

    let currentFilter = 'all';

    main.querySelectorAll('.stats-filter-btn').forEach(btn => {
      btn.addEventListener('click', function() {
        main.querySelectorAll('.stats-filter-btn').forEach(b => b.classList.remove('active'));
        this.classList.add('active');
        currentFilter = this.dataset.filter;
        const monthSel = document.getElementById('statsMonthSel');
        if (currentFilter === 'month') {
          monthSel?.classList.remove('hidden');
        } else {
          monthSel?.classList.add('hidden');
        }
        rebuildStatsGrid(currentFilter, monthSel?.value);
      });
    });

    document.getElementById('statsMonthSel')?.addEventListener('change', function() {
      rebuildStatsGrid(currentFilter, this.value);
    });
  })();

  function filterEquity(range) {
    if (!equity.length) return equity;
    // YYYY-MM month filter
    if (/^\d{4}-\d{2}$/.test(range)) {
      const filtered = equity.filter(e => e.date.startsWith(range));
      return filtered.length ? filtered : equity;
    }
    const today = new Date();
    const cutoff = new Date();
    if      (range === '7D')  { cutoff.setDate(today.getDate() - 7); }
    else if (range === '14D') { cutoff.setDate(today.getDate() - 14); }
    else if (range === 'YTD') { cutoff.setMonth(0); cutoff.setDate(1); }
    else return equity; // MAX
    const cutStr = cutoff.toISOString().slice(0,10);
    const filtered = equity.filter(e => e.date >= cutStr);
    return filtered.length ? filtered : equity;
  }

  let eqMode = 'value';

  // Returns the equity balance just BEFORE the window starts — used as the
  // denominator for performance % so "YTD" means return since Jan 1, not since
  // the first trade of the year.
  function getPerformanceBase(range) {
    if (!equity.length) return startBal || 0;
    let cutStr;
    if (/^\d{4}-\d{2}$/.test(range)) {
      cutStr = range + '-01';
    } else if (range === '7D') {
      const c = new Date(); c.setDate(c.getDate() - 7);
      cutStr = c.toISOString().slice(0,10);
    } else if (range === '14D') {
      const c = new Date(); c.setDate(c.getDate() - 14);
      cutStr = c.toISOString().slice(0,10);
    } else if (range === 'YTD') {
      cutStr = new Date().getFullYear() + '-01-01';
    } else {
      // MAX — use startBal as origin
      return startBal || equity[0]?.val || 0;
    }
    // Last equity point strictly before the window
    const before = equity.filter(e => e.date < cutStr);
    if (before.length) return before[before.length - 1].val;
    return startBal || equity[0]?.val || 0;
  }

  function drawEquityChart(range) {
    if (pnlChart) { pnlChart.destroy(); pnlChart = null; }
    const ctx = document.getElementById('equityChart');
    if (!ctx || !equity.length) return;
    const data  = filterEquity(range);
    const base  = getPerformanceBase(range);

    // Value mode: absolute balance. Performance mode: % from start of window
    const vals  = eqMode === 'performance'
      ? data.map(e => base ? +((e.val - base) / Math.abs(base) * 100).toFixed(2) : 0)
      : data.map(e => e.val);

    const last  = vals[vals.length - 1];
    const color = last >= (eqMode === 'performance' ? 0 : (startBal||0)) ? '#5db87a' : '#e06c75';

    // Update big stat display
    const statVal   = document.getElementById('eqStatValue');
    const statLabel = document.getElementById('eqStatLabel');
    if (statVal) {
      if (eqMode === 'performance') {
        const sign = last >= 0 ? '+' : '';
        statVal.textContent  = `${sign}${last.toFixed(2)}%`;
        statVal.style.color  = color;
        statLabel.textContent = range === 'MAX' ? 'Total return all time'
          : range === 'YTD' ? 'Total return this year'
          : range === '7D' ? 'Return over last 7 days'
          : range === '14D' ? 'Return over last 14 days'
          : `Return for ${document.getElementById('eqMonthBtn')?.textContent || 'selected month'}`;
      } else {
        statVal.textContent  = fmtCurrency(data[data.length-1]?.val ?? 0);
        statVal.style.color  = color;
        statLabel.textContent = 'Current balance';
      }
    }
    const isPerf = eqMode === 'performance';

    // Plugin: recomputes gradient fill each frame so the green/red split
    // always aligns exactly with y=0 regardless of zoom/range.
    const perfGradientPlugin = {
      id: 'perfGradient',
      beforeDraw(chart) {
        if (!isPerf) return;
        const { scales, chartArea, ctx: c } = chart;
        if (!scales?.y || !chartArea) return;
        const yZero = scales.y.getPixelForValue(0);
        const { top, bottom } = chartArea;
        const t = Math.max(0, Math.min(1, (yZero - top) / (bottom - top)));
        const grad = c.createLinearGradient(0, top, 0, bottom);
        if (t > 0)   { grad.addColorStop(0,              'rgba(93,184,122,0.13)');
                       grad.addColorStop(Math.max(0, t - 0.001), 'rgba(93,184,122,0.01)'); }
        if (t < 1)   { grad.addColorStop(Math.min(1, t + 0.001), 'rgba(224,108,117,0.01)');
                       grad.addColorStop(1,              'rgba(224,108,117,0.13)'); }
        chart.data.datasets[0].backgroundColor = grad;
      },
    };

    pnlChart = new Chart(ctx, {
      type: 'line',
      data: {
        labels: data.map(e=>e.date),
        datasets: [{
          data: vals,
          borderWidth: 2,
          pointRadius: 0,
          pointHoverRadius: 0,
          fill: true,
          tension: 0.3,
          // In performance mode: colour each segment individually by sign
          ...(isPerf ? {
            borderColor: color, // fallback; segment overrides per-point
            segment: {
              borderColor: ctx => ctx.p1.parsed.y < 0 ? '#e06c75' : '#5db87a',
            },
            backgroundColor: 'transparent', // plugin handles this
          } : {
            borderColor: color,
            backgroundColor: color === '#5db87a' ? 'rgba(93,184,122,0.08)' : 'rgba(224,108,117,0.08)',
          }),
        }],
      },
      plugins: isPerf ? [perfGradientPlugin] : [],
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { enabled: false } },
        scales: {
          x: { display: false },
          y: {
            grid: { color:'#303d54' },
            ticks: { color:'#9197ae', callback: v => isPerf ? (v >= 0 ? '+' : '') + v.toFixed(2) + '%' : fmtCurrency(v) },
            border: { display: false },
          },
        },
      },
    });

    // ── Custom HTML tooltip + crosshair overlay ──────────────────────────────
    const wrap = ctx.parentElement;
    wrap.style.position = 'relative';
    // remove old overlays if redrawing
    wrap.querySelectorAll('.eq-hair,.eq-tip').forEach(el=>el.remove());

    const hair = document.createElement('canvas');
    hair.className = 'eq-hair';
    hair.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none';
    wrap.appendChild(hair);

    const tip = document.createElement('div');
    tip.className = 'eq-tip';
    tip.style.cssText = `position:absolute;pointer-events:none;display:none;
      background:#1c2535;border:1px solid #3d4e68;border-radius:6px;
      padding:8px 14px;white-space:nowrap;z-index:10;`;
    wrap.appendChild(tip);

    ctx.addEventListener('mousemove', evt => {
      const rect  = ctx.getBoundingClientRect();
      const xPos  = evt.clientX - rect.left;
      const chart = pnlChart;
      if (!chart) return;
      const ca    = chart.chartArea;
      const xScale = chart.scales.x;
      let nearest = 0, minDist = Infinity;
      for (let i = 0; i < vals.length; i++) {
        const px = xScale.getPixelForValue(i);
        const d  = Math.abs(px - xPos);
        if (d < minDist) { minDist = d; nearest = i; }
      }
      const px  = xScale.getPixelForValue(nearest);
      const py  = chart.scales.y.getPixelForValue(vals[nearest]);
      const val = vals[nearest];
      const dateStr = (() => {
        const d = new Date(data[nearest].date + 'T12:00:00');
        return d.toLocaleDateString('en-US', { weekday:'short', month:'short', day:'numeric', year:'numeric' });
      })();
      hair.width  = rect.width;  hair.height = rect.height;
      const hc = hair.getContext('2d');
      hc.clearRect(0, 0, hair.width, hair.height);
      hc.save();
      hc.beginPath(); hc.moveTo(px, ca.top); hc.lineTo(px, ca.bottom);
      hc.strokeStyle = 'rgba(145,151,174,0.4)'; hc.lineWidth = 1; hc.setLineDash([4,3]); hc.stroke(); hc.setLineDash([]);
      // Dot colour tracks the segment colour at the hovered point
      const dotColor = isPerf ? (val < 0 ? '#e06c75' : '#5db87a') : color;
      hc.beginPath(); hc.arc(px, py, 5, 0, Math.PI*2);
      hc.fillStyle = dotColor; hc.fill();
      hc.strokeStyle = '#1c2535'; hc.lineWidth = 2; hc.stroke();
      hc.restore();
      const tipColor = isPerf ? (val < 0 ? '#e06c75' : '#5db87a') : (val >= (startBal||0) ? '#5db87a' : '#e06c75');
      const tipValue = isPerf ? `${val >= 0 ? '+' : ''}${val.toFixed(2)}%` : fmtCurrency(val);
      tip.innerHTML = `<div style="font-size:11px;color:#9197ae;margin-bottom:4px">${dateStr}</div>
        <div style="font-size:16px;font-weight:700;color:${tipColor}">${tipValue}</div>`;
      tip.style.display = 'block';
      const tipW = 160;
      let left = px + 14;
      if (left + tipW > rect.width) left = px - tipW - 14;
      tip.style.left = left + 'px';
      tip.style.top  = Math.max(ca.top, py - 30) + 'px';
    });
    ctx.addEventListener('mouseleave', () => {
      tip.style.display = 'none';
      hair.getContext('2d').clearRect(0, 0, hair.width, hair.height);
    });
  }

  drawEquityChart('MAX');

  // Build month dropdown from available equity dates
  const availMonths = [...new Set(equity.map(e => e.date.slice(0,7)))].sort().reverse();
  const drop = main.querySelector('#eqMonthDrop');
  const monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  drop.innerHTML = availMonths.map(m => {
    const [y, mo] = m.split('-');
    return `<button class="eq-month-opt" data-month="${m}">${monthNames[+mo-1]} ${y}</button>`;
  }).join('');

  const monthBtn = main.querySelector('#eqMonthBtn');

  // Toggle dropdown
  monthBtn.addEventListener('click', e => {
    e.stopPropagation();
    drop.classList.toggle('hidden');
  });
  document.addEventListener('click', () => drop.classList.add('hidden'));
  drop.addEventListener('click', e => e.stopPropagation());

  // Month option selected
  drop.querySelectorAll('.eq-month-opt').forEach(opt => {
    opt.addEventListener('click', () => {
      const m = opt.dataset.month;
      const [y, mo] = m.split('-');
      monthBtn.textContent = `${monthNames[+mo-1]} ${y}`;
      drop.classList.add('hidden');
      setActive(monthBtn);
      drawEquityChart(m);
    });
  });

  // Filter buttons (non-month)
  function setActive(activeEl) {
    main.querySelectorAll('.eq-filter').forEach(b => b.classList.remove('eq-active'));
    activeEl.classList.add('eq-active');
  }
  let activeRange = 'MAX';
  main.querySelectorAll('.eq-filter:not(#eqMonthBtn)').forEach(btn => {
    btn.addEventListener('click', () => {
      monthBtn.textContent = 'MTD';
      setActive(btn);
      activeRange = btn.dataset.range;
      drawEquityChart(activeRange);
    });
  });

  // Value / Performance mode toggle
  main.querySelectorAll('.eq-mode').forEach(btn => {
    btn.addEventListener('click', () => {
      main.querySelectorAll('.eq-mode').forEach(b => b.classList.remove('eq-mode-active'));
      btn.classList.add('eq-mode-active');
      eqMode = btn.dataset.mode;
      drawEquityChart(activeRange);
    });
  });

  // Start balance input handler
  document.getElementById('setStartBal')?.addEventListener('click', () => {
    const v = parseFloat(document.getElementById('startBalInput')?.value);
    if (!isNaN(v) && v > 0) { setStartBal(v); renderHome(); }
  });

  // ── Cash Flow Log ─────────────────────────────────────────────────────────
  let cfType = 'withdrawal';

  document.getElementById('growthLogToggle')?.addEventListener('click', () => {
    const form = document.getElementById('growthLogForm');
    if (!form) return;
    const open = !form.classList.contains('hidden');
    form.classList.toggle('hidden', open);
    document.getElementById('growthLogToggle').textContent = open ? '＋ Log Transaction' : '✕ Cancel';
  });

  main.querySelectorAll('.glt-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      cfType = btn.dataset.type;
      main.querySelectorAll('.glt-btn').forEach(b => b.classList.remove('glt-active'));
      btn.classList.add('glt-active');
    });
  });

  document.getElementById('cfAddBtn')?.addEventListener('click', () => {
    const amount = parseFloat(document.getElementById('cfAmount')?.value);
    const date   = document.getElementById('cfDate')?.value;
    const note   = document.getElementById('cfNote')?.value?.trim();
    if (!amount || amount <= 0 || !date) return;
    addCashFlow(cfType, amount, date, note);
    renderHome();
  });

  main.querySelectorAll('.cf-del').forEach(btn => {
    btn.addEventListener('click', () => {
      removeCashFlow(btn.dataset.id);
      renderHome();
    });
  });

  // ── Sortable tables (Performance by Symbol + by Setup) ───────────────────
  main.querySelectorAll('.sortable-table').forEach(table => {
    const state = { col: null, dir: 1 }; // dir: 1=asc, -1=desc
    table.querySelectorAll('thead th[data-col]').forEach(th => {
      th.style.cursor = 'pointer';
      th.addEventListener('click', () => {
        const col = th.dataset.col;
        if (state.col === col) { state.dir *= -1; }
        else { state.col = col; state.dir = col === 'name' ? 1 : -1; }

        // Update arrow indicators
        table.querySelectorAll('thead th .sort-arrow').forEach(a => a.textContent = '');
        th.querySelector('.sort-arrow').textContent = state.dir === 1 ? ' ↑' : ' ↓';

        // Sort rows
        const tbody = table.querySelector('tbody');
        const rows  = [...tbody.querySelectorAll('tr')];
        rows.sort((a, b) => {
          const aVal = a.dataset[col === 'name' ? 'name' : col === 'trades' ? 'trades' : col === 'winrate' ? 'winrate' : 'pnl'];
          const bVal = b.dataset[col === 'name' ? 'name' : col === 'trades' ? 'trades' : col === 'winrate' ? 'winrate' : 'pnl'];
          const aNum = parseFloat(aVal);
          const bNum = parseFloat(bVal);
          const cmp  = isNaN(aNum) ? aVal.localeCompare(bVal) : aNum - bNum;
          return cmp * state.dir;
        });
        rows.forEach(r => tbody.appendChild(r));
      });
    });
  });

  // ── Mindset edit ────────────────────────────────────────────────────────
  (function initMindsetEdit() {
    const editBtn   = main.querySelector('.mindset-edit-btn');
    const viewMode  = main.querySelector('.mindset-view-mode');
    const editMode  = main.querySelector('.mindset-edit-mode');
    const wTitle    = main.querySelector('#homeGrid .grid-stack-item[gs-id="w-mindset"] .wh-title');
    if (!editBtn) return;

    function enterEdit() {
      viewMode.classList.add('hidden');
      editMode.classList.remove('hidden');
      editBtn.textContent = '✕';
      editBtn.title = 'Cancel edit';
    }
    function exitEdit() {
      viewMode.classList.remove('hidden');
      editMode.classList.add('hidden');
      editBtn.textContent = '✏️';
      editBtn.title = 'Edit mindset';
    }

    editBtn.addEventListener('click', () => {
      editMode.classList.contains('hidden') ? enterEdit() : exitEdit();
    });

    main.querySelector('.mindset-cancel-btn')?.addEventListener('click', exitEdit);

    // Add item
    main.querySelector('.mindset-add-btn')?.addEventListener('click', () => {
      const container = document.getElementById('mindsetItemsEdit');
      const idx = container.querySelectorAll('.mindset-item-row').length;
      const row = document.createElement('div');
      row.className = 'mindset-item-row';
      row.dataset.idx = idx;
      row.innerHTML = `
        <span class="mindset-item-handle">⠿</span>
        <input class="jinput mindset-item-input" type="text" placeholder="New principle…" maxlength="200">
        <button class="mindset-item-del" data-idx="${idx}" title="Remove">✕</button>`;
      container.appendChild(row);
      row.querySelector('input').focus();
      // wire delete
      row.querySelector('.mindset-item-del').addEventListener('click', () => row.remove());
    });

    // Delete existing items
    editMode.querySelectorAll('.mindset-item-del').forEach(btn => {
      btn.addEventListener('click', () => btn.closest('.mindset-item-row').remove());
    });

    // Save
    main.querySelector('.mindset-save-btn')?.addEventListener('click', () => {
      const title = main.querySelector('.mindset-title-input')?.value.trim() || "🏆 WINNER'S MINDSET";
      const items = [...document.getElementById('mindsetItemsEdit').querySelectorAll('.mindset-item-input')]
        .map(i => i.value.trim()).filter(Boolean);
      saveCustomMindset({ title, items });
      // Update header title in place
      if (wTitle) wTitle.textContent = title;
      // Rebuild view list
      viewMode.querySelector('.mindset-list').innerHTML = items.map((m,i) => `<li data-idx="${i}">${m}</li>`).join('');
      // Resize widget to fit new item count
      const newH = Math.max(4, Math.ceil((items.length * 46 + 52) / 70));
      const el = main.querySelector('.grid-stack-item[gs-id="w-mindset"]');
      if (el && grid) grid.update(el, { h: newH });
      exitEdit();
    });
  })();
}

function sc(label, value, cls = '', selected = false) {
  return `<div class="stat-cell${selected?' selected':''}">
    <div class="sc-label">${label}</div>
    <div class="sc-value ${cls}">${value}</div>
  </div>`;
}

function renderGrowthTable(start, pnl) {
  const flows         = getCashFlows();
  const totalOut      = flows.filter(f => f.type === 'withdrawal').reduce((s, f) => s + f.amount, 0);
  const totalIn       = flows.filter(f => f.type === 'deposit').reduce((s, f) => s + f.amount, 0);
  const current       = start + pnl + totalIn - totalOut;
  const ret           = start > 0 ? pnl / start * 100 : 0;
  const retCls        = ret >= 0 ? 'pos' : 'neg';
  const curCls        = pnl >= 0 ? 'pos' : 'neg';
  const netOut        = totalOut - totalIn;
  const netOutCls     = netOut > 0 ? 'pos' : netOut < 0 ? 'neg' : '';
  const today         = new Date().toISOString().slice(0, 10);

  const historyRows = flows.length ? flows.slice(0, 8).map(f => `
    <div class="cf-row">
      <span class="cf-date">${f.date}</span>
      <span class="cf-badge cf-${f.type}">${f.type === 'withdrawal' ? '↓ Withdrawal' : '↑ Deposit'}</span>
      <span class="cf-amount ${f.type === 'withdrawal' ? 'neg' : 'pos'}">${f.type === 'withdrawal' ? '−' : '+'}${fmtCurrency(f.amount)}</span>
      <span class="cf-note">${f.note || ''}</span>
      <button class="cf-del" data-id="${f.id}" title="Remove">✕</button>
    </div>`).join('') : `<div class="cf-empty">No transactions yet</div>`;

  return `
  <div class="growth-stats">
    <div class="growth-stat">
      <div class="growth-stat-label">STARTING BALANCE</div>
      <div class="growth-stat-value">${fmtCurrency(start)}</div>
    </div>
    <div class="growth-stat-divider"></div>
    <div class="growth-stat">
      <div class="growth-stat-label">CURRENT BALANCE</div>
      <div class="growth-stat-value ${curCls}">${fmtCurrency(current)}</div>
    </div>
    <div class="growth-stat-divider"></div>
    <div class="growth-stat">
      <div class="growth-stat-label">RETURN % (TRADING)</div>
      <div class="growth-stat-value ${retCls}">${fmtPct(ret)}</div>
    </div>
    <div class="growth-stat-divider"></div>
    <div class="growth-stat">
      <div class="growth-stat-label">NET WITHDRAWN</div>
      <div class="growth-stat-value ${netOutCls}">${netOut === 0 ? '—' : (netOut > 0 ? '' : '+') + fmtCurrency(Math.abs(netOut))}</div>
    </div>
  </div>

  <div class="growth-log-section">
    <div class="growth-log-header">
      <span class="growth-log-title">CASH FLOW LOG</span>
      <button class="growth-log-toggle" id="growthLogToggle">＋ Log Transaction</button>
    </div>

    <div class="growth-log-form hidden" id="growthLogForm">
      <div class="glt-type-row">
        <button class="glt-btn glt-active" data-type="withdrawal">↓ Withdrawal</button>
        <button class="glt-btn" data-type="deposit">↑ Deposit</button>
      </div>
      <div class="glt-inputs">
        <input type="number" id="cfAmount" class="jinput" placeholder="Amount ($)" step="0.01" min="0">
        <input type="date"   id="cfDate"   class="jinput" value="${today}">
        <input type="text"   id="cfNote"   class="jinput" placeholder="Note (optional)" maxlength="60">
        <button class="btn-primary" id="cfAddBtn">Add</button>
      </div>
    </div>

    <div class="cf-history" id="cfHistory">${historyRows}</div>
  </div>`;
}

function renderStartBalInput() {
  const stored = getStartBal();
  return `<div class="start-bal-wrap">
    <p class="hint">Set your starting account balance to enable account growth tracking.</p>
    <div class="start-bal-row">
      <input id="startBalInput" type="number" placeholder="e.g. 5312.87" value="${stored||''}" step="0.01">
      <button id="setStartBal" class="btn-primary">Set</button>
    </div>
  </div>`;
}

// ─── Custom Mindset helpers ────────────────────────────────────────────────
function getCustomMindset() {
  try { return JSON.parse(localStorage.getItem('custom_mindset') || 'null'); }
  catch { return null; }
}
function saveCustomMindset(data) {
  localStorage.setItem('custom_mindset', JSON.stringify(data));
}

function extractMindset(homeData) {
  if (!homeData.error && homeData.rows.length) {
    // Try to find a text column with mindset-like content
    const textCol = homeData.headers.find(h => h.toLowerCase().includes('mindset') || h.toLowerCase().includes('principle') || h.toLowerCase().includes('rule'));
    if (textCol) return homeData.rows.map(r => r[textCol]).filter(Boolean).slice(0,6);
    // Fall back to first non-empty column values
    const firstCol = homeData.headers[0];
    const vals = homeData.rows.map(r=>r[firstCol]).filter(Boolean);
    if (vals.length >= 3) return vals.slice(0,6);
  }
  return MINDSET_DEFAULTS;
}

function renderUploadPrompt() {
  return `<div class="upload-prompt">
    <div class="prompt-icon">📊</div>
    <h2>No Trade Data Loaded</h2>
    <p>Upload your IBKR Activity Statement to populate the dashboard.</p>
    <button class="btn-primary" id="promptUploadBtn">↑ Upload IBKR Trades</button>
  </div>`;
}

function clearAllData() {
  if (!confirm('Clear all stored trades and journals? This cannot be undone.')) return;
  localStorage.removeItem('ibkr_trades');
  localStorage.removeItem('trade_journals');
  tradeStore = null;
  sheetCache = {};
  navigate(currentTab);
}

// ─── Journal persistence ───────────────────────────────────────────────────
function loadJournals()           { try { return JSON.parse(localStorage.getItem('trade_journals'))||{}; } catch(e) { return {}; } }
function getJournal(id)           { return loadJournals()[id]||{}; }
function saveJournal(id, data)    { const j=loadJournals(); j[id]=data; localStorage.setItem('trade_journals',JSON.stringify(j)); }

// ─── Custom setups ─────────────────────────────────────────────────────────
function loadCustomSetups() {
  try { return JSON.parse(localStorage.getItem('custom_setups')) || []; } catch(e) { return []; }
}

// On first run, seed localStorage with DEFAULT_SETUPS so everything is editable
function initAllSetups() {
  const stored = localStorage.getItem('custom_setups');
  if (!stored || JSON.parse(stored).length === 0) {
    localStorage.setItem('custom_setups', JSON.stringify(DEFAULT_SETUPS));
  }
}

function getAllSetups() {
  return loadCustomSetups(); // single source of truth now
}

function saveCustomSetup(name) {
  const list = loadCustomSetups();
  const trimmed = name.trim();
  if (!trimmed || list.map(s=>s.toLowerCase()).includes(trimmed.toLowerCase())) return false;
  list.push(trimmed);
  localStorage.setItem('custom_setups', JSON.stringify(list));
  return true;
}

function deleteSetup(name) {
  const list = loadCustomSetups().filter(s => s !== name);
  localStorage.setItem('custom_setups', JSON.stringify(list));
}

function renameSetup(oldName, newName) {
  const trimmed = newName.trim();
  if (!trimmed || trimmed === oldName) return false;
  const list = loadCustomSetups();
  if (list.map(s=>s.toLowerCase()).includes(trimmed.toLowerCase())) return false;
  const updated = list.map(s => s === oldName ? trimmed : s);
  localStorage.setItem('custom_setups', JSON.stringify(updated));
  // Also rewrite any journals that referenced the old name
  const journals = loadJournals();
  let changed = false;
  for (const id in journals) {
    if (journals[id].setup === oldName) { journals[id].setup = trimmed; changed = true; }
  }
  if (changed) localStorage.setItem('trade_journals', JSON.stringify(journals));
  return true;
}

function populateSetupSelect(selectedVal = '') {
  const sel = document.getElementById('jSetup');
  if (!sel) return;
  const setups = getAllSetups();
  sel.innerHTML = `<option value="">— Select Setup —</option>
    ${setups.map(s => `<option${s===selectedVal?' selected':''}>${s}</option>`).join('')}`;
}

function renderManagePanel(currentSetup) {
  const panel = document.getElementById('jManagePanel');
  if (!panel || panel.classList.contains('hidden')) return;
  const setups = getAllSetups();
  panel.innerHTML = setups.map(s => `
    <div class="jsetup-manage-row" data-name="${s}">
      <input class="jinput jsetup-edit-input" value="${s}" data-original="${s}">
      <button class="jsetup-save-btn" title="Save rename">✓</button>
      <button class="jsetup-del-btn"  title="Delete setup">✕</button>
    </div>
  `).join('') + `<div class="jsetup-manage-hint">Changes apply to all future selections</div>`;

  panel.querySelectorAll('.jsetup-save-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const row   = btn.closest('.jsetup-manage-row');
      const input = row.querySelector('.jsetup-edit-input');
      const orig  = input.dataset.original;
      const ok    = renameSetup(orig, input.value);
      if (!ok) { input.classList.add('jinput-error'); setTimeout(()=>input.classList.remove('jinput-error'),900); return; }
      populateSetupSelect(orig === currentSetup ? input.value.trim() : currentSetup);
      renderManagePanel(currentSetup);
    });
  });

  panel.querySelectorAll('.jsetup-del-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const row  = btn.closest('.jsetup-manage-row');
      const name = row.dataset.name;
      if (!confirm(`Delete setup "${name}"? This won't affect already-journalled trades.`)) return;
      deleteSetup(name);
      if (name === currentSetup) populateSetupSelect('');
      else populateSetupSelect(currentSetup);
      renderManagePanel(currentSetup);
    });
  });
}

let journalTradeId = null;

function openJournal(trade) {
  journalTradeId = trade.id;
  const j = getJournal(trade.id);
  const pnlSign = trade.pnl >= 0 ? '+' : '';
  document.getElementById('jTradeTitle').textContent = `${trade.symbol} ${trade.side.toUpperCase()} — ${pnlSign}${fmtCurrency(trade.pnl)}`;
  document.getElementById('jTradeMeta').textContent  = `${trade.date}  ${trade.openTime}  ·  ${trade.qty} contracts  ·  Entry $${trade.entryPrice?.toFixed(2)||'—'}  ·  Exit $${trade.exitPrice?.toFixed(2)||'—'}`;
  populateSetupSelect(j.setup || '');
  document.getElementById('jScore').value    = j.score    || '';
  document.getElementById('jStopLoss').value = j.stopLoss || '';
  document.getElementById('jGood').value     = j.good     || '';
  document.getElementById('jBad').value      = j.bad      || '';
  document.getElementById('jTakeaway').value = j.takeaway || '';
  refreshJournalCalc(trade);
  document.getElementById('journalPanel').classList.remove('hidden');
  document.getElementById('journalOverlay').classList.remove('hidden');
}

function refreshJournalCalc(trade) {
  const sl   = parseFloat(document.getElementById('jStopLoss').value);
  const rEl  = document.getElementById('jRiskDisplay');
  const rrEl = document.getElementById('jRRDisplay');
  if (!isNaN(sl) && sl < (trade?.entryPrice||0) && trade?.qty) {
    const risk = (trade.entryPrice - sl) * trade.qty * 100;
    rEl.textContent  = fmtCurrency(risk);
    rrEl.textContent = risk ? (trade.pnl/risk).toFixed(2)+'R' : '—';
  } else { rEl.textContent='—'; rrEl.textContent='—'; }
}

function initJournal() {
  const close = () => {
    document.getElementById('journalPanel').classList.add('hidden');
    document.getElementById('journalOverlay').classList.add('hidden');
    // Refresh the calendar day modal journal icon if it's open
    if (journalTradeId) {
      const calRow = document.querySelector(`#calDayModal [data-trade-idx]`);
      if (calRow) {
        // Re-check all rows in the open modal
        document.querySelectorAll('#calDayModal .cal-day-row').forEach(row => {
          const idx = +row.dataset.tradeIdx;
          // We can't easily get the trade here without currentMonthTrades, so just update the icon for the journalled trade
          const btn = row.querySelector('.cal-day-journal-btn');
          if (!btn) return;
          const tradeId = row.dataset.jid;
          if (!tradeId) return;
          const j = getJournal(tradeId);
          btn.textContent = (j.good || j.bad || j.takeaway || j.setup || j.score) ? '📓' : '📝';
        });
      }
    }
  };
  document.getElementById('journalClose')?.addEventListener('click', close);
  document.getElementById('journalOverlay')?.addEventListener('click', close);

  const autoSave = () => {
    if (!journalTradeId) return;
    saveJournal(journalTradeId, {
      setup:    document.getElementById('jSetup').value,
      score:    document.getElementById('jScore').value,
      stopLoss: document.getElementById('jStopLoss').value,
      good:     document.getElementById('jGood').value,
      bad:      document.getElementById('jBad').value,
      takeaway: document.getElementById('jTakeaway').value,
    });
    // Update R:R live
    const trade = tradeStore?.find(t=>t.id===journalTradeId);
    if (trade) refreshJournalCalc(trade);
    // Refresh log row without full re-render
    updateLogRowJournal(journalTradeId);
  };
  ['jSetup','jScore','jStopLoss','jGood','jBad','jTakeaway'].forEach(id =>
    document.getElementById(id)?.addEventListener('input', autoSave));

  // ── Add setup ────────────────────────────────────────────────────────────
  const addBtn   = document.getElementById('jSetupAddBtn');
  const addInput = document.getElementById('jSetupNewInput');

  const commitSetup = () => {
    const name = addInput.value.trim();
    if (!name) return;
    const saved = saveCustomSetup(name);
    if (!saved) {
      addInput.classList.add('jinput-error');
      setTimeout(() => addInput.classList.remove('jinput-error'), 900);
      return;
    }
    populateSetupSelect(name);
    addInput.value = '';
    autoSave();
    renderManagePanel(document.getElementById('jSetup').value);
  };

  addBtn?.addEventListener('click', commitSetup);
  addInput?.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); commitSetup(); } });

  // ── Manage setups toggle ─────────────────────────────────────────────────
  const manageToggle = document.getElementById('jManageToggle');
  const managePanel  = document.getElementById('jManagePanel');
  manageToggle?.addEventListener('click', () => {
    const hidden = managePanel.classList.toggle('hidden');
    manageToggle.textContent = hidden ? 'Manage setups' : 'Done';
    if (!hidden) renderManagePanel(document.getElementById('jSetup').value);
  });
}

function updateLogRowJournal(tradeId) {
  const row = document.querySelector(`[data-tradeid="${tradeId}"]`);
  if (!row) return;
  const trade = tradeStore?.find(t=>t.id===tradeId);
  const j = getJournal(tradeId);
  if (!trade) return;
  const sl    = parseFloat(j.stopLoss)||null;
  const risk  = sl && sl < trade.entryPrice ? +((trade.entryPrice-sl)*trade.qty*100).toFixed(2) : null;
  const rr    = risk ? (trade.pnl/risk).toFixed(2) : null;
  const cells = row.querySelectorAll('td');
  if (cells[10]) cells[10].textContent = sl   ? '$'+sl.toFixed(2)           : '—';
  if (cells[11]) cells[11].textContent = risk  ? fmtCurrency(risk)          : '—';
  if (cells[12]) { cells[12].textContent = rr ? rr+'R' : '—'; cells[12].className = rr !== null ? (parseFloat(rr)>=1?'pos':'neg') : ''; }
  if (cells[13]) cells[13].textContent = j.setup || '—';
  const btn = row.querySelector('.jrn-btn');
  if (btn) btn.classList.toggle('has-jrn', !!(j.good||j.setup||j.takeaway));
}

// ─── Trade Log ─────────────────────────────────────────────────────────────
async function renderTradeLog() {
  const main = document.getElementById('main-content');
  main.innerHTML = loadingHTML();

  if (!tradeStore) {
    const data = await fetchSheetData('Trade Log');
    if (data.error) { main.innerHTML = errorHTML(data.error); return; }
    main.innerHTML = `
      <div class="section-header"><h2>Trade Log</h2><span class="row-count">${data.rows.length} rows</span></div>
      <div class="filter-bar"><input type="search" id="tlSearch" placeholder="Search…"></div>
      ${buildTable(data)}`;
    main.querySelector('.data-table')?.setAttribute('id','tl-table');
    attachSort(main);
    const inp = main.querySelector('#tlSearch');
    inp?.addEventListener('input', ()=>{ const q=inp.value.toLowerCase(); main.querySelectorAll('#tl-table tbody tr').forEach(r=>r.style.display=r.textContent.toLowerCase().includes(q)?'':'none'); });
    return;
  }

  const journals = loadJournals();
  const COLS = ['Date','Time','Symbol','Side','Qty','Entry','Exit','Fees','Net P&L','Result','Stop Loss','Risk','R:R','Setup','📓',''];

  const rows = tradeStore.map((t,i) => {
    const j   = journals[t.id]||{};
    const sl  = parseFloat(j.stopLoss)||null;
    const risk= sl && sl < t.entryPrice ? +((t.entryPrice-sl)*t.qty*100).toFixed(2) : null;
    const rr  = risk ? (t.pnl/risk).toFixed(2) : null;
    const hasJrn = !!(j.good||j.setup||j.takeaway);
    return `<tr class="tl-row" data-tradeid="${t.id}">
      <td>${t.date}</td>
      <td>${t.openTime||'—'}</td>
      <td class="sym-name">${tickerLogo(t.symbol)} ${t.symbol}</td>
      <td class="${t.side==='long'?'pos':'neg'} fw">${t.side.toUpperCase()}</td>
      <td>${t.qty}</td>
      <td>$${(t.entryPrice||0).toFixed(2)}</td>
      <td>$${(t.exitPrice||0).toFixed(2)}</td>
      <td class="neg">$${(t.fees||0).toFixed(2)}</td>
      <td class="${pnlCls(t.pnl)} fw">${t.pnl>=0?'+':''}${fmtCurrency(t.pnl)}</td>
      <td class="${t.pnl>BE_THRESHOLD?'pos':t.pnl<-BE_THRESHOLD?'neg':'be'}">${t.pnl>BE_THRESHOLD?'Win':t.pnl<-BE_THRESHOLD?'Loss':'BE'}</td>
      <td class="sl-cell" data-sl="${sl||''}" title="Click to edit stop loss">$${sl?sl.toFixed(2):'—'}</td>
      <td class="neg risk-cell">${risk?fmtCurrency(risk):'—'}</td>
      <td class="${rr!==null?(parseFloat(rr)>=1?'pos':'neg'):''} rr-cell">${rr!==null?rr+'R':'—'}</td>
      <td class="muted">${j.setup||'—'}</td>
      <td class="jrn-td"><button class="jrn-btn${hasJrn?' has-jrn':''}" title="${hasJrn?'View journal':'Add journal'}">📓</button></td>
      <td class="del-td"><button class="del-btn" title="Remove this trade">✕</button></td>
    </tr>`;
  }).join('');

  main.innerHTML = `
    <div class="section-header"><h2>Trade Log</h2><span class="row-count">${tradeStore.length} trades</span></div>
    <div class="filter-bar"><input type="search" id="tlSearch" placeholder="Search trades…"></div>
    <div class="table-scroll">
      <table class="data-table" id="tl-table">
        <thead><tr>${COLS.map((c,i)=>`<th${i<14?' class="sortable" data-col="'+i+'"':''}>${c}${i<14?'<span class="sort-icon"> ↕</span>':''}</th>`).join('')}</tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;

  attachSort(main);
  const inp = main.querySelector('#tlSearch');
  inp?.addEventListener('input', ()=>{ const q=inp.value.toLowerCase(); main.querySelectorAll('#tl-table tbody tr').forEach(r=>r.style.display=r.textContent.toLowerCase().includes(q)?'':'none'); });

  main.querySelectorAll('.tl-row').forEach(row => {
    row.addEventListener('click', e => {
      if (e.target.closest('.jrn-btn') || e.target.closest('.sl-cell') || e.target.closest('.del-btn')) return;
      const id = row.dataset.tradeid;
      const trade = tradeStore.find(t=>t.id===id);
      if (trade) openJournal(trade);
    });
    row.querySelector('.jrn-btn')?.addEventListener('click', e => {
      e.stopPropagation();
      const id = row.dataset.tradeid;
      const trade = tradeStore.find(t=>t.id===id);
      if (trade) openJournal(trade);
    });
    row.querySelector('.del-btn')?.addEventListener('click', e => {
      e.stopPropagation();
      const id = row.dataset.tradeid;
      const trade = tradeStore.find(t=>t.id===id);
      if (!trade) return;
      const label = `${trade.date} ${trade.symbol} ${trade.side.toUpperCase()} — ${fmtCurrency(trade.pnl)}`;
      if (!confirm(`Remove this trade?\n\n${label}\n\nThis only removes it from your local log. Your journal notes are kept.`)) return;
      tradeStore = tradeStore.filter(t => t.id !== id);
      saveTradeStore(tradeStore);
      renderTradeLog();
    });
  });

  attachInlineStopLoss(main);
}

function attachInlineStopLoss(container) {
  container.querySelectorAll('.sl-cell').forEach(cell => {
    cell.addEventListener('click', e => {
      e.stopPropagation();
      if (cell.querySelector('input')) return; // already editing

      const row    = cell.closest('tr');
      const id     = row.dataset.tradeid;
      const trade  = tradeStore?.find(t => t.id === id);
      if (!trade) return;

      const current = parseFloat(cell.dataset.sl) || '';
      cell.innerHTML = '';
      const inp = document.createElement('input');
      inp.type = 'number'; inp.step = '0.01'; inp.min = '0';
      inp.className = 'sl-inline-input';
      inp.value = current;
      inp.placeholder = 'e.g. 1.43';
      cell.appendChild(inp);
      inp.focus();
      inp.select();

      const commit = () => {
        const val = parseFloat(inp.value);
        const sl  = !isNaN(val) && val > 0 ? val : null;

        // Merge into journal without wiping other fields
        const j = getJournal(id);
        j.stopLoss = sl ? String(sl) : '';
        saveJournal(id, j);

        // Recalculate risk / rr
        const risk = sl && sl < trade.entryPrice
          ? +((trade.entryPrice - sl) * trade.qty * 100).toFixed(2) : null;
        const rr   = risk ? (trade.pnl / risk).toFixed(2) : null;

        // Update this cell
        cell.dataset.sl  = sl || '';
        cell.textContent = sl ? '$' + sl.toFixed(2) : '—';
        cell.title       = 'Click to edit stop loss';

        // Update risk cell
        const riskCell = row.querySelector('.risk-cell');
        if (riskCell) riskCell.textContent = risk ? fmtCurrency(risk) : '—';

        // Update r:r cell
        const rrCell = row.querySelector('.rr-cell');
        if (rrCell) {
          rrCell.textContent  = rr !== null ? rr + 'R' : '—';
          rrCell.className    = 'rr-cell ' + (rr !== null ? (parseFloat(rr) >= 1 ? 'pos' : 'neg') : '');
        }

        // Sync journal panel if open on same trade
        if (journalTradeId === id) {
          document.getElementById('jStopLoss').value = sl || '';
          refreshJournalCalc(trade);
        }
      };

      inp.addEventListener('blur', commit);
      inp.addEventListener('keydown', e => {
        if (e.key === 'Enter')  { e.preventDefault(); inp.blur(); }
        if (e.key === 'Escape') { cell.textContent = cell.dataset.sl ? '$' + parseFloat(cell.dataset.sl).toFixed(2) : '—'; }
      });
    });
  });
}

// ─── PnL Calendar ──────────────────────────────────────────────────────────
const MONTH_NAMES = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const DOW_NAMES   = ['MON','TUE','WED','THU','FRI'];

async function renderPnLCalendar() {
  const main = document.getElementById('main-content');
  main.innerHTML = loadingHTML();

  // Build day map from tradeStore or sheet
  let dayMap = {}; // 'YYYY-MM-DD' → {pnl, trades}
  let allDates = [];

  if (tradeStore) {
    for (const t of tradeStore) {
      const d = t.date.slice(0,10);
      if (!dayMap[d]) dayMap[d] = { pnl:0, trades:0 };
      dayMap[d].pnl    += t.pnl;
      dayMap[d].trades += 1;
    }
    allDates = Object.keys(dayMap);
  } else {
    const data = await fetchSheetData('PnL Calendar');
    if (data.error) { main.innerHTML = errorHTML(data.error); return; }
    const dCol = data.headers.find(h => /date|day/i.test(h));
    const pCol = data.headers.find(h => /pnl|p&l|profit|gain|net/i.test(h));
    if (dCol && pCol) {
      for (const row of data.rows) {
        const raw = row[dCol];
        if (!raw) continue;
        const d = raw instanceof Date ? raw.toISOString().slice(0,10) : String(raw).slice(0,10);
        const n = parsePnL(row[pCol]);
        if (n === null) continue;
        if (!dayMap[d]) dayMap[d] = { pnl:0, trades:0 };
        dayMap[d].pnl += n;
        dayMap[d].trades += 1;
        allDates.push(d);
      }
    } else {
      main.innerHTML = buildTable(data); attachSort(main); return;
    }
  }

  // Default to most recent month with data
  const now = new Date();
  let selYear  = now.getFullYear();
  let selMonth = now.getMonth(); // 0-indexed

  if (allDates.length) {
    const latest = allDates.sort().at(-1);
    selYear  = +latest.slice(0,4);
    selMonth = +latest.slice(5,7) - 1;
  }

  let currentMonthTrades = [];

  function renderCalPage() {
    const year = selYear, month = selMonth;
    const prefix = `${year}-${String(month+1).padStart(2,'0')}`;

    // Filter trades for this month
    const monthTrades = tradeStore
      ? tradeStore.filter(t => t.date.startsWith(prefix))
      : Object.entries(dayMap).filter(([d])=>d.startsWith(prefix)).flatMap(([d,v])=>
          Array.from({length:v.trades},()=>({date:d,pnl:v.pnl/v.trades,side:'long',symbol:'',desc:''})));

    currentMonthTrades = monthTrades;

    const monthStats = computeStats(monthTrades);
    const monthDayMap = {};
    for (const t of monthTrades) {
      const d = t.date.slice(0,10);
      if (!monthDayMap[d]) monthDayMap[d] = { pnl:0, trades:0 };
      monthDayMap[d].pnl    += t.pnl;
      monthDayMap[d].trades += 1;
    }

    const monthTotal = Object.values(monthDayMap).reduce((s,v)=>s+v.pnl,0);
    const firstDow   = new Date(year, month, 1).getDay(); // 0=Sun
    const daysInMo   = new Date(year, month+1, 0).getDate();

    // Build week rows (Mon-Fri only)
    const weeks = [];
    let weekStart = 1 - ((firstDow + 6) % 7); // monday offset
    while (weekStart <= daysInMo) {
      const week = [];
      for (let d = weekStart; d < weekStart+5; d++) {
        if (d < 1 || d > daysInMo) { week.push(null); continue; }
        const key = `${prefix}-${String(d).padStart(2,'0')}`;
        week.push({ day: d, ...( monthDayMap[key] || null ) });
      }
      weeks.push(week);
      weekStart += 7;
    }

    // Year options
    const years = [...new Set([...allDates.map(d=>+d.slice(0,4)), now.getFullYear()])].sort();

    return `
<div class="cal-page">
  <div class="page-title">📅 DAILY P&amp;L CALENDAR
    <button class="cal-screenshot-btn" id="calScreenshotBtn" title="Download calendar as image">📷 Save Image</button>
  </div>

  <div class="cal-selectors">
    <div class="cal-sel-group">
      <div class="cal-sel-label">MONTH</div>
      <select id="calMonth" class="cal-select">
        ${MONTH_NAMES.map((m,i)=>`<option value="${i}"${i===month?' selected':''}>${m}</option>`).join('')}
      </select>
    </div>
    <div class="cal-sel-group">
      <div class="cal-sel-label">YEAR</div>
      <select id="calYear" class="cal-select">
        ${years.map(y=>`<option value="${y}"${y===year?' selected':''}>${y}</option>`).join('')}
      </select>
    </div>
  </div>

  <div class="cal-monthly-banner">
    <span class="cal-monthly-banner-label">MONTHLY TOTAL</span>
    <span class="cal-monthly-banner-value ${pnlCls(monthTotal)}">${fmtCurrency(monthTotal)}</span>
  </div>

  <table class="cal-table">
    <thead>
      <tr>
        ${DOW_NAMES.map(d=>`<th>${d}</th>`).join('')}
        <th class="weekly-th">WEEKLY</th>
      </tr>
    </thead>
    <tbody>
      ${weeks.map(week => {
        const weekPnL = week.reduce((s,d) => s + (d?.pnl||0), 0);
        const hasData = week.some(d=>d?.trades>0);
        return `<tr>
          ${week.map(d => {
            if (!d) return `<td class="cal-cell empty"></td>`;
            const dateKey = `${prefix}-${String(d.day).padStart(2,'0')}`;
            if (!d.trades) return `<td class="cal-cell no-trade"><div class="cal-day-num">${d.day}</div><div class="cal-day-pnl">-</div><div class="cal-day-tc">0 Trades</div></td>`;
            const cls  = Math.abs(d.pnl) <= BE_THRESHOLD ? 'be' : d.pnl > 0 ? 'profit' : 'loss';
            const sign = d.pnl > 0 ? '+' : '';
            return `<td class="cal-cell ${cls} clickable" data-date="${dateKey}" title="View trades for this day">
              <div class="cal-day-num ${cls}">${d.day}</div>
              <div class="cal-day-pnl ${cls}">${sign}${fmtCurrency(d.pnl)}</div>
              <div class="cal-day-tc">${d.trades} Trade${d.trades!==1?'s':''}</div>
            </td>`;
          }).join('')}
          <td class="weekly-cell ${hasData?pnlCls(weekPnL):''}">${hasData?fmtCurrency(weekPnL):'$0.00'}</td>
        </tr>`;
      }).join('')}
    </tbody>
  </table>

  ${monthStats ? `
  <div class="cal-stats-grid">
    <div class="cal-stats-row">
      ${csc('TOTAL NET P&L',  fmtCurrency(monthStats.totalPnL),          pnlCls(monthStats.totalPnL))}
      ${csc('WIN RATE (EXCL. BE)', fmtPct(monthStats.winRate),            wrCls(monthStats.winRate))}
      ${csc('TOTAL TRADES',   monthStats.total,                           '')}
      ${csc('PROFIT FACTOR',  monthStats.profitFactor??'—',               monthStats.profitFactor>=1?'pos':'neg')}
    </div>
    <div class="cal-stats-row">
      ${csc('AVG WIN',        fmtCurrency(monthStats.avgWin),             'pos')}
      ${csc('AVG LOSS',       fmtCurrency(monthStats.avgLoss,true),       'neg')}
      ${csc('LARGEST WIN',    fmtCurrency(monthStats.largestWin),         'pos')}
      ${csc('LARGEST LOSS',   fmtCurrency(monthStats.largestLoss,true),   'neg')}
    </div>
    <div class="cal-stats-row">
      ${csc('WIN/LOSS RATIO', monthStats.winLossRatio??'—',               monthStats.winLossRatio>=1?'pos':'neg')}
      ${csc('EXPECTANCY',     fmtCurrency(monthStats.expectancy),         pnlCls(monthStats.expectancy))}
      ${csc('LONG %',         fmtPct(monthStats.longPct),                 '')}
      ${csc('SHORT %',        fmtPct(monthStats.shortPct),                '')}
    </div>
  </div>` : ''}
</div>`;
  }

  main.innerHTML = renderCalPage();
  attachCalListeners();

  function attachCalListeners() {
    main.querySelector('#calMonth')?.addEventListener('change', e => { selMonth = +e.target.value; main.innerHTML = renderCalPage(); attachCalListeners(); });
    main.querySelector('#calYear')?.addEventListener('change',  e => { selYear  = +e.target.value; main.innerHTML = renderCalPage(); attachCalListeners(); });

    // ── Screenshot ──────────────────────────────────────────────────────────
    main.querySelector('#calScreenshotBtn')?.addEventListener('click', async function() {
      const btn    = this;
      const target = main.querySelector('.cal-page');
      if (!target || typeof html2canvas === 'undefined') return;
      const orig = btn.textContent;
      btn.textContent = '⏳ Capturing…';
      btn.disabled    = true;
      try {
        // Temporarily expand main to its full scroll height so html2canvas
        // can render all content without clipping.
        const mainEl   = document.getElementById('main-content');
        const prevOver = mainEl ? mainEl.style.overflow : '';
        const prevH    = mainEl ? mainEl.style.height : '';
        if (mainEl) {
          mainEl.style.overflow = 'visible';
          mainEl.style.height   = 'auto';
        }
        await new Promise(r => requestAnimationFrame(r));

        // Measure the full calendar element after overflow is released.
        const rect  = target.getBoundingClientRect();
        const fullW = target.scrollWidth;
        const fullH = target.scrollHeight;

        const canvas = await html2canvas(target, {
          backgroundColor: '#1c2535',
          scale: window.devicePixelRatio || 2,
          useCORS: true,
          logging: false,
          width:  fullW,
          height: fullH,
          windowWidth:  fullW,
          windowHeight: fullH,
          scrollX: 0,
          scrollY: 0,
          ignoreElements: el => el.id === 'calScreenshotBtn',
        });

        // Restore overflow
        if (mainEl) {
          mainEl.style.overflow = prevOver;
          mainEl.style.height   = prevH;
        }
        const link    = document.createElement('a');
        const month   = MONTH_NAMES[selMonth];
        link.download = `pnl-calendar-${month}-${selYear}.png`;
        link.href     = canvas.toDataURL('image/png');
        link.click();
      } catch(e) {
        console.error('Screenshot failed', e);
      } finally {
        btn.textContent = orig;
        btn.disabled    = false;
      }
    });
    main.querySelectorAll('.cal-cell[data-date]').forEach(cell => {
      cell.addEventListener('click', () => {
        const date      = cell.dataset.date;
        const dayTrades = currentMonthTrades.filter(t => t.date.slice(0,10) === date);
        showCalDayModal(date, dayTrades);
      });
    });
  }

  function showCalDayModal(dateStr, trades) {
    document.getElementById('calDayModal')?.remove();

    const d     = new Date(dateStr + 'T12:00:00');
    const title = d.toLocaleDateString('en-US', { weekday:'long', month:'long', day:'numeric', year:'numeric' });

    const totalPnL  = trades.reduce((s, t) => s + t.pnl, 0);
    const dayPnlCls = Math.abs(totalPnL) <= BE_THRESHOLD ? 'muted' : totalPnL > 0 ? 'pos' : 'neg';
    const sign      = totalPnL > 0 ? '+' : '';

    const modal = document.createElement('div');
    modal.id        = 'calDayModal';
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal cal-day-modal" role="dialog" aria-modal="true">
        <div class="modal-header">
          <h2 style="font-size:15px">${title}</h2>
          <button class="modal-close" id="calDayClose">✕</button>
        </div>
        <div class="modal-body" style="padding:0">
          <div class="cal-day-summary">
            <span>Day P&amp;L: <strong class="${dayPnlCls}">${sign}${fmtCurrency(totalPnL)}</strong></span>
            <span class="muted">${trades.length} trade${trades.length !== 1 ? 's' : ''}</span>
          </div>
          <div class="table-scroll">
            <table class="cal-day-table">
              <thead>
                <tr>
                  <th style="width:28px"></th>
                  <th>Time</th><th>Symbol</th><th>Side</th><th>Qty</th>
                  <th>Avg Entry</th><th>Avg Exit</th><th>Fees</th><th>Net P&amp;L</th>
                  <th title="Open journal">📓</th>
                </tr>
              </thead>
              <tbody>
                ${trades.map((t, i) => {
                  const pCls     = Math.abs(t.pnl) <= BE_THRESHOLD ? 'muted' : t.pnl > 0 ? 'pos' : 'neg';
                  const ps       = t.pnl > 0 ? '+' : '';
                  const j        = getJournal(t.id);
                  const hasNotes = j.good || j.bad || j.takeaway || j.setup || j.score;
                  const hasLegs  = t.legs && t.legs.length > 0;
                  const legsHTML = hasLegs ? `
                    <tr class="legs-row hidden" data-legs-for="${i}">
                      <td colspan="10" style="padding:0 0 0 28px; background:var(--bg)">
                        <table class="legs-table">
                          <thead>
                            <tr>
                              <th>Time</th><th>Action</th><th>Qty</th><th>Fill Price</th><th>Fees</th>
                            </tr>
                          </thead>
                          <tbody>
                            ${t.legs.map(l => `<tr>
                              <td class="muted">${l.time || '—'}</td>
                              <td class="${l.buySell === 'BUY' ? 'pos' : 'neg'} fw">${l.buySell}</td>
                              <td>${l.qty}</td>
                              <td class="fw">$${l.price.toFixed(2)}</td>
                              <td class="muted">${l.fees > 0 ? '(' + fmtCurrency(l.fees) + ')' : '—'}</td>
                            </tr>`).join('')}
                          </tbody>
                        </table>
                      </td>
                    </tr>` : '';
                  return `<tr class="cal-day-row" data-trade-idx="${i}" data-jid="${t.id}">
                    <td class="legs-toggle-cell">${hasLegs ? `<button class="legs-toggle" data-for="${i}" title="Show individual fills">▶</button>` : ''}</td>
                    <td class="muted">${t.openTime || '—'}</td>
                    <td class="sym-name fw">${t.symbol ? tickerLogo(t.symbol, 20) + ' ' + t.symbol : '—'}</td>
                    <td class="${t.side === 'long' ? 'pos' : 'neg'}">${(t.side || '—').toUpperCase()}</td>
                    <td>${t.qty ?? '—'}</td>
                    <td>${t.entryPrice != null ? '$' + t.entryPrice.toFixed(2) : '—'}</td>
                    <td>${t.exitPrice  != null ? '$' + t.exitPrice.toFixed(2)  : '—'}</td>
                    <td class="muted">${t.fees != null ? '(' + fmtCurrency(Math.abs(t.fees)) + ')' : '—'}</td>
                    <td class="${pCls} fw">${ps}${fmtCurrency(t.pnl)}</td>
                    <td class="cal-day-journal-btn">${hasNotes ? '📓' : '📝'}</td>
                  </tr>${legsHTML}`;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>`;

    document.body.appendChild(modal);
    modal.querySelector('#calDayClose').addEventListener('click', () => modal.remove());
    modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });

    // Legs expand/collapse toggles
    modal.querySelectorAll('.legs-toggle').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const legsRow = modal.querySelector(`.legs-row[data-legs-for="${btn.dataset.for}"]`);
        const open = legsRow.classList.toggle('hidden');
        btn.textContent = open ? '▶' : '▼';
      });
    });

    // Trade row clicks → open journal (exclude toggle and journal-btn cells)
    modal.querySelectorAll('.cal-day-row').forEach(row => {
      row.addEventListener('click', e => {
        if (e.target.closest('.legs-toggle-cell') || e.target.closest('.cal-day-journal-btn')) return;
        const trade = trades[+row.dataset.tradeIdx];
        if (trade) openJournal(trade);
      });
    });

    // Journal icon clicks
    modal.querySelectorAll('.cal-day-journal-btn').forEach(cell => {
      cell.addEventListener('click', e => {
        e.stopPropagation();
        const row   = cell.closest('.cal-day-row');
        const trade = trades[+row.dataset.tradeIdx];
        if (trade) openJournal(trade);
      });
    });
  }
}

function csc(label, value, cls) {
  return `<div class="cal-stat-cell"><div class="csc-label">${label}</div><div class="csc-value ${cls}">${value}</div></div>`;
}

// ─── Position Sizing Calculator ────────────────────────────────────────────
function renderPositionSizing() {
  const main = document.getElementById('main-content');

  main.innerHTML = `
<div class="calc-page">
  <div class="calc-two-col">

    <!-- SIZE CALCULATOR -->
    <div class="calc-section">
      <div class="calc-title">🧮 SIZE CALCULATOR</div>

      <div class="calc-field-row">
        <div class="calc-label">Total Risk ($)</div>
        <input id="scRisk" class="calc-manual-input blue-input" type="number" min="0" step="10" value="300" placeholder="e.g. 300">
        <div class="calc-chips">
          ${[100,200,300,500,750,1000].map(v=>`<button class="chip" data-target="scRisk" data-val="${v}">$${v}</button>`).join('')}
        </div>
      </div>

      <div class="calc-field-row">
        <div class="calc-label">Option Delta</div>
        <input id="scDelta" class="calc-manual-input green-input" type="number" min="0.01" max="1" step="0.05" value="0.5" placeholder="e.g. 0.5">
        <div class="calc-chips">
          ${[0.2,0.3,0.4,0.5,0.6,0.7].map(v=>`<button class="chip" data-target="scDelta" data-val="${v}">${v}</button>`).join('')}
        </div>
      </div>

      <div class="calc-field-row">
        <div class="calc-label">Stop Loss ($)</div>
        <input id="scSl" class="calc-manual-input white-input" type="number" min="0.01" step="0.05" value="0.6" placeholder="e.g. 0.6">
        <div class="calc-chips">
          ${[0.3,0.4,0.5,0.6,0.7,0.8,1.0].map(v=>`<button class="chip" data-target="scSl" data-val="${v}">${v}</button>`).join('')}
        </div>
      </div>

      <div class="calc-divider"></div>
      <div class="calc-result-row">
        <div class="calc-result-label">CONTRACTS</div>
        <div class="calc-result-big" id="scResult">—</div>
      </div>
    </div>

    <!-- ACTUAL RISK -->
    <div class="calc-section">
      <div class="calc-title">☁️ ACTUAL RISK</div>

      <div class="calc-field-row">
        <div class="calc-label">Entry Price ($)</div>
        <input id="arEntry" class="calc-manual-input" type="number" step="0.01" min="0" value="" placeholder="e.g. 2.50">
      </div>

      <div class="calc-field-row">
        <div class="calc-label">Stop Price ($)</div>
        <input id="arStop" class="calc-manual-input" type="number" step="0.01" min="0" value="" placeholder="e.g. 2.20">
      </div>

      <div class="calc-field-row">
        <div class="calc-label">Contracts</div>
        <input id="arCons" class="calc-manual-input" type="number" step="1" min="1" value="" placeholder="from Size Calc →">
        <div class="calc-chips">
          ${[1,2,3,5,8,10,15,20].map(v=>`<button class="chip" data-target="arCons" data-val="${v}">${v}</button>`).join('')}
        </div>
      </div>

      <div class="calc-divider"></div>
      <div class="ar-summary" id="arSummary">
        <span class="ar-sum-item">Risk: <strong id="arTotal">—</strong></span>
        <span class="ar-sum-item">Per contract: <strong id="arPerCon">—</strong></span>
      </div>

      <div class="target-row neg-target">
        <div class="target-label">STOP</div>
        <div class="target-val" id="ar0R">—</div>
      </div>
      <div class="target-row dim-target">
        <div class="target-label">0.5R</div>
        <div class="target-val" id="ar05R">—</div>
      </div>
      <div class="target-row green-target">
        <div class="target-label">1R</div>
        <div class="target-val" id="ar1R">—</div>
      </div>
      <div class="target-row green-target">
        <div class="target-label">1.5R</div>
        <div class="target-val" id="ar15R">—</div>
      </div>
      <div class="target-row green-target">
        <div class="target-label">2R</div>
        <div class="target-val" id="ar2R">—</div>
      </div>
      <div class="target-row green-target">
        <div class="target-label">3R</div>
        <div class="target-val" id="ar3R">—</div>
      </div>
    </div>
  </div>

  <!-- PRE-TRADE REFERENCE CARD -->
  <div class="calc-section ref-card-section">
    <div class="ref-card-header">
      <div class="calc-title" style="border:none;padding:0">📋 PRE-TRADE REFERENCE</div>
      <div class="ref-card-inputs">
        <input id="refTicker" class="ref-ticker-input" type="text" placeholder="Ticker (e.g. TSLA)" maxlength="10">
        <div class="ref-side-toggle">
          <button class="side-btn active" id="refLong">LONG</button>
          <button class="side-btn" id="refShort">SHORT</button>
        </div>
        <button class="btn-log-trade" id="logTradeBtn" title="Save this calculation to the trade plan log">＋ Log Trade</button>
      </div>
    </div>
    <div id="refCardBody" class="ref-card-body">
      <div class="ref-card-empty">Fill in Entry, Stop and Contracts above to generate your trade plan.</div>
    </div>
  </div>

  <!-- TRADE PLAN LOG -->
  <div class="calc-section plan-log-section" id="planLogSection">
    <div class="plan-log-header">
      <div class="calc-title" style="border:none;padding:0">🗒 TRADE PLAN LOG</div>
      <button class="btn-clear-log" id="clearPlanLog">Clear All</button>
    </div>
    <div id="planLogBody">
      <div class="ref-card-empty">No trades logged yet — fill in your calculation and click ＋ Log Trade.</div>
    </div>
  </div>
</div>`;

  let refSide = 'long';
  document.getElementById('refLong').addEventListener('click',  () => { refSide='long';  document.getElementById('refLong').classList.add('active'); document.getElementById('refShort').classList.remove('active'); updateRefCard(); });
  document.getElementById('refShort').addEventListener('click', () => { refSide='short'; document.getElementById('refShort').classList.add('active'); document.getElementById('refLong').classList.remove('active'); updateRefCard(); });
  document.getElementById('refTicker').addEventListener('input', updateRefCard);

  // Chip click — fill the target input and trigger update
  main.querySelectorAll('.chip').forEach(btn => {
    btn.addEventListener('click', () => {
      const el = document.getElementById(btn.dataset.target);
      if (el) { el.value = btn.dataset.val; el.dispatchEvent(new Event('input')); }
      // Highlight active chip in its group
      btn.closest('.calc-chips').querySelectorAll('.chip').forEach(c => c.classList.remove('chip-active'));
      btn.classList.add('chip-active');
    });
  });

  function updateSizeCalc() {
    const risk  = parseFloat(document.getElementById('scRisk').value);
    const delta = parseFloat(document.getElementById('scDelta').value);
    const sl    = parseFloat(document.getElementById('scSl').value);
    if (isNaN(risk) || isNaN(delta) || isNaN(sl) || delta <= 0 || sl <= 0) {
      document.getElementById('scResult').textContent = '—'; return;
    }
    const cons = Math.floor(risk / (delta * sl * 100)) || 0;
    document.getElementById('scResult').textContent = cons || '—';
    // Auto-push contracts to Actual Risk if it's empty or was auto-filled
    const arCons = document.getElementById('arCons');
    if (cons > 0 && (!arCons.value || arCons.dataset.autoFilled === 'true')) {
      arCons.value = cons;
      arCons.dataset.autoFilled = 'true';
      updateActualRisk();
    }
  }

  function updateActualRisk() {
    const entry    = parseFloat(document.getElementById('arEntry').value);
    const stop     = parseFloat(document.getElementById('arStop').value);
    const cons     = parseInt(document.getElementById('arCons').value);
    const stopEl   = document.getElementById('arStop');
    const summary  = document.getElementById('arSummary');

    const clear = () => {
      ['arTotal','arPerCon','ar0R','ar05R','ar1R','ar15R','ar2R','ar3R'].forEach(id => {
        const el = document.getElementById(id); if (el) el.innerHTML = '—';
      });
    };

    // Stop price must be below entry — show inline error if violated
    if (!isNaN(entry) && !isNaN(stop) && stop >= entry) {
      stopEl.classList.add('input-error');
      if (summary) summary.innerHTML =
        `<span class="ar-error">⚠ Stop price must be lower than entry price</span>`;
      clear(); updateRefCard(); return;
    }
    stopEl.classList.remove('input-error');

    if (isNaN(entry) || isNaN(stop) || isNaN(cons) || cons < 1) {
      if (summary) summary.innerHTML =
        `<span class="ar-sum-item">Risk: <strong id="arTotal">—</strong></span>
         <span class="ar-sum-item">Per contract: <strong id="arPerCon">—</strong></span>`;
      clear(); updateRefCard(); return;
    }

    const riskPerCon = (entry - stop) * 100;           // always positive now
    const totalRisk  = riskPerCon * cons;

    if (summary) summary.innerHTML =
      `<span class="ar-sum-item">Risk: <strong id="arTotal">${fmtCurrency(totalRisk)}</strong></span>
       <span class="ar-sum-item">Per contract: <strong id="arPerCon">${fmtCurrency(riskPerCon)}</strong></span>`;

    const fmt = (price, pnl) =>
      `$${price.toFixed(2)} <span class="${pnl>=0?'pos':'neg'}">(${pnl>=0?'+':''}${fmtCurrency(pnl)})</span>`;
    document.getElementById('ar0R').innerHTML  = fmt(stop,                          -totalRisk);
    document.getElementById('ar05R').innerHTML = fmt(entry + riskPerCon/100 * 0.5,  totalRisk * 0.5);
    document.getElementById('ar1R').innerHTML  = fmt(entry + riskPerCon/100 * 1.0,  totalRisk * 1.0);
    document.getElementById('ar15R').innerHTML = fmt(entry + riskPerCon/100 * 1.5,  totalRisk * 1.5);
    document.getElementById('ar2R').innerHTML  = fmt(entry + riskPerCon/100 * 2.0,  totalRisk * 2.0);
    document.getElementById('ar3R').innerHTML  = fmt(entry + riskPerCon/100 * 3.0,  totalRisk * 3.0);

    updateRefCard();
  }

  function updateRefCard() {
    const entry  = parseFloat(document.getElementById('arEntry').value);
    const stop   = parseFloat(document.getElementById('arStop').value);
    const cons   = parseInt(document.getElementById('arCons').value);
    const ticker = document.getElementById('refTicker').value.trim().toUpperCase() || '—';
    const body   = document.getElementById('refCardBody');

    // Block if stop ≥ entry (error state) or incomplete
    if (isNaN(entry) || isNaN(stop) || isNaN(cons) || cons < 1 || stop >= entry) {
      body.innerHTML = `<div class="ref-card-empty">Fill in Entry, Stop and Contracts above to generate your trade plan.</div>`;
      return;
    }

    const riskPerCon = Math.abs(entry - stop) * 100;
    const totalRisk  = riskPerCon * cons;
    const dir        = entry > stop ? 1 : -1;
    const posVal     = entry * cons * 100;

    const levels = [
      { label: 'STOP',  r: 0,   cls: 'ref-stop' },
      { label: '0.5R',  r: 0.5, cls: 'ref-half' },
      { label: '1R',    r: 1.0, cls: 'ref-1r'   },
      { label: '1.5R',  r: 1.5, cls: 'ref-2r'   },
      { label: '2R',    r: 2.0, cls: 'ref-2r'   },
      { label: '3R',    r: 3.0, cls: 'ref-3r'   },
    ];

    const rows = levels.map(({ label, r, cls }) => {
      const price = r === 0 ? stop : entry + dir * riskPerCon / 100 * r;
      const pnl   = r === 0 ? -totalRisk : totalRisk * r;
      const pnlCls = pnl >= 0 ? 'pos' : 'neg';
      return `<div class="ref-row ${cls}">
        <div class="ref-level">${label}</div>
        <div class="ref-price">$${price.toFixed(2)}</div>
        <div class="ref-pnl ${pnlCls}">${pnl>=0?'+':''}${fmtCurrency(pnl)}</div>
        <div class="ref-move muted">${pnl>=0?'+':''}$${Math.abs(price-entry).toFixed(2)} move</div>
      </div>`;
    }).join('');

    body.innerHTML = `
      <div class="ref-summary">
        <span><strong class="${refSide==='long'?'pos':'neg'}">${refSide.toUpperCase()}</strong> ${ticker}</span>
        <span>Entry <strong>$${entry.toFixed(2)}</strong></span>
        <span>Stop <strong>$${stop.toFixed(2)}</strong></span>
        <span><strong>${cons}</strong> contracts</span>
        <span>Position value <strong>${fmtCurrency(posVal)}</strong></span>
        <span>Max risk <strong class="neg">${fmtCurrency(-totalRisk)}</strong></span>
      </div>
      <div class="ref-levels-header">
        <span>LEVEL</span><span>OPTION PRICE</span><span>P&amp;L</span><span>MOVE</span>
      </div>
      ${rows}`;
  }

  ['scRisk','scDelta','scSl'].forEach(id => document.getElementById(id)?.addEventListener('input', updateSizeCalc));
  ['arEntry','arStop','arCons'].forEach(id => document.getElementById(id)?.addEventListener('input', () => {
    if (id === 'arCons') document.getElementById('arCons').dataset.autoFilled = 'false';
    updateActualRisk();
  }));

  // ── Trade plan log ────────────────────────────────────────────────────────
  function loadPlanLog()    { try { return JSON.parse(localStorage.getItem('trade_plan_log')) || []; } catch(e) { return []; } }
  function savePlanLog(log) { localStorage.setItem('trade_plan_log', JSON.stringify(log)); }

  function renderPlanLog() {
    const log  = loadPlanLog();
    const body = document.getElementById('planLogBody');
    if (!body) return;

    if (!log.length) {
      body.innerHTML = `<div class="ref-card-empty">No trades logged yet — fill in your calculation and click ＋ Log Trade.</div>`;
      return;
    }

    const totalRisk = log.reduce((s, t) => s + t.totalRisk, 0);

    body.innerHTML = `
      <div class="plan-log-table-wrap">
        <table class="plan-log-table">
          <thead>
            <tr>
              <th>Ticker</th><th>Side</th><th>Cons</th>
              <th>Entry</th><th>Stop</th><th>Max Risk</th>
              <th>1R Target</th><th>2R Target</th><th></th>
            </tr>
          </thead>
          <tbody>
            ${log.map((t, i) => {
              const hasPrice   = t.entry != null && t.stop != null;
              const dir        = hasPrice ? (t.entry > t.stop ? 1 : -1) : 1;
              const riskPerCon = hasPrice ? Math.abs(t.entry - t.stop) * 100 : 0;
              const t1r        = hasPrice ? t.entry + dir * riskPerCon / 100 * 1 : null;
              const t2r        = hasPrice ? t.entry + dir * riskPerCon / 100 * 2 : null;
              return `<tr class="plan-log-row">
                <td class="pl-ticker ${t.side === 'long' ? 'pos' : 'neg'}">${t.ticker || '—'}</td>
                <td class="${t.side === 'long' ? 'pos' : 'neg'} fw">${t.side.toUpperCase()}</td>
                <td class="fw">${t.cons}</td>
                <td>${hasPrice ? `$${t.entry.toFixed(2)}` : '<span class="muted">—</span>'}</td>
                <td>${hasPrice ? `$${t.stop.toFixed(2)}` : '<span class="muted">—</span>'}</td>
                <td class="neg fw">${fmtCurrency(-t.totalRisk)}</td>
                <td class="pos">${t1r !== null ? `$${t1r.toFixed(2)} <span class="muted">(+${fmtCurrency(t.totalRisk)})</span>` : '<span class="muted">—</span>'}</td>
                <td class="pos">${t2r !== null ? `$${t2r.toFixed(2)} <span class="muted">(+${fmtCurrency(t.totalRisk*2)})</span>` : '<span class="muted">—</span>'}</td>
                <td><button class="pl-remove" data-idx="${i}" title="Remove">✕</button></td>
              </tr>`;
            }).join('')}
          </tbody>
          <tfoot>
            <tr class="plan-log-total">
              <td colspan="5">COMBINED RISK (${log.length} trade${log.length!==1?'s':''})</td>
              <td class="neg fw">${fmtCurrency(-totalRisk)}</td>
              <td colspan="3"></td>
            </tr>
          </tfoot>
        </table>
      </div>`;

    // Remove row
    body.querySelectorAll('.pl-remove').forEach(btn => {
      btn.addEventListener('click', () => {
        const log2 = loadPlanLog();
        log2.splice(+btn.dataset.idx, 1);
        savePlanLog(log2);
        renderPlanLog();
      });
    });
  }

  document.getElementById('logTradeBtn')?.addEventListener('click', () => {
    // Primary source: Size Calculator
    const scRisk  = parseFloat(document.getElementById('scRisk').value);
    const scDelta = parseFloat(document.getElementById('scDelta').value);
    const scSl    = parseFloat(document.getElementById('scSl').value);
    const cons    = parseInt(document.getElementById('scResult').textContent);
    const ticker  = document.getElementById('refTicker').value.trim().toUpperCase();

    if (isNaN(scRisk) || isNaN(scDelta) || isNaN(scSl) || !cons || cons < 1) {
      showToast('Fill in Risk, Delta and Stop Loss in the Size Calculator first.', 'warn'); return;
    }

    // Optional: entry/stop from Actual Risk (only if both valid and stop < entry)
    const entry = parseFloat(document.getElementById('arEntry').value);
    const stop  = parseFloat(document.getElementById('arStop').value);
    const hasActual = !isNaN(entry) && !isNaN(stop) && entry > stop;

    const totalRisk = scRisk; // the max risk $ the size calc was built around
    const log = loadPlanLog();
    log.push({
      ticker, side: refSide, cons,
      scRisk, scDelta, scSl,
      entry:     hasActual ? entry : null,
      stop:      hasActual ? stop  : null,
      totalRisk, ts: Date.now()
    });
    savePlanLog(log);
    renderPlanLog();
    showToast(`${ticker || 'Trade'} logged — ${cons} contracts, max risk ${fmtCurrency(-totalRisk)}`, 'success');
  });

  document.getElementById('clearPlanLog')?.addEventListener('click', () => {
    if (!loadPlanLog().length) return;
    if (!confirm('Clear the trade plan log?')) return;
    savePlanLog([]);
    renderPlanLog();
  });

  updateSizeCalc();
  updateActualRisk();
  renderPlanLog();
}

// ─── Upload modal ──────────────────────────────────────────────────────────
function initUploadModal() {
  const modal    = document.getElementById('uploadModal');
  const openBtn  = document.getElementById('uploadBtn');
  const closeBtn = document.getElementById('modalClose');
  const area     = document.getElementById('uploadArea');
  const input    = document.getElementById('fileInput');
  const preview  = document.getElementById('uploadPreview');

  openBtn.addEventListener('click', () => modal.classList.remove('hidden'));
  closeBtn.addEventListener('click', closeUploadModal);
  modal.addEventListener('click', e => { if (e.target === modal) closeUploadModal(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeUploadModal(); });
  document.getElementById('browseBtn').addEventListener('click', () => input.click());
  document.getElementById('clearFile').addEventListener('click', () => {
    document.getElementById('saveToStore')?.remove();
    preview.classList.add('hidden');
    area.classList.remove('hidden');
    input.value = '';
  });
  area.addEventListener('dragover', e => { e.preventDefault(); area.classList.add('drag-over'); });
  area.addEventListener('dragleave', () => area.classList.remove('drag-over'));
  area.addEventListener('drop', e => { e.preventDefault(); area.classList.remove('drag-over'); if (e.dataTransfer.files[0]) processFile(e.dataTransfer.files[0]); });
  input.addEventListener('change', () => { if (input.files[0]) processFile(input.files[0]); });
}

function processFile(file) {
  const reader = new FileReader();
  reader.onload = e => {
    const trades = aggregateIBKR(e.target.result);
    showPreview(file.name, trades);
  };
  reader.readAsText(file);
}

function parseCSVLine(line) {
  const r=[]; let cur='', inQ=false;
  for (const ch of line) {
    if (ch==='"') { inQ=!inQ; continue; }
    if (ch===','&&!inQ) { r.push(cur.trim()); cur=''; continue; }
    cur+=ch;
  }
  r.push(cur.trim()); return r;
}

function aggregateIBKR(text) {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  if (lines.length < 2) return [];

  // ── Detect sectioned format (IBKR full Activity Statement) ─────────────────
  // Sectioned files have lines like: "Trades,Header,..." or "Orders,Header,..."
  const isSectioned = lines.some(l => /^(Trades|Orders),(Header|Data),/.test(l));

  let execHdr = [], execRows = [];
  let orderHdr = [], orderRows = [];

  if (isSectioned) {
    for (const line of lines) {
      const cols = parseCSVLine(line);
      if (cols[0] === 'Trades'  && cols[1] === 'Header') { execHdr   = cols.slice(2); continue; }
      if (cols[0] === 'Trades'  && cols[1] === 'Data')   { execRows.push(cols.slice(2)); continue; }
      if (cols[0] === 'Orders'  && cols[1] === 'Header') { orderHdr  = cols.slice(2); continue; }
      if (cols[0] === 'Orders'  && cols[1] === 'Data')   { orderRows.push(cols.slice(2)); continue; }
    }
    if (!execHdr.length) return [];
  } else {
    execHdr = parseCSVLine(lines[0]);
    for (let i = 1; i < lines.length; i++) {
      const cols = parseCSVLine(lines[i]);
      if (cols.length >= execHdr.length / 2) execRows.push(cols);
    }
  }

  // mk(hdr) returns a getter: (row, colName) => string value
  const mk = hdr => (row, col) => {
    const i = hdr.indexOf(col);
    return i < 0 ? '' : (row[i] ?? '').replace(/^"|"$/g, '').trim();
  };
  const getE = mk(execHdr);

  // ── Parse stop/limit sell orders → stopMap[symbol][YYYY-MM-DD] = price ──────
  // For long positions, the stop loss is a sell order at a lower limit price.
  // We take the lowest filled sell limit/stop order price per symbol per day.
  const stopMap = {};
  if (orderHdr.length && orderRows.length) {
    const getO = mk(orderHdr);
    for (const row of orderRows) {
      const status    = getO(row, 'Status').toUpperCase();
      const buySell   = getO(row, 'Buy/Sell').toUpperCase();
      const sym       = getO(row, 'Symbol');
      const orderType = getO(row, 'Order Type').toUpperCase();
      const rawDT     = getO(row, 'Date/Time');
      const limitP    = parseFloat(getO(row, 'Limit Price'));

      if (!['FILLED', 'FIL'].includes(status)) continue;
      if (buySell !== 'SELL') continue;
      if (!sym || isNaN(limitP) || limitP <= 0) continue;
      // Only stop or limit orders — ignore plain market orders
      if (orderType && !orderType.includes('STP') && !orderType.includes('LMT')) continue;

      // Normalise date to YYYY-MM-DD
      const d = rawDT.replace(/^(\d{4})-(\d{2})-(\d{2}).*/, '$1-$2-$3')
                     .replace(/^(\d{4})(\d{2})(\d{2}).*/, '$1-$2-$3').slice(0, 10);
      if (d.length !== 10) continue;
      if (!stopMap[sym]) stopMap[sym] = {};
      if (stopMap[sym][d] === undefined || limitP < stopMap[sym][d]) stopMap[sym][d] = limitP;
    }
  }

  // ── Group executions by symbol ─────────────────────────────────────────────
  const bySymbol = {};
  for (const row of execRows) {
    const sym = getE(row, 'Symbol'); if (!sym) continue;
    (bySymbol[sym] = bySymbol[sym] || []).push(row);
  }

  // ── Round-trip aggregation ─────────────────────────────────────────────────
  const trades = [];
  for (const [sym, rows] of Object.entries(bySymbol)) {
    rows.sort((a, b) => getE(a, 'Date/Time').localeCompare(getE(b, 'Date/Time')));
    const underlying = getE(rows[0], 'UnderlyingSymbol') || sym;
    const assetClass = getE(rows[0], 'AssetClass');
    const putCall    = getE(rows[0], 'Put/Call');
    const strike     = getE(rows[0], 'Strike');
    const expiry     = getE(rows[0], 'Expiry');

    let runQty=0, runCash=0, openDate=null, openDT=null, openTime=null, side=null, openDir=0;
    let openQty=0, openVal=0, closeQty=0, closeVal=0, totalFees=0;
    let legs = [];

    for (const row of rows) {
      const qty   = parseFloat(getE(row, 'Quantity'))   || 0;
      const price = parseFloat(getE(row, 'Price'))      || 0;
      const cash  = parseFloat(getE(row, 'NetCash'))    || 0;
      const comm  = Math.abs(parseFloat(getE(row, 'Commission')) || 0);
      const tax   = Math.abs(parseFloat(getE(row, 'Tax'))        || 0);
      const dt    = getE(row, 'Date/Time');

      if (runQty === 0 && qty !== 0) {
        openDate = getE(row, 'TradeDate');
        openDT   = dt;
        openDir  = Math.sign(qty);
        const tp = dt.split(';')[1] || '';
        openTime = tp.length >= 6 ? `${tp.slice(0,2)}:${tp.slice(2,4)}:${tp.slice(4,6)}` : tp;
        if (assetClass === 'OPT') {
          const isBuy = qty > 0, isCall = putCall === 'C';
          side = (isBuy && isCall) || (!isBuy && !isCall) ? 'long' : 'short';
        } else { side = qty > 0 ? 'long' : 'short'; }
      }

      // Collect individual fill leg
      const tp2 = dt.split(';')[1] || '';
      const legTime = tp2.length >= 6 ? `${tp2.slice(0,2)}:${tp2.slice(2,4)}:${tp2.slice(4,6)}` : tp2;
      legs.push({ time: legTime, qty: Math.abs(qty), buySell: qty > 0 ? 'BUY' : 'SELL', price, fees: +(comm+tax).toFixed(2) });

      totalFees += comm + tax;
      if (Math.sign(qty) === openDir) { openQty += Math.abs(qty); openVal += price * Math.abs(qty); }
      else                            { closeQty += Math.abs(qty); closeVal += price * Math.abs(qty); }

      runQty += qty; runCash += cash;

      if (Math.abs(runQty) < 0.001 && openDate) {
        const d          = openDate.replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3');
        const entryPrice = openQty  ? +(openVal  / openQty ).toFixed(4) : 0;
        const exitPrice  = closeQty ? +(closeVal / closeQty).toFixed(4) : 0;
        const desc       = assetClass === 'OPT'
          ? `${underlying} ${putCall} ${strike} (${expiry.slice(2)})` : sym;
        const id       = `${d}-${sym}-${(openDT || '').replace(/[^0-9]/g, '')}`;
        const stopLoss = stopMap[sym]?.[d] ?? null; // null if no order data found

        trades.push({ id, date:d, openTime:openTime||'', symbol:underlying, desc, side,
          qty:openQty, entryPrice, exitPrice, fees:+totalFees.toFixed(2),
          pnl:+runCash.toFixed(2), stopLoss, legs:[...legs] });

        runCash=0; openDate=null; openDT=null; openTime=null; side=null; openDir=0;
        openQty=0; openVal=0; closeQty=0; closeVal=0; totalFees=0; legs=[];
      }
    }
  }
  return trades.sort((a,b) => a.date.localeCompare(b.date) || a.openTime.localeCompare(b.openTime));
}

// Auto-save stop losses extracted from the IBKR file into journals (never overwrites manual entries)
function autoSaveStopLosses(trades) {
  for (const t of trades) {
    if (t.stopLoss != null) {
      const j = getJournal(t.id);
      if (!j.stopLoss) {
        j.stopLoss = String(t.stopLoss);
        saveJournal(t.id, j);
      }
    }
  }
}

// Merge new trades into store — skips duplicates by id, auto-saves stop losses
function mergeTradeStore(newTrades) {
  if (!tradeStore?.length) {
    saveTradeStore(newTrades);
    autoSaveStopLosses(newTrades);
    return { added: newTrades.length, total: newTrades.length };
  }
  const existingMap = new Map(tradeStore.map(t => [t.id, t]));
  const toAdd = [];
  for (const t of newTrades) {
    if (!existingMap.has(t.id)) {
      toAdd.push(t);
    } else if (!existingMap.get(t.id).legs && t.legs?.length) {
      // Backfill legs onto existing trade without overwriting anything else
      existingMap.get(t.id).legs = t.legs;
    }
  }
  const merged = [...existingMap.values(), ...toAdd]
    .sort((a,b) => a.date.localeCompare(b.date) || a.openTime.localeCompare(b.openTime));
  saveTradeStore(merged);
  if (toAdd.length) autoSaveStopLosses(toAdd);
  return { added: toAdd.length, total: merged.length };
}

function showPreview(filename, trades) {
  const area    = document.getElementById('uploadArea');
  const preview = document.getElementById('uploadPreview');
  if (!trades.length) {
    document.getElementById('previewFilename').textContent = filename;
    document.getElementById('previewCount').textContent    = 'No completed trades found';
    document.getElementById('previewTable').innerHTML      = `<p class="hint" style="padding:16px 0">Could not parse trades. Ensure this is an IBKR execution report CSV.</p>`;
    area.classList.add('hidden'); preview.classList.remove('hidden'); return;
  }

  const s = computeStats(trades);
  const statsHTML = `
    <div class="stats-grid" style="margin-bottom:16px;grid-template-columns:repeat(4,1fr)">
      ${sc('Total P&L',   fmtCurrency(s.totalPnL),  pnlCls(s.totalPnL))}
      ${sc('Trades',      s.total,                   '')}
      ${sc('Win Rate',    fmtPct(s.winRate),          wrCls(s.winRate))}
      ${sc('Wins / Losses', `${s.wins} / ${s.losses}`,'')}</div>`;

  const h   = ['Date','Symbol','Description','P&L','Result'];
  const tbl = `<div class="table-scroll" style="max-height:240px"><table class="data-table">
    <thead><tr>${h.map(hh=>`<th>${hh}</th>`).join('')}</tr></thead>
    <tbody>${trades.map(t=>`<tr>
      <td>${t.date}</td><td>${t.symbol}</td><td>${t.desc}</td>
      <td class="${pnlCls(t.pnl)}">${fmtCurrency(t.pnl)}</td>
      <td class="${t.pnl>BE_THRESHOLD?'pos':t.pnl<-BE_THRESHOLD?'neg':'be'}">${t.pnl>BE_THRESHOLD?'Win':t.pnl<-BE_THRESHOLD?'Loss':'BE'}</td>
    </tr>`).join('')}</tbody>
  </table></div>`;

  document.getElementById('previewFilename').textContent = filename;
  document.getElementById('previewCount').textContent    = `${trades.length} completed trades`;
  document.getElementById('previewTable').innerHTML      = statsHTML + tbl;

  // Merge button — always recreate so onclick captures fresh `trades` and label updates
  document.getElementById('saveToStore')?.remove();
  const newCount   = tradeStore?.length ? trades.filter(t=>!tradeStore.find(e=>e.id===t.id)).length : trades.length;
  const mergeLabel = tradeStore?.length
    ? `+ Add ${newCount} new trade${newCount!==1?'s':''} to dashboard`
    : `✓ Load ${trades.length} trade${trades.length!==1?'s':''} into dashboard`;
  const btn = document.createElement('button');
  btn.id = 'saveToStore'; btn.className = 'btn-primary'; btn.style.marginTop='12px';
  btn.textContent = mergeLabel;
  btn.onclick = () => {
    const { added } = mergeTradeStore(trades);
    closeUploadModal();
    sheetCache = {};
    navigate(currentTab);
    if (added === 0) alert('No new trades found — all trades in this file are already in the dashboard.');
  };
  document.getElementById('previewTable').after(btn);

  area.classList.add('hidden'); preview.classList.remove('hidden');
}

// ─── Stop Loss Import (TradeKong xlsx) ────────────────────────────────────
function initStopLossImport() {
  const btn   = document.getElementById('importSlBtn');
  const input = document.getElementById('slFileInput');
  if (!btn || !input) return;
  btn.addEventListener('click', () => input.click());
  input.addEventListener('change', () => {
    if (input.files[0]) {
      processTradeKongFile(input.files[0]);
      input.value = '';
    }
  });
}

async function processTradeKongFile(file) {
  if (!tradeStore?.length) {
    showToast('No trades loaded yet — upload your IBKR CSV first.', 'warn'); return;
  }
  if (typeof XLSX === 'undefined') {
    showToast('SheetJS not loaded yet — try again in a moment.', 'warn'); return;
  }

  const buf = await file.arrayBuffer();
  const wb  = XLSX.read(buf, { type: 'array', cellDates: false });

  // Find "Trade Log" sheet (case-insensitive)
  const sheetName = wb.SheetNames.find(n => /trade\s*log/i.test(n));
  if (!sheetName) {
    showToast('No "Trade Log" sheet found in this file.', 'error'); return;
  }

  const ws   = wb.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false });

  // Find the header row (first row where col 0 is "Date")
  const headerIdx = rows.findIndex(r => String(r[0]).trim().toLowerCase() === 'date');
  if (headerIdx < 0) {
    showToast('Could not find header row in Trade Log sheet.', 'error'); return;
  }

  const hdrs   = rows[headerIdx].map(h => String(h).toLowerCase().trim());
  const dateCol = hdrs.indexOf('date');
  const symCol  = hdrs.indexOf('symbol');
  const timeCol = hdrs.findIndex(h => /open\s*time/.test(h) || h === 'time');
  const slCol   = hdrs.findIndex(h => /stop\s*loss/.test(h));

  if (slCol < 0) {
    showToast('Could not find "Stop Loss" column in Trade Log sheet.', 'error'); return;
  }

  // Build lookup map: "YYYY-MM-DD|SYMBOL|HH:MM" → stopLoss
  const slMap = {};
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const r    = rows[i];
    const date = String(r[dateCol] || '').trim();
    const sym  = String(r[symCol]  || '').trim().toUpperCase();
    const sl   = parseFloat(r[slCol]);
    // Normalise time: pad single-digit hour, keep HH:MM
    let time   = String(timeCol >= 0 ? (r[timeCol] || '') : '').trim();
    time = time.replace(/^(\d):/, '0$1:').slice(0, 5);

    if (!date.match(/^\d{4}-\d{2}-\d{2}$/) || !sym || isNaN(sl) || sl <= 0) continue;
    slMap[`${date}|${sym}|${time}`] = sl;
  }

  if (!Object.keys(slMap).length) {
    showToast('No valid stop loss rows found in the file.', 'warn'); return;
  }

  // Match against tradeStore and write to journals
  let matched = 0, overwritten = 0, unmatched = 0;
  for (const t of tradeStore) {
    const key = `${t.date}|${t.symbol.toUpperCase()}|${t.openTime}`;
    const sl  = slMap[key];
    if (sl == null) { unmatched++; continue; }

    const j      = getJournal(t.id);
    const hadSL  = !!j.stopLoss;
    j.stopLoss   = String(sl);
    saveJournal(t.id, j);
    hadSL ? overwritten++ : matched++;
  }

  const total = matched + overwritten;
  const msg = `Stop losses imported: ${total} mapped`
    + (overwritten ? ` (${overwritten} updated)` : '')
    + (unmatched   ? ` · ${unmatched} trades unmatched` : '');
  showToast(msg, total > 0 ? 'success' : 'warn');

  sheetCache = {};
  navigate(currentTab);
}

// ─── Toast notification ────────────────────────────────────────────────────
function showToast(msg, type = 'success') {
  let el = document.getElementById('appToast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'appToast';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.className   = `toast toast-${type} toast-show`;
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('toast-show'), 4000);
}

// ─── Routing ───────────────────────────────────────────────────────────────
let currentTab = 'home';

function navigate(tabId) {
  if (calTooltip) { calTooltip.remove(); calTooltip = null; }
  document.querySelectorAll('.tab').forEach(t=>t.classList.toggle('active', t.dataset.tab===tabId));
  currentTab = tabId;
  window.location.hash = tabId;
  if (typeof window._syncMobileNav === 'function') window._syncMobileNav(tabId);
  switch (tabId) {
    case 'home':            return renderHome();
    case 'trade-log':       return renderTradeLog();
    case 'pnl-calendar':    return renderPnLCalendar();
    case 'position-sizing': return renderPositionSizing();
    case 'session-log':     return renderSessionLog();
  }
}

// ─── Shared HTML helpers ───────────────────────────────────────────────────
function loadingHTML() { return `<div class="loading"><div class="spinner"></div><p>Loading…</p></div>`; }
function errorHTML(msg) {
  return `<div class="error-state"><p>Could not load sheet data</p><p>${msg}</p><p class="hint">Share your Google Sheet as "Anyone with the link can view" and refresh.</p></div>`;
}

// ─── Trading Rules Reminder ────────────────────────────────────────────────
function initTradingRulesReminder() {
  const OPEN_MINS   = 21 * 60 + 30; // 21:30 SGT — rules popup
  const REVIEW_MINS = 22 * 60 + 30; // 22:30 SGT — review popup

  function getSGTInfo() {
    const sgt        = new Date(Date.now() + 8 * 60 * 60 * 1000);
    const totalMins  = sgt.getUTCHours() * 60 + sgt.getUTCMinutes();
    const sgtDateStr = sgt.toISOString().slice(0, 10);
    return { totalMins, sgtDateStr };
  }

  function checkAndShow() {
    const { totalMins, sgtDateStr } = getSGTInfo();

    // 9:30 PM — rules reminder (window: 21:30–22:29)
    if (totalMins >= OPEN_MINS && totalMins < REVIEW_MINS) {
      if (localStorage.getItem('trading_rules_shown') !== sgtDateStr) {
        showRulesModal(sgtDateStr, 'trading_rules_shown');
      }
    }

    // 10:30 PM — review (22:30+)
    if (totalMins >= REVIEW_MINS) {
      if (localStorage.getItem('trading_review_shown') !== sgtDateStr) {
        showReviewModal(sgtDateStr, 'trading_review_shown');
      }
    }
  }

  // Fire immediately on load (handles reload-after-trigger-time)
  checkAndShow();

  // Schedule a setTimeout to fire at exactly 9:30 PM if we're before it
  function schedulNext() {
    const { totalMins, sgtDateStr } = getSGTInfo();
    const msPerMin = 60 * 1000;

    if (totalMins < OPEN_MINS) {
      // Schedule rules popup
      const msUntil = (OPEN_MINS - totalMins) * msPerMin;
      setTimeout(() => { checkAndShow(); schedulNext(); }, msUntil);
    } else if (totalMins < REVIEW_MINS) {
      // Schedule review popup
      const msUntil = (REVIEW_MINS - totalMins) * msPerMin;
      setTimeout(() => { checkAndShow(); }, msUntil);
    }
    // After 22:30 nothing left to schedule today
  }

  schedulNext();
}

function showRulesModal(sgtDateStr, shownKey) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal rules-modal" role="dialog" aria-modal="true">
      <div class="modal-header">
        <div style="display:flex;align-items:center;gap:10px">
          <span style="font-size:22px">📋</span>
          <div>
            <div style="font-size:15px;font-weight:700">Trading Rules</div>
            <div style="font-size:11px;color:var(--muted);margin-top:2px">Good evening. Stick to the plan.</div>
          </div>
        </div>
        <button class="modal-close" id="rulesClose">✕</button>
      </div>
      <div class="modal-body" style="padding:0">
        <div class="rules-header-row">Close your broker when:</div>
        <div class="rules-list">
          <div class="rules-item">
            <span class="rules-num">1</span>
            <span>A clean <strong>&gt;1R W</strong> trade taken</span>
          </div>
          <div class="rules-item">
            <span class="rules-num">2</span>
            <span><strong>2 maximum</strong> clean trades taken <span class="rules-sub">(regardless of result)</span></span>
          </div>
          <div class="rules-item">
            <span class="rules-num">3</span>
            <span><strong>10:30 PM</strong> hits</span>
          </div>
          <div class="rules-item">
            <span class="rules-num">4</span>
            <span>Daily max loss of <strong>$600</strong> hit</span>
          </div>
          <div class="rules-item">
            <span class="rules-num">5</span>
            <span>Any <strong>rule is broken</strong></span>
          </div>
        </div>
        <div class="rules-footer">Whichever comes first</div>
        <div style="padding:16px 20px">
          <button class="btn-primary" id="rulesAck" style="width:100%;padding:11px;font-size:14px;border-radius:8px">
            I understand — let's trade
          </button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  const close = () => { localStorage.setItem(shownKey, sgtDateStr); overlay.remove(); };
  overlay.querySelector('#rulesClose').addEventListener('click', close);
  overlay.querySelector('#rulesAck').addEventListener('click', close);
  overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
}

function showReviewModal(sgtDateStr, reviewKey) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal rules-modal" role="dialog" aria-modal="true">
      <div class="modal-header">
        <div style="display:flex;align-items:center;gap:10px">
          <span style="font-size:22px">🔍</span>
          <div>
            <div style="font-size:15px;font-weight:700">End of Session</div>
            <div style="font-size:11px;color:var(--muted);margin-top:2px">10:30 PM — broker should be closed.</div>
          </div>
        </div>
        <button class="modal-close" id="reviewClose">✕</button>
      </div>
      <div class="modal-body" style="padding:0">
        <div class="rules-header-row">Did you follow your rules today?</div>
        <div class="rules-list">
          <label class="rules-check-item">
            <input type="checkbox" class="rules-chk" id="chk1">
            <span>Closed after a clean <strong>&gt;1R W</strong> or max 2 trades</span>
          </label>
          <label class="rules-check-item">
            <input type="checkbox" class="rules-chk" id="chk2">
            <span>Did not exceed <strong>$600</strong> daily max loss</span>
          </label>
          <label class="rules-check-item">
            <input type="checkbox" class="rules-chk" id="chk3">
            <span>Closed broker at or before <strong>10:30 PM</strong></span>
          </label>
          <label class="rules-check-item">
            <input type="checkbox" class="rules-chk" id="chk4">
            <span>No rules were broken</span>
          </label>
        </div>
        <div style="padding:16px 20px;display:flex;flex-direction:column;gap:10px">
          <button class="btn-primary" id="reviewYes" style="width:100%;padding:11px;font-size:14px;border-radius:8px">
            ✅ Yes — good session
          </button>
          <button class="btn-secondary" id="reviewNo" style="width:100%;padding:11px;font-size:14px;border-radius:8px;text-align:center">
            ❌ No — note it in your journal
          </button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  function saveAndClose(result) {
    // Collect checkbox states
    const checks = [
      overlay.querySelector('#chk1')?.checked || false,
      overlay.querySelector('#chk2')?.checked || false,
      overlay.querySelector('#chk3')?.checked || false,
      overlay.querySelector('#chk4')?.checked || false,
    ];
    // Save to session log
    const logs = JSON.parse(localStorage.getItem('session_logs') || '[]');
    // Replace existing entry for same date if any
    const idx = logs.findIndex(l => l.date === sgtDateStr);
    const entry = { date: sgtDateStr, ts: new Date().toISOString(), result, checks };
    if (idx >= 0) logs[idx] = entry; else logs.push(entry);
    localStorage.setItem('session_logs', JSON.stringify(logs));
    localStorage.setItem(reviewKey, sgtDateStr);
    overlay.remove();
  }

  overlay.querySelector('#reviewClose').addEventListener('click', () => saveAndClose('skipped'));
  overlay.querySelector('#reviewYes').addEventListener('click', () => saveAndClose('yes'));
  overlay.querySelector('#reviewNo').addEventListener('click', () => {
    saveAndClose('no');
    showToast('Open your journal and log what went wrong.', 'warn');
  });
  overlay.addEventListener('click', e => { if (e.target === overlay) saveAndClose('skipped'); });
}

// ─── Session Log ───────────────────────────────────────────────────────────
const SESSION_CHECKS = [
  'Closed after clean >1R W or max 2 trades',
  'Did not exceed $600 daily max loss',
  'Closed broker at or before 10:30 PM',
  'No rules were broken',
];

function loadSessionLogs() {
  return JSON.parse(localStorage.getItem('session_logs') || '[]')
    .sort((a, b) => b.date.localeCompare(a.date));
}

function renderSessionLog() {
  const main = document.getElementById('main-content');
  main.innerHTML = '';
  const logs = loadSessionLogs();

  // ── Stats ────────────────────────────────────────────────────────────────
  const total   = logs.length;
  const yesLogs = logs.filter(l => l.result === 'yes');
  const compPct = total ? Math.round(yesLogs.length / total * 100) : 0;

  // Current streak (consecutive 'yes' from most recent)
  let streak = 0;
  for (const l of logs) {
    if (l.result === 'yes') streak++; else break;
  }
  // Longest streak
  let longest = 0, cur = 0;
  [...logs].reverse().forEach(l => {
    if (l.result === 'yes') { cur++; longest = Math.max(longest, cur); } else cur = 0;
  });

  // Per-check compliance
  const checkTotals = [0,0,0,0], checkYes = [0,0,0,0];
  logs.forEach(l => {
    if (!l.checks) return;
    l.checks.forEach((v, i) => { checkTotals[i]++; if (v) checkYes[i]++; });
  });

  main.innerHTML = `
    <div class="sl-page">
      <div class="page-title">Session Log</div>

      <div class="stats-row" style="grid-template-columns:repeat(4,1fr);margin-bottom:16px">
        <div class="stat-cell">
          <div class="sc-label">Current Streak</div>
          <div class="sc-value ${streak >= 3 ? 'pos' : streak === 0 ? 'neg' : ''}">${streak} 🔥</div>
        </div>
        <div class="stat-cell">
          <div class="sc-label">Longest Streak</div>
          <div class="sc-value">${longest}</div>
        </div>
        <div class="stat-cell">
          <div class="sc-label">Rule Compliance</div>
          <div class="sc-value ${compPct >= 80 ? 'pos' : compPct < 50 ? 'neg' : ''}">${compPct}%</div>
        </div>
        <div class="stat-cell">
          <div class="sc-label">Sessions Logged</div>
          <div class="sc-value">${total}</div>
        </div>
      </div>

      ${total ? `
      <div class="sl-two-col">

        <div class="perf-card">
          <div class="card-title">Per-Rule Compliance</div>
          <div class="sl-rule-bars">
            ${SESSION_CHECKS.map((label, i) => {
              const pct = checkTotals[i] ? Math.round(checkYes[i] / checkTotals[i] * 100) : 0;
              const cls = pct >= 80 ? 'pos' : pct < 50 ? 'neg' : 'be';
              return `
              <div class="sl-rule-row">
                <div class="sl-rule-label">${label}</div>
                <div class="sl-rule-bar-wrap">
                  <div class="sl-rule-bar ${cls}" style="width:${pct}%"></div>
                </div>
                <div class="sl-rule-pct ${cls}">${pct}%</div>
              </div>`;
            }).join('')}
          </div>
        </div>

        <div class="perf-card">
          <div class="card-title">Session History</div>
          <div class="table-scroll" style="max-height:420px">
            <table class="sym-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Result</th>
                  <th style="text-align:center" title="${SESSION_CHECKS[0]}">R1</th>
                  <th style="text-align:center" title="${SESSION_CHECKS[1]}">R2</th>
                  <th style="text-align:center" title="${SESSION_CHECKS[2]}">R3</th>
                  <th style="text-align:center" title="${SESSION_CHECKS[3]}">R4</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                ${logs.map(l => {
                  const d = new Date(l.date + 'T12:00:00');
                  const dateStr = d.toLocaleDateString('en-US', { weekday:'short', month:'short', day:'numeric', year:'numeric' });
                  const badge = l.result === 'yes'
                    ? `<span class="sl-badge sl-badge-yes">✅ Good</span>`
                    : l.result === 'no'
                    ? `<span class="sl-badge sl-badge-no">❌ Broke rules</span>`
                    : `<span class="sl-badge sl-badge-skip">— Skipped</span>`;
                  const checks = (l.checks || [false,false,false,false]).map(v =>
                    `<td style="text-align:center">${v ? '<span class="pos">✓</span>' : '<span style="color:var(--border)">·</span>'}</td>`
                  ).join('');
                  return `<tr data-date="${l.date}">
                    <td style="white-space:nowrap;font-size:12px">${dateStr}</td>
                    <td>${badge}</td>
                    ${checks}
                    <td style="white-space:nowrap">
                      <button class="sl-edit-btn" data-date="${l.date}" title="Edit">✏️</button>
                      <button class="sl-del-btn"  data-date="${l.date}" title="Delete">✕</button>
                    </td>
                  </tr>
                  <tr class="sl-edit-row hidden" data-edit-date="${l.date}">
                    <td colspan="7">
                      <div class="sl-edit-form">
                        <div class="sl-edit-fields">
                          <div class="sl-edit-field">
                            <label class="sl-edit-lbl">Date</label>
                            <input class="jinput sl-edit-date" type="date" value="${l.date}">
                          </div>
                          <div class="sl-edit-field">
                            <label class="sl-edit-lbl">Result</label>
                            <select class="jinput sl-edit-result">
                              <option value="yes"  ${l.result==='yes'  ?'selected':''}>✅ Good session</option>
                              <option value="no"   ${l.result==='no'   ?'selected':''}>❌ Broke rules</option>
                              <option value="skip" ${l.result==='skip' ?'selected':''}>— Skipped</option>
                            </select>
                          </div>
                          <div class="sl-edit-field sl-edit-checks">
                            <label class="sl-edit-lbl">Rules Followed</label>
                            <div class="sl-checks-grid">
                              ${SESSION_CHECKS.map((label, i) => `
                              <label class="sl-check-label">
                                <input type="checkbox" class="sl-check-input" data-idx="${i}" ${(l.checks||[])[i]?'checked':''}>
                                <span>${label}</span>
                              </label>`).join('')}
                            </div>
                          </div>
                        </div>
                        <div class="sl-edit-actions">
                          <button class="btn-secondary sl-edit-cancel" data-date="${l.date}">Cancel</button>
                          <button class="btn-primary  sl-edit-save"   data-date="${l.date}">Save</button>
                        </div>
                      </div>
                    </td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>

      </div>
      ` : `<div class="empty-state"><p>No sessions logged yet.</p><p class="hint">Complete the 10:30 PM end-of-session checklist to start tracking.</p></div>`}
    </div>
  `;

  // ── Delete ──────────────────────────────────────────────────────────────
  main.querySelectorAll('.sl-del-btn').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const date    = btn.dataset.date;
      const updated = loadSessionLogs().filter(l => l.date !== date);
      localStorage.setItem('session_logs', JSON.stringify(updated));
      renderSessionLog();
    });
  });

  // ── Edit toggle ──────────────────────────────────────────────────────────
  main.querySelectorAll('.sl-edit-btn').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const date    = btn.dataset.date;
      const editRow = main.querySelector(`.sl-edit-row[data-edit-date="${date}"]`);
      if (!editRow) return;
      const isOpen  = !editRow.classList.contains('hidden');
      // Close all open edit rows first
      main.querySelectorAll('.sl-edit-row').forEach(r => r.classList.add('hidden'));
      main.querySelectorAll('.sl-edit-btn').forEach(b => b.classList.remove('sl-edit-btn-active'));
      if (!isOpen) {
        editRow.classList.remove('hidden');
        btn.classList.add('sl-edit-btn-active');
      }
    });
  });

  // ── Cancel ───────────────────────────────────────────────────────────────
  main.querySelectorAll('.sl-edit-cancel').forEach(btn => {
    btn.addEventListener('click', () => {
      main.querySelectorAll('.sl-edit-row').forEach(r => r.classList.add('hidden'));
      main.querySelectorAll('.sl-edit-btn').forEach(b => b.classList.remove('sl-edit-btn-active'));
    });
  });

  // ── Save ─────────────────────────────────────────────────────────────────
  main.querySelectorAll('.sl-edit-save').forEach(btn => {
    btn.addEventListener('click', () => {
      const oldDate  = btn.dataset.date;
      const form     = btn.closest('.sl-edit-form');
      const newDate  = form.querySelector('.sl-edit-date').value;
      const result   = form.querySelector('.sl-edit-result').value;
      const checks   = [...form.querySelectorAll('.sl-check-input')].map(i => i.checked);
      const logs     = loadSessionLogs();
      const idx      = logs.findIndex(l => l.date === oldDate);
      if (idx === -1) return;
      logs[idx] = { date: newDate, result, checks };
      // Re-sort so newest stays first
      logs.sort((a, b) => b.date.localeCompare(a.date));
      localStorage.setItem('session_logs', JSON.stringify(logs));
      renderSessionLog();
    });
  });
}

// ─── Dev helpers (console-accessible) ─────────────────────────────────────
window._testRules  = () => showRulesModal ('__test__', '__rules_test__');
window._testReview = () => showReviewModal('__test__', '__review_test__');

// ─── Init ──────────────────────────────────────────────────────────────────
document.querySelectorAll('.tab').forEach(btn => btn.addEventListener('click', () => navigate(btn.dataset.tab)));

// ─── Hamburger menu ────────────────────────────────────────────────────────
(function initHamburger() {
  const btn    = document.getElementById('hamburgerBtn');
  const drawer = document.getElementById('mobileNavDrawer');
  const label  = document.getElementById('mobileActiveTab');
  if (!btn || !drawer) return;

  function closeDrawer() {
    drawer.classList.remove('open');
    btn.classList.remove('open');
    btn.setAttribute('aria-expanded', 'false');
  }

  btn.addEventListener('click', e => {
    e.stopPropagation();
    const isOpen = drawer.classList.toggle('open');
    btn.classList.toggle('open', isOpen);
    btn.setAttribute('aria-expanded', isOpen);
  });

  // Close when a nav item is picked
  drawer.querySelectorAll('.mobile-nav-item').forEach(item => {
    item.addEventListener('click', closeDrawer);
  });

  // Close on outside tap
  document.addEventListener('click', e => {
    if (!drawer.contains(e.target) && e.target !== btn) closeDrawer();
  });

  // Keep mobile drawer active state in sync with navigate()
  window._syncMobileNav = function(tabId) {
    drawer.querySelectorAll('.mobile-nav-item').forEach(item => {
      item.classList.toggle('active', item.dataset.tab === tabId);
    });
  };
})();
document.getElementById('clearDataBtn')?.addEventListener('click', clearAllData);
document.getElementById('promptUploadBtn')?.addEventListener('click', () => document.getElementById('uploadBtn').click());
document.addEventListener('click', e => {
  if (e.target.id === 'promptUploadBtn') document.getElementById('uploadBtn').click();
});

(async () => {
  await _pullFromServer();       // sync from file → localStorage before first render
  initAllSetups();               // seed setups on first run
  loadStoredTrades();
  initUploadModal();
  initJournal();
  initStopLossImport();
  initTradingRulesReminder();
  const initialTab = window.location.hash.slice(1) || 'home';
  navigate(['home','trade-log','pnl-calendar','position-sizing','session-log'].includes(initialTab) ? initialTab : 'home');
})();
