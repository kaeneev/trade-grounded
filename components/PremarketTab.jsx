// ── PREMARKET PREP TAB ───────────────────────────────────────────────────────

const SENTIMENTS  = ['Bullish','Cautiously Bullish','Neutral','Cautiously Bearish','Bearish'];
const STRUCTURES  = ['Bullish','Bearish','Neutral','Consolidation','Trending Up','Trending Down'];

const SENT_STYLE = {
  'Bullish':            { bg:'rgba(52,168,100,0.18)',  border:'rgba(52,168,100,0.55)',  text:'rgb(80,200,130)'  },
  'Cautiously Bullish': { bg:'rgba(190,125,30,0.18)',  border:'rgba(190,125,30,0.55)',  text:'rgb(220,155,60)'  },
  'Neutral':            { bg:'rgba(90,95,115,0.18)',   border:'rgba(90,95,115,0.50)',   text:'rgb(130,140,160)' },
  'Cautiously Bearish': { bg:'rgba(150,65,180,0.18)',  border:'rgba(150,65,180,0.55)',  text:'rgb(185,100,215)' },
  'Bearish':            { bg:'rgba(210,65,65,0.18)',   border:'rgba(210,65,65,0.55)',   text:'rgb(235,100,80)'  },
};

// ── Prep Card (per-ticker detail) ─────────────────────────────────────────────
function PrepCard({ prep, tradedTrades, C, onChange, onDelete }) {
  const { useState } = React;
  const [expanded, setExpanded] = useState(true);
  const sc = SENT_STYLE[prep.sentiment] || {};
  const tradedPnl = tradedTrades.reduce((s, t) => s + t.pnl, 0);

  const inp = (extra) => ({
    background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 3,
    color: C.text, padding: '5px 8px', fontSize: 12, outline: 'none',
    fontFamily: 'Barlow', boxSizing: 'border-box', width: '100%', ...extra,
  });

  return (
    <div style={{ borderBottom: `1px solid ${C.border}` }}>
      {/* Collapsible header */}
      <div onClick={() => setExpanded(v => !v)}
        style={{ display:'flex', alignItems:'center', gap:10, padding:'10px 16px',
          cursor:'pointer', background: expanded ? C.surface2 : 'transparent',
          transition:'background 0.1s' }}>
        <window.TickerLogo symbol={prep.symbol} size={26} />
        <span style={{ fontWeight:800, fontSize:13, color:C.text, flex:1 }}>{prep.symbol}</span>
        {prep.sentiment && (
          <span style={{ fontSize:10, fontWeight:700, padding:'2px 8px', borderRadius:3,
            background:sc.bg, color:sc.text, border:`1px solid ${sc.border}`,
            whiteSpace:'nowrap', flexShrink:0 }}>{prep.sentiment}</span>
        )}
        {tradedTrades.length > 0 && (
          <span style={{ fontSize:10, fontWeight:700, flexShrink:0,
            color: tradedPnl >= 0 ? 'rgb(80,200,130)' : 'rgb(235,100,80)',
            background: C.bg, border: `1px solid ${C.border}`, borderRadius:3, padding:'2px 7px' }}>
            ✓ {tradedPnl >= 0 ? '+' : ''}${Math.round(tradedPnl)}
          </span>
        )}
        <span style={{ fontSize:10, color:C.muted, marginLeft:2, flexShrink:0 }}>{expanded ? '▲' : '▼'}</span>
      </div>

      {expanded && (
        <div style={{ padding:'14px 16px', display:'flex', flexDirection:'column', gap:12 }}>

          {/* Sentiment picker */}
          <div>
            <div style={{ fontSize:10, fontWeight:700, textTransform:'uppercase',
              letterSpacing:'0.08em', color:C.muted, marginBottom:6 }}>Sentiment</div>
            <div style={{ display:'flex', flexWrap:'wrap', gap:5 }}>
              {SENTIMENTS.map(s => {
                const ssc = SENT_STYLE[s];
                const active = prep.sentiment === s;
                return (
                  <button key={s} onClick={() => onChange('sentiment', active ? '' : s)} style={{
                    background: active ? ssc.bg : 'transparent',
                    border: `1px solid ${active ? ssc.border : C.border}`,
                    color: active ? ssc.text : C.muted,
                    padding:'4px 10px', borderRadius:3, fontSize:11,
                    fontWeight: active ? 700 : 400, cursor:'pointer', fontFamily:'Barlow',
                    transition:'all 0.1s',
                  }}>{s}</button>
                );
              })}
            </div>
          </div>

          {/* Structure selectors */}
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:8 }}>
            {[['structure1D','1D'],['structure1H','1H'],['structure15m','15m']].map(([field, label]) => (
              <div key={field}>
                <div style={{ fontSize:10, fontWeight:700, textTransform:'uppercase',
                  letterSpacing:'0.06em', color:C.muted, marginBottom:4 }}>{label} Structure</div>
                <select value={prep[field] || ''} onChange={e => onChange(field, e.target.value)}
                  style={{ ...inp(), padding:'5px 6px', cursor:'pointer',
                    color: prep[field] ? C.text : C.muted }}>
                  <option value="">—</option>
                  {STRUCTURES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            ))}
          </div>

          {/* Avg SL + Contracts */}
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8 }}>
            <div>
              <div style={{ fontSize:10, fontWeight:700, textTransform:'uppercase',
                letterSpacing:'0.06em', color:C.muted, marginBottom:4 }}>Avg Stop Loss ($)</div>
              <input type="number" step="0.01" value={prep.avgStopLoss || ''}
                onChange={e => onChange('avgStopLoss', e.target.value)}
                placeholder="e.g. 0.30" style={inp()} />
            </div>
            <div>
              <div style={{ fontSize:10, fontWeight:700, textTransform:'uppercase',
                letterSpacing:'0.06em', color:C.muted, marginBottom:4 }}>Avg Contracts</div>
              <input type="number" step="1" value={prep.avgContracts || ''}
                onChange={e => onChange('avgContracts', e.target.value)}
                placeholder="e.g. 5" style={inp()} />
            </div>
          </div>

          {/* Gameplan */}
          <div>
            <div style={{ fontSize:10, fontWeight:700, textTransform:'uppercase',
              letterSpacing:'0.06em', color:C.muted, marginBottom:4 }}>Gameplan</div>
            <textarea rows={3} value={prep.gameplan || ''}
              onChange={e => onChange('gameplan', e.target.value)}
              placeholder="What's the plan for this ticker today…"
              style={{ ...inp(), resize:'vertical', lineHeight:1.6, padding:'7px 10px' }} />
          </div>

          {/* Trades taken section */}
          {tradedTrades.length > 0 && (
            <div style={{ background:C.bg, borderRadius:3, border:`1px solid ${C.border}`, overflow:'hidden' }}>
              <div style={{ padding:'6px 12px', borderBottom:`1px solid ${C.border}`,
                fontSize:10, fontWeight:700, textTransform:'uppercase',
                letterSpacing:'0.08em', color:'#5ABCCC' }}>Trades Taken</div>
              {tradedTrades.map(t => {
                const isWin = t.pnl > BE_THRESHOLD, isLoss = t.pnl < -BE_THRESHOLD;
                return (
                  <div key={t.id} style={{ display:'flex', alignItems:'center',
                    justifyContent:'space-between', padding:'7px 12px',
                    borderBottom:`1px solid ${C.border}`, fontSize:12 }}>
                    <div style={{ display:'flex', alignItems:'center', gap:8, minWidth:0 }}>
                      <span style={{ color:C.muted, flexShrink:0 }}>{(t.openTime||'').slice(0,5)}</span>
                      <span style={{ color:C.text, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{t.desc}</span>
                    </div>
                    <div style={{ display:'flex', alignItems:'center', gap:8, flexShrink:0 }}>
                      <span style={{ color:C.muted, fontSize:11 }}>{t.qty}× {t.side.toUpperCase()}</span>
                      <span style={{ fontWeight:700, color: isWin?'rgb(80,200,130)':isLoss?'rgb(235,100,80)':C.muted }}>
                        {t.pnl >= 0 ? '+' : ''}${t.pnl.toFixed(0)}
                      </span>
                    </div>
                  </div>
                );
              })}
              <div style={{ padding:'6px 12px', display:'flex', justifyContent:'space-between', fontSize:11, fontWeight:700 }}>
                <span style={{ color:C.muted }}>Day total for {prep.symbol}</span>
                <span style={{ color: tradedPnl >= 0 ? 'rgb(80,200,130)' : 'rgb(235,100,80)' }}>
                  {tradedPnl >= 0 ? '+' : ''}${tradedPnl.toFixed(0)}
                </span>
              </div>
            </div>
          )}

          {/* Remove button */}
          <div style={{ display:'flex', justifyContent:'flex-end' }}>
            <button onClick={onDelete}
              style={{ background:'none', border:`1px solid ${C.border}`, color:C.muted,
                padding:'4px 12px', borderRadius:3, fontSize:11, cursor:'pointer', fontFamily:'Barlow' }}>
              Remove
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Notion CSV parser ─────────────────────────────────────────────────────────
function parseNotionCSV(text) {
  // Normalise line endings
  const lines = text.trim().replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  if (lines.length < 2) return [];

  // RFC-4180 CSV row parser (handles quoted fields with embedded commas/newlines)
  const parseRow = (line) => {
    const cols = [];
    let cur = '', inQuote = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuote && line[i+1] === '"') { cur += '"'; i++; } // escaped quote
        else { inQuote = !inQuote; }
      } else if (ch === ',' && !inQuote) {
        cols.push(cur); cur = '';
      } else {
        cur += ch;
      }
    }
    cols.push(cur);
    return cols;
  };

  const headers = parseRow(lines[0]).map(h => h.trim());
  const results = [];

  // Non-ticker page names to skip
  const SKIP = /review|analysis|monthly|weekly|pre-market|post-market|gameplan/i;

  // Extract ticker: "SPY | ES" → "SPY", "QQQ | NQ" → "QQQ"
  const extractTicker = (name) => {
    const raw = name.split('|')[0].trim();         // take part before "|"
    const tok = raw.split(/\s+/)[0].toUpperCase(); // first word
    return tok;
  };

  // Only accept 2–6 uppercase letter tickers
  const isTicker = (s) => /^[A-Z]{1,6}$/.test(s);

  for (let i = 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    const vals = parseRow(lines[i]);
    const row = {};
    headers.forEach((h, idx) => { row[h] = (vals[idx] || '').trim(); });

    const rawName = row['Name'] || row['name'] || '';
    if (!rawName || SKIP.test(rawName)) continue;

    const symbol = extractTicker(rawName);
    if (!isTicker(symbol)) continue;

    // Parse date: "September 2, 2025" or "2026-04-29"
    // Use local date components to avoid UTC midnight timezone shift
    let date = '';
    const raw = row['Date'] || row['date'] || '';
    if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
      date = raw.slice(0, 10);
    } else if (raw) {
      const d = new Date(raw);
      if (!isNaN(d)) {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        date = `${y}-${m}-${day}`;
      }
    }
    if (!date) continue;

    results.push({
      date,
      symbol,
      structure1D:  row['1D Structure']  || '',
      structure1H:  row['1H Structure']  || '',
      structure15m: row['15m Structure'] || '',
      sentiment:    row['Sentiment']     || '',
      avgStopLoss:  row['Avg Stop Loss'] || '',
      avgContracts: row['Avg No. of Cons'] || row['Avg No. of Contracts'] || '',
      gameplan:     row['Gameplan']      || '',
    });
  }
  return results;
}

