// ── PREMARKET PREP TAB — Notion-inspired, dashboard-native ────────────────

function PremarketTab({ trades }) {
  const { useState, useEffect, useRef, useMemo } = React;
  const C = window.C;
  const PM = window.PM;
  const today = PM.iso(new Date());

  // Persisted state
  const [preps, setPreps] = useState(() => window.PM_STORE.load());
  const [view, setView] = useState(() => localStorage.getItem('premarket_view_mode') || 'month');
  const [anchor, setAnchor] = useState(() => {
    try {
      const s = localStorage.getItem('premarket_view_date');
      return s ? new Date(s) : new Date();
    } catch { return new Date(); }
  });

  // Re-read from localStorage when KV pull completes
  useEffect(() => {
    const onSync = () => setPreps(window.PM_STORE.load());
    window.addEventListener('dashboard:synced', onSync);
    return () => window.removeEventListener('dashboard:synced', onSync);
  }, []);

  // Modal state
  const [openTicker, setOpenTicker] = useState(null); // { date, symbol }
  const [importResult, setImportResult] = useState(null);
  const importInputRef = useRef();
  const replaceModeRef = useRef(false);

  useEffect(() => {
    localStorage.setItem('premarket_view_mode', view);
    // When switching to day view, snap weekend anchors to nearest weekday
    if (view === 'today') {
      const dow = (anchor.getDay() + 6) % 7; // Mon=0…Fri=4, Sat=5, Sun=6
      if (dow >= 5) {
        const f = new Date(anchor);
        f.setDate(anchor.getDate() + (dow === 5 ? -1 : 1)); // Sat→Fri, Sun→Mon
        setAnchor(f);
      }
    }
  }, [view]);
  useEffect(() => { localStorage.setItem('premarket_view_date', anchor.toISOString()); }, [anchor]);

  const savePreps = (next) => {
    setPreps(next);
    window.PM_STORE.save(next);
  };

  const updatePrep = (date, symbol, field, val) => {
    const key = window.PM_STORE.key(date, symbol);
    savePreps({ ...preps, [key]: { ...preps[key], [field]: val } });
  };

  const deletePrep = (date, symbol) => {
    const key = window.PM_STORE.key(date, symbol);
    const next = { ...preps };
    delete next[key];
    savePreps(next);
    setOpenTicker(null);
  };

  // Add a ticker (used by + buttons in cells)
  const [addingFor, setAddingFor] = useState(null); // {date}
  const [newTicker, setNewTicker] = useState('');
  const addTicker = (date, symbol) => {
    const sym = (symbol || '').trim().toUpperCase();
    if (!sym || !date) return;
    const key = window.PM_STORE.key(date, sym);
    if (!preps[key]) {
      savePreps({
        ...preps,
        [key]: {
          date, symbol: sym,
          structure1D:'', structure1H:'', structure15m:'',
          sentiment:'', gameplan:'', keyLevels:'',
        },
      });
    }
    setAddingFor(null);
    setNewTicker('');
    // Open the new ticker for editing
    setOpenTicker({ date, symbol: sym });
  };

  // Import CSV
  const handleImportCSV = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const replaceAll = replaceModeRef.current;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const rows = window.parseNotionCSV(ev.target.result);
      let added = 0, skipped = 0;
      const next = replaceAll ? {} : { ...preps };
      rows.forEach(prep => {
        const key = window.PM_STORE.key(prep.date, prep.symbol);
        if (!replaceAll && next[key]) { skipped++; return; }
        next[key] = prep;
        added++;
      });
      savePreps(next);
      setImportResult({ added, skipped, replaced: replaceAll });
      setTimeout(() => setImportResult(null), 5000);
      e.target.value = '';
      if (added > 0 && rows[0]) setAnchor(PM.fromISO(rows[0].date));
    };
    reader.readAsText(file);
  };

  // Snap a date to the nearest weekday (Mon–Fri).
  // Sat → previous Fri; Sun → next Mon.
  const snapWeekday = (d) => {
    const dow = (d.getDay() + 6) % 7; // Mon=0 … Fri=4, Sat=5, Sun=6
    if (dow === 5) { const f = new Date(d); f.setDate(d.getDate() - 1); return f; } // Sat→Fri
    if (dow === 6) { const f = new Date(d); f.setDate(d.getDate() + 1); return f; } // Sun→Mon
    return d;
  };

  // Date nav
  const goToday = () => {
    const d = new Date();
    setAnchor(view === 'today' ? snapWeekday(d) : d);
  };
  const stepBy = (delta) => {
    const d = new Date(anchor);
    if (view === 'month') {
      d.setMonth(d.getMonth() + delta);
    } else if (view === 'week') {
      d.setDate(d.getDate() + delta * 7);
    } else {
      // Day view — step one day at a time, skipping weekends
      do { d.setDate(d.getDate() + delta); }
      while ((d.getDay() + 6) % 7 >= 5); // skip Sat (5) and Sun (6)
    }
    setAnchor(d);
  };

  // Hot keys: t = today, ←/→ navigate
  useEffect(() => {
    const onKey = (e) => {
      if (openTicker) return; // modal handles its own keys
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
      if (e.key === 't' || e.key === 'T') goToday();
      else if (e.key === 'ArrowLeft') stepBy(-1);
      else if (e.key === 'ArrowRight') stepBy(1);
      else if (e.key === '1') setView('month');
      else if (e.key === '2') setView('week');
      else if (e.key === '3') setView('today');
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  // Adjacent ticker navigation in modal
  const dayTickers = openTicker
    ? Object.values(preps).filter(p => p.date === openTicker.date)
        .map(p => p.symbol).sort()
    : [];
  const tIdx = openTicker ? dayTickers.indexOf(openTicker.symbol) : -1;
  const onPrev = tIdx > 0 ? () => setOpenTicker({ ...openTicker, symbol: dayTickers[tIdx-1] }) : null;
  const onNext = tIdx >= 0 && tIdx < dayTickers.length-1
    ? () => setOpenTicker({ ...openTicker, symbol: dayTickers[tIdx+1] }) : null;

  // Header label
  const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const headerLabel = (() => {
    if (view === 'month') return `${MONTHS[anchor.getMonth()]} ${anchor.getFullYear()}`;
    if (view === 'week') {
      const cells = PM.weekCells(anchor);
      const a = PM.fromISO(cells[0]), b = PM.fromISO(cells[4]);
      const sameMonth = a.getMonth() === b.getMonth();
      return sameMonth
        ? `${MONTHS[a.getMonth()].slice(0,3)} ${a.getDate()}–${b.getDate()}, ${a.getFullYear()}`
        : `${MONTHS[a.getMonth()].slice(0,3)} ${a.getDate()} – ${MONTHS[b.getMonth()].slice(0,3)} ${b.getDate()}`;
    }
    return anchor.toLocaleDateString('en-US', { weekday:'short', month:'short', day:'numeric', year:'numeric' });
  })();

  // Stats range: either tied to current calendar view or a custom date range
  const [statsMode, setStatsMode] = useState('view'); // 'view' | 'custom'
  const [statsFrom, setStatsFrom] = useState('');
  const [statsTo,   setStatsTo]   = useState('');

  // Stats: planning coverage on current view's range
  const rangeISO = useMemo(() => {
    if (view === 'month') return PM.monthCells(anchor.getFullYear(), anchor.getMonth()).filter(Boolean);
    if (view === 'week')  return PM.weekCells(anchor);
    return [PM.iso(anchor)];
  }, [view, anchor]);

  const statsRangeISO = useMemo(() => {
    if (statsMode !== 'custom') return rangeISO;
    if (!statsFrom && !statsTo) return rangeISO;
    const result = [];
    const start = statsFrom ? new Date(statsFrom + 'T00:00:00') : new Date(rangeISO[0] + 'T00:00:00');
    const end   = statsTo   ? new Date(statsTo   + 'T00:00:00') : new Date();
    const d = new Date(start);
    while (d <= end) {
      const y = d.getFullYear(), m = String(d.getMonth()+1).padStart(2,'0'), day = String(d.getDate()).padStart(2,'0');
      result.push(`${y}-${m}-${day}`);
      d.setDate(d.getDate() + 1);
    }
    return result;
  }, [statsMode, statsFrom, statsTo, rangeISO]);

  const stats = useMemo(() => {
    const days = new Set(statsRangeISO);
    const tradedDays = new Set(trades.filter(t => days.has(t.date)).map(t => t.date));
    const planned = Object.values(preps).filter(p => days.has(p.date));
    const plannedSyms = new Set(planned.map(p => p.symbol+'|'+p.date));
    const tradedInRange = trades.filter(t => days.has(t.date));
    const hits = tradedInRange.filter(t => plannedSyms.has(t.symbol+'|'+t.date));
    const offPlan = tradedInRange.filter(t => !plannedSyms.has(t.symbol+'|'+t.date));
    return {
      planned: planned.length,
      tradedDays: tradedDays.size,
      hitRate: tradedInRange.length ? (hits.length / tradedInRange.length) * 100 : 0,
      offPlan: offPlan.length,
    };
  }, [preps, trades, statsRangeISO]);

  return (
    <div style={{ display:'flex', flexDirection:'column', height:'100%', background: C.bg, overflow:'hidden' }}>

      {/* Top toolbar */}
      <div style={{
        display:'flex', alignItems:'center', justifyContent:'space-between',
        padding:'10px 20px', borderBottom:`1px solid ${C.border}`, background: C.surface,
        flexShrink: 0, gap: 12, flexWrap: 'wrap',
      }}>
        {/* Date nav cluster */}
        <div style={{ display:'flex', alignItems:'center', gap: 8 }}>
          <button onClick={goToday} style={pillBtn(C)}>Today</button>
          <div style={{ display:'flex', gap: 1 }}>
            <button onClick={()=>stepBy(-1)} style={iconBtn(C, 'left')}>‹</button>
            <button onClick={()=>stepBy(1)}  style={iconBtn(C, 'right')}>›</button>
          </div>
          <span style={{
            fontSize: 14, fontWeight: 700, color: C.text, letterSpacing: '0.01em',
            minWidth: 200, marginLeft: 4,
          }}>{headerLabel}</span>
        </div>

        {/* Stats strip */}
        <div style={{ display:'flex', gap: 12, alignItems:'center', fontSize: 11, color: C.muted, flexWrap:'wrap' }}>
          <Stat label="Planned" value={stats.planned} />
          <Stat label="Traded days" value={stats.tradedDays} />
          <Stat label="Hit rate" value={`${stats.hitRate.toFixed(0)}%`}
            tone={stats.hitRate >= 70 ? 'pos' : stats.hitRate >= 40 ? 'mid' : 'neg'} />
          {stats.offPlan > 0 && (
            <Stat label="Off-plan trades" value={stats.offPlan} tone="warn" />
          )}
          <div style={{ display:'flex', alignItems:'center', gap: 6, marginLeft: 4 }}>
            <button onClick={() => setStatsMode(statsMode === 'custom' ? 'view' : 'custom')} style={{
              background: statsMode === 'custom' ? 'oklch(58% 0.13 200 / 0.15)' : 'transparent',
              border: `1px solid ${statsMode === 'custom' ? '#5ABCCC' : C.border}`,
              color: statsMode === 'custom' ? '#5ABCCC' : C.muted,
              padding: '2px 9px', borderRadius: 20, fontSize: 10, fontWeight: 600,
              cursor: 'pointer', fontFamily: 'inherit',
            }}>Custom range</button>
            {statsMode === 'custom' && (
              <>
                <input type="date" value={statsFrom} onChange={e => setStatsFrom(e.target.value)}
                  style={{ background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 20,
                    color: C.text, fontSize: 10, padding: '2px 8px', outline: 'none',
                    fontFamily: 'inherit', colorScheme: 'dark' }} />
                <span style={{ color: C.muted }}>–</span>
                <input type="date" value={statsTo} onChange={e => setStatsTo(e.target.value)}
                  style={{ background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 20,
                    color: C.text, fontSize: 10, padding: '2px 8px', outline: 'none',
                    fontFamily: 'inherit', colorScheme: 'dark' }} />
              </>
            )}
          </div>
        </div>

        {/* View switcher + import */}
        <div style={{ display:'flex', alignItems:'center', gap: 8 }}>
          <div style={{
            display:'flex', background: C.bg, border: `1px solid ${C.border}`,
            borderRadius: 4, padding: 2,
          }}>
            {[['month','Month'],['week','Week'],['today','Day']].map(([k, l]) => (
              <button key={k} onClick={()=>setView(k)} style={{
                background: view===k ? C.surface2 : 'transparent', border:'none',
                color: view===k ? C.text : C.muted,
                padding:'4px 12px', borderRadius: 3, fontSize: 11, fontWeight: 600,
                cursor:'pointer', fontFamily:'inherit',
              }}>{l}</button>
            ))}
          </div>
          <input ref={importInputRef} type="file" accept=".csv" style={{display:'none'}}
            onChange={handleImportCSV} />
          <button onClick={()=>{ replaceModeRef.current=false; importInputRef.current.click(); }}
            style={pillBtn(C)} title="Import Notion CSV (additive)">↑ Import</button>
          <button onClick={()=>{
            if (confirm('Replace ALL preps with the imported CSV? This cannot be undone.')) {
              replaceModeRef.current = true;
              importInputRef.current.click();
            }
          }} style={{ ...pillBtn(C), color: 'oklch(75% 0.14 25)' }} title="Replace all preps">↺</button>
        </div>
      </div>

      {/* Import result toast */}
      {importResult && (
        <div style={{
          padding:'7px 20px', background: 'oklch(28% 0.10 175 / 0.3)',
          borderBottom:`1px solid oklch(55% 0.13 175 / 0.4)`,
          fontSize: 12, color: 'oklch(82% 0.14 175)', flexShrink: 0,
        }}>
          {importResult.replaced ? 'Replaced with ' : 'Imported '}
          <strong>{importResult.added}</strong> preps
          {importResult.skipped > 0 && ` · ${importResult.skipped} duplicates skipped`}
        </div>
      )}

      {/* Active view */}
      {view === 'month' && (
        <window.MonthView
          year={anchor.getFullYear()} month={anchor.getMonth()}
          preps={preps} trades={trades} today={today}
          onOpenTicker={(date, symbol) => setOpenTicker({ date, symbol })}
          onAddTicker={(date) => setAddingFor({ date })}
          onOpenDay={(date) => { setAnchor(PM.fromISO(date)); setView('today'); }}
        />
      )}
      {view === 'week' && (
        <window.WeekView
          anchorDate={anchor} preps={preps} trades={trades} today={today}
          onOpenTicker={(date, symbol) => setOpenTicker({ date, symbol })}
          onAddTicker={(date) => setAddingFor({ date })}
        />
      )}
      {view === 'today' && (
        <window.TodayView
          date={PM.iso(anchor)} preps={preps} trades={trades}
          onOpenTicker={(date, symbol) => setOpenTicker({ date, symbol })}
          onAddTicker={(date, sym) => sym ? addTicker(date, sym) : setAddingFor({ date })}
          onChangeDate={(d) => setAnchor(PM.fromISO(d))}
          onSavePreps={savePreps}
          onToggleTopWatch={(date, symbol) => updatePrep(date, symbol, 'topWatch', !preps[window.PM_STORE.key(date, symbol)]?.topWatch)}
        />
      )}

      {/* Add ticker mini-modal */}
      {addingFor && (
        <div onClick={(e)=>{ if (e.target===e.currentTarget) setAddingFor(null); }} style={{
          position:'fixed', inset:0, background:'rgba(0,0,0,0.6)', zIndex:850,
          display:'flex', alignItems:'center', justifyContent:'center',
        }}>
          <div style={{
            background: C.surface, border:`1px solid ${C.border}`, borderRadius: 6,
            padding: 18, width: 360, boxShadow:'0 12px 48px rgba(0,0,0,0.6)',
          }}>
            <div style={{ fontSize: 11, color: C.muted, fontWeight: 600, marginBottom: 4, textTransform:'uppercase', letterSpacing:'0.08em' }}>
              {PM.fromISO(addingFor.date).toLocaleDateString('en-US',{weekday:'long', month:'long', day:'numeric'})}
            </div>
            <div style={{ fontSize: 14, fontWeight: 700, color: C.text, marginBottom: 12 }}>
              Add ticker prep
            </div>
            <input autoFocus value={newTicker}
              onChange={e=>setNewTicker(e.target.value.toUpperCase())}
              onKeyDown={e => {
                if (e.key === 'Enter') addTicker(addingFor.date, newTicker);
                if (e.key === 'Escape') setAddingFor(null);
              }}
              placeholder="TSLA"
              maxLength={6}
              style={{
                width:'100%', background: C.surface2, border:`1px solid ${C.border}`,
                borderRadius: 4, color: C.text, padding:'8px 12px', fontSize: 16,
                fontWeight: 700, outline:'none', fontFamily:'inherit',
                textTransform:'uppercase', letterSpacing: '0.04em',
              }}/>
            <div style={{ display:'flex', justifyContent:'flex-end', gap: 6, marginTop: 12 }}>
              <button onClick={()=>setAddingFor(null)} style={pillBtn(C)}>Cancel</button>
              <button onClick={()=>addTicker(addingFor.date, newTicker)} style={{
                background: 'oklch(58% 0.13 175 / 0.9)', border:'none', color: C.bg,
                padding:'5px 14px', borderRadius: 3, fontSize: 12, fontWeight:700,
                cursor:'pointer', fontFamily:'inherit',
              }}>Add</button>
            </div>
          </div>
        </div>
      )}

      {/* Detail modal */}
      {openTicker && preps[window.PM_STORE.key(openTicker.date, openTicker.symbol)] && (
        <window.PremarketModal
          date={openTicker.date}
          symbol={openTicker.symbol}
          prep={preps[window.PM_STORE.key(openTicker.date, openTicker.symbol)]}
          dayTrades={trades.filter(t => t.date === openTicker.date)}
          onChange={(field, val) => updatePrep(openTicker.date, openTicker.symbol, field, val)}
          onDelete={() => deletePrep(openTicker.date, openTicker.symbol)}
          onClose={() => setOpenTicker(null)}
          onPrev={onPrev}
          onNext={onNext}
        />
      )}
    </div>
  );
}

// ── Small UI atoms ─────────────────────────────────────────────────────────
function Stat({ label, value, tone }) {
  const C = window.C;
  const toneColor = {
    pos: 'rgb(80,200,130)', neg: 'rgb(235,100,80)', warn: 'oklch(80% 0.13 60)',
    mid: 'oklch(80% 0.10 100)',
  }[tone] || C.text;
  return (
    <div style={{ display:'flex', alignItems:'baseline', gap: 5 }}>
      <span style={{
        fontSize: 10, color: C.muted, textTransform:'uppercase', letterSpacing:'0.08em',
        fontWeight: 600,
      }}>{label}</span>
      <span style={{ fontSize: 13, fontWeight: 800, color: toneColor, fontVariantNumeric:'tabular-nums' }}>{value}</span>
    </div>
  );
}

const pillBtn = (C) => ({
  background:'transparent', border:`1px solid ${C.border}`, color: C.text,
  padding:'5px 12px', borderRadius: 3, fontSize: 11, fontWeight: 600,
  cursor:'pointer', fontFamily:'inherit',
});

const iconBtn = (C, side) => ({
  background:'transparent', border:`1px solid ${C.border}`, color: C.text,
  width: 26, height: 26, borderRadius: side === 'left' ? '3px 0 0 3px' : '0 3px 3px 0',
  cursor:'pointer', fontSize: 14, lineHeight: 1, fontFamily:'inherit',
  marginLeft: side === 'right' ? -1 : 0,
});

// Expose for CalendarDayModal sync (same API as before)
window.getPremarketPreps = (date) => {
  try {
    const all = JSON.parse(localStorage.getItem('premarket_preps') || '{}');
    return Object.values(all).filter(p => p.date === date);
  } catch { return []; }
};

Object.assign(window, { PremarketTab });