// ── Main Premarket Tab ────────────────────────────────────────────────────────
function PremarketTab({ trades }) {
  const { useState, useEffect, useRef } = React;
  const C = getC();
  const importInputRef = useRef();

  const [preps, setPreps] = useState(() => {
    try { return JSON.parse(localStorage.getItem('premarket_preps') || '{}'); } catch { return {}; }
  });
  const [importResult, setImportResult] = useState(null); // { added, skipped }
  const [viewDate, setViewDate] = useState(() => {
    try {
      const s = localStorage.getItem('premarket_view_date');
      return s ? new Date(s) : new Date();
    } catch { return new Date(); }
  });
  const [selectedDate, setSelectedDate] = useState(null);
  const [newTicker, setNewTicker]       = useState('');

  useEffect(() => {
    localStorage.setItem('premarket_view_date', viewDate.toISOString());
  }, [viewDate]);

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') setSelectedDate(null); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const savePreps = (next) => {
    setPreps(next);
    localStorage.setItem('premarket_preps', JSON.stringify(next));
  };

  const updatePrep = (key, field, val) => savePreps({ ...preps, [key]: { ...preps[key], [field]: val } });
  const deletePrep = (key) => { const next = { ...preps }; delete next[key]; savePreps(next); };

  const handleImportCSV = (e, replaceAll = false) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const rows = parseNotionCSV(ev.target.result);
      let added = 0, skipped = 0;
      const next = replaceAll ? {} : { ...preps };
      rows.forEach(prep => {
        const key = `${prep.date}|${prep.symbol}`;
        if (!replaceAll && next[key]) { skipped++; return; }
        next[key] = prep;
        added++;
      });
      savePreps(next);
      setImportResult({ added, skipped, replaced: replaceAll });
      e.target.value = '';
      if (added > 0) {
        const first = rows[0];
        if (first) setViewDate(new Date(first.date + 'T12:00:00'));
      }
    };
    reader.readAsText(file);
  };

  const addTicker = () => {
    const sym = newTicker.trim().toUpperCase();
    if (!sym || !selectedDate) return;
    const key = `${selectedDate}|${sym}`;
    if (!preps[key]) {
      savePreps({
        ...preps,
        [key]: { date:selectedDate, symbol:sym, structure1D:'', structure1H:'',
          structure15m:'', sentiment:'', avgStopLoss:'', avgContracts:'', gameplan:'' },
      });
    }
    setNewTicker('');
  };

  // Calendar math
  const year  = viewDate.getFullYear();
  const month = viewDate.getMonth();
  const today = new Date().toISOString().slice(0, 10);
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  // 5-column Mon–Fri grid — skip weekends entirely
  const firstDow = (new Date(year, month, 1).getDay() + 6) % 7; // 0=Mon … 6=Sun
  const padCount = firstDow < 5 ? firstDow : 0; // nulls before first weekday

  const cells = [];
  for (let i = 0; i < padCount; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) {
    const dow = (new Date(year, month, d).getDay() + 6) % 7;
    if (dow < 5) cells.push(new Date(year, month, d).toISOString().slice(0, 10));
  }

  const getDatePreps  = (date) => Object.values(preps).filter(p => p.date === date).sort((a,b)=>a.symbol.localeCompare(b.symbol));
  const getDateTrades = (date) => trades.filter(t => t.date === date);

  const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const DAYS_HDR = ['Mon','Tue','Wed','Thu','Fri'];

  const selectedPreps  = selectedDate ? getDatePreps(selectedDate)  : [];
  const selectedTrades = selectedDate ? getDateTrades(selectedDate) : [];
  const selectedDayPnl = selectedTrades.reduce((s,t)=>s+t.pnl, 0);

  return (
    <div style={{ display:'flex', height:'100%', overflow:'hidden', background:C.bg }}>

      {/* ── CALENDAR ─────────────────────────────────────────────────────── */}
      <div style={{ flex:1, display:'flex', flexDirection:'column', overflow:'hidden', minWidth:0 }}>

        {/* Month nav */}
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between',
          padding:'11px 20px', borderBottom:`1px solid ${C.border}`, flexShrink:0, background:C.surface }}>
          <div style={{ display:'flex', alignItems:'center', gap:10 }}>
            <button onClick={() => setViewDate(new Date(year, month-1, 1))}
              style={{ background:'none', border:`1px solid ${C.border}`, color:C.text,
                borderRadius:3, width:28, height:28, cursor:'pointer', fontSize:15,
                display:'flex', alignItems:'center', justifyContent:'center' }}>‹</button>
            <span style={{ fontSize:14, fontWeight:800, letterSpacing:'0.04em',
              color:C.text, minWidth:155, textAlign:'center' }}>{MONTHS[month]} {year}</span>
            <button onClick={() => setViewDate(new Date(year, month+1, 1))}
              style={{ background:'none', border:`1px solid ${C.border}`, color:C.text,
                borderRadius:3, width:28, height:28, cursor:'pointer', fontSize:15,
                display:'flex', alignItems:'center', justifyContent:'center' }}>›</button>
          </div>
          <div style={{ display:'flex', alignItems:'center', gap:10 }}>
            {importResult && (
              <span style={{ fontSize:11, color:C.muted }}>
                {importResult.replaced ? 'Replaced with ' : 'Imported '}
                <strong style={{ color:'rgb(80,200,130)' }}>{importResult.added}</strong> preps
                {importResult.skipped > 0 && `, ${importResult.skipped} skipped`}
              </span>
            )}
            <input ref={importInputRef} type="file" accept=".csv" style={{ display:'none' }}
              onChange={e => handleImportCSV(e, importInputRef._replace)} />
            <button onClick={() => { importInputRef._replace = false; setImportResult(null); importInputRef.current.click(); }}
              style={{ background:'none', border:`1px solid ${C.border}`, color:C.muted,
                fontSize:11, fontWeight:600, padding:'4px 12px', borderRadius:3,
                cursor:'pointer', fontFamily:'Barlow', flexShrink:0 }}>
              ↑ Import CSV
            </button>
            <button onClick={() => { importInputRef._replace = true; setImportResult(null); importInputRef.current.click(); }}
              style={{ background:'none', border:`1px solid ${C.border}`, color:'rgb(235,100,80)',
                fontSize:11, fontWeight:600, padding:'4px 12px', borderRadius:3,
                cursor:'pointer', fontFamily:'Barlow', flexShrink:0 }}
              title="Clear all existing preps and replace with CSV">
              ↺ Replace all
            </button>
          </div>
        </div>

        {/* Day-of-week headers */}
        <div style={{ display:'grid', gridTemplateColumns:'repeat(5,1fr)',
          borderBottom:`1px solid ${C.border}`, background:C.surface, flexShrink:0 }}>
          {DAYS_HDR.map(d => (
            <div key={d} style={{ padding:'6px 0', textAlign:'center', fontSize:10,
              fontWeight:700, textTransform:'uppercase', letterSpacing:'0.08em', color:C.muted }}>{d}</div>
          ))}
        </div>

        {/* Grid */}
        <div style={{ flex:1, overflowY:'auto', minHeight:0, display:'grid',
          gridTemplateColumns:'repeat(5,1fr)', gridAutoRows:'170px', background:C.border, gap:1 }}>
          {cells.map((date, i) => {
            if (!date) return <div key={`e-${i}`} style={{ background:C.bg }} />;

            const dPreps  = getDatePreps(date);
            const dTrades = getDateTrades(date);
            const dayPnl  = dTrades.reduce((s,t)=>s+t.pnl, 0);
            const isToday    = date === today;
            const isSelected = date === selectedDate;
            const dow = new Date(date+'T12:00:00').getDay();
            const isWeekend  = dow === 0 || dow === 6;

            const MAX_VISIBLE = 4;
            const visiblePreps = dPreps.slice(0, MAX_VISIBLE);
            const extraCount   = dPreps.length - MAX_VISIBLE;

            return (
              <div key={date} onClick={() => setSelectedDate(isSelected ? null : date)}
                style={{
                  background: isSelected ? C.surface2 : C.bg,
                  cursor:'pointer', padding:'8px 10px',
                  display:'flex', flexDirection:'column', gap:3,
                  overflow:'hidden',
                  outline: isSelected ? '2px solid #5ABCCC' : isToday ? `2px solid ${C.muted}` : 'none',
                  outlineOffset:-2, transition:'background 0.1s',
                }}
                onMouseEnter={e => { if (!isSelected) e.currentTarget.style.background = C.surface; }}
                onMouseLeave={e => { if (!isSelected) e.currentTarget.style.background = isSelected ? C.surface2 : C.bg; }}>

                {/* Date + P&L */}
                <div style={{ display:'flex', justifyContent:'space-between', alignItems:'baseline', marginBottom:2, flexShrink:0 }}>
                  <span style={{ fontSize:12, fontWeight:700,
                    color: isToday ? '#5ABCCC' : C.muted }}>
                    {parseInt(date.slice(-2))}
                  </span>
                  {dTrades.length > 0 && (
                    <span style={{ fontSize:13, fontWeight:800, letterSpacing:'-0.02em',
                      color: dayPnl>=0?'rgb(80,200,130)':'rgb(235,100,80)' }}>
                      {dayPnl>=0?'+':'-'}${Math.abs(Math.round(dayPnl)) >= 1000
                        ? (Math.abs(Math.round(dayPnl))/1000).toFixed(1)+'k'
                        : Math.abs(Math.round(dayPnl))}
                    </span>
                  )}
                </div>

                {/* Ticker cards */}
                {visiblePreps.map(prep => {
                  const sc = SENT_STYLE[prep.sentiment] || SENT_STYLE['Neutral'];
                  const traded = dTrades.some(t => t.symbol === prep.symbol);
                  return (
                    <div key={prep.symbol} style={{
                      background:sc.bg, border:`1px solid ${sc.border}`,
                      borderRadius:3, padding:'3px 7px', flexShrink:0,
                      display:'flex', alignItems:'center', gap:6, minWidth:0 }}>
                      <window.TickerLogo symbol={prep.symbol} size={14} />
                      <span style={{ fontSize:12, fontWeight:700, color:sc.text,
                        overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', flex:1,
                        letterSpacing:'0.02em' }}>{prep.symbol}</span>
                      {traded && <span style={{ fontSize:10, color:'#5ABCCC', fontWeight:700, flexShrink:0 }}>✓</span>}
                    </div>
                  );
                })}
                {extraCount > 0 && (
                  <div style={{ fontSize:10, color:'#5ABCCC', fontWeight:600,
                    paddingLeft:2, flexShrink:0, marginTop:1 }}>
                    +{extraCount} more
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* ── DAY MODAL ────────────────────────────────────────────────────── */}
      {selectedDate && (
        <div onClick={e => { if (e.target === e.currentTarget) setSelectedDate(null); }}
          style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.72)', zIndex:800,
            display:'flex', alignItems:'center', justifyContent:'center', padding:24 }}>

          <div style={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:6,
            width:'100%', maxWidth:680, maxHeight:'88vh', display:'flex', flexDirection:'column',
            overflow:'hidden', boxShadow:'0 12px 48px rgba(0,0,0,0.6)' }}>

            {/* Modal header */}
            <div style={{ padding:'16px 20px', borderBottom:`1px solid ${C.border}`,
              flexShrink:0, display:'flex', alignItems:'center', justifyContent:'space-between' }}>
              <div style={{ display:'flex', alignItems:'center', gap:16 }}>
                <span style={{ fontSize:16, fontWeight:800, color:C.text }}>
                  {new Date(selectedDate+'T12:00:00').toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'})}
                </span>
                {selectedTrades.length > 0 && (
                  <span style={{ fontSize:12, color:C.muted }}>
                    {selectedTrades.length} trade{selectedTrades.length>1?'s':''} ·
                    <strong style={{ marginLeft:4,
                      color: selectedDayPnl>=0?'rgb(80,200,130)':'rgb(235,100,80)' }}>
                      {selectedDayPnl>=0?'+':''}${selectedDayPnl.toFixed(0)}
                    </strong>
                  </span>
                )}
              </div>
              <button onClick={() => setSelectedDate(null)}
                style={{ background:'none', border:'none', color:C.muted, fontSize:20,
                  cursor:'pointer', padding:'2px 8px', lineHeight:1, borderRadius:2 }}>✕</button>
            </div>

            {/* Add ticker row */}
            <div style={{ padding:'12px 20px', borderBottom:`1px solid ${C.border}`,
              flexShrink:0, display:'flex', gap:8 }}>
              <input value={newTicker} onChange={e => setNewTicker(e.target.value.toUpperCase())}
                onKeyDown={e => e.key==='Enter' && addTicker()}
                placeholder="Add ticker (e.g. TSLA)" maxLength={8}
                style={{ flex:1, background:C.surface2, border:`1px solid ${C.border}`,
                  borderRadius:3, color:C.text, padding:'7px 12px', fontSize:13, outline:'none',
                  fontFamily:'Barlow', textTransform:'uppercase' }} />
              <button onClick={addTicker}
                style={{ background:'#5ABCCC', border:'none', color:C.surface, padding:'7px 20px',
                  borderRadius:3, fontSize:12, fontWeight:700, cursor:'pointer', fontFamily:'Barlow' }}>
                + Add
              </button>
            </div>

            {/* Prep list */}
            <div style={{ flex:1, overflowY:'auto' }}>
              {selectedPreps.length === 0 ? (
                <div style={{ padding:40, textAlign:'center', color:C.dim, fontSize:13, lineHeight:2 }}>
                  No preps for this day yet.<br />Add a ticker above to get started.
                </div>
              ) : (
                selectedPreps.map(prep => {
                  const key = `${prep.date}|${prep.symbol}`;
                  const tradedTrades = selectedTrades.filter(t => t.symbol === prep.symbol);
                  return (
                    <PrepCard key={key} prep={prep} tradedTrades={tradedTrades} C={C}
                      onChange={(field, val) => updatePrep(key, field, val)}
                      onDelete={() => deletePrep(key)} />
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Expose for CalendarDayModal sync
window.getPremarketPreps = (date) => {
  try {
    const all = JSON.parse(localStorage.getItem('premarket_preps') || '{}');
    return Object.values(all).filter(p => p.date === date);
  } catch { return []; }
};
