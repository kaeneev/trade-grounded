// ── Position Sizing / Calculator Tab ───────────────────────────────────────
// Expects: window.C, window.fmtCurrency, window.BE_THRESHOLD

function CalcTab() {
  const { useState, useEffect, useRef, useMemo } = React;

  // risk/delta/sl persist across sessions (localStorage); entry fields are session-only
  const _def = (() => { try { return JSON.parse(localStorage.getItem('calc_defaults') || '{}'); } catch { return {}; } })();
  const _s   = (() => { try { return JSON.parse(sessionStorage.getItem('calc_fields_v2')  || '{}'); } catch { return {}; } })();

  const [risk, setRisk]     = useState(_def.risk  ?? 300);
  const [delta, setDelta]   = useState(_def.delta ?? 0.5);
  const [sl, setSl]         = useState(_def.sl    ?? 0.6);
  const [entry, setEntry]   = useState(_s.entry   ?? '');
  const [stop, setStop]     = useState(_s.stop    ?? '');
  const [contracts, setContracts] = useState(_s.contracts ?? '');
  const [ticker, setTicker] = useState(_s.ticker  ?? '');
  const [side, setSide]     = useState(_s.side    ?? 'long');
  const [refTicker, setRefTicker] = useState(_s.refTicker ?? '');
  const [refSide, setRefSide]     = useState(_s.refSide   ?? 'long');

  // Persist defaults (risk/delta/sl) to localStorage so they survive refresh
  useEffect(() => {
    localStorage.setItem('calc_defaults', JSON.stringify({ risk, delta, sl }));
  }, [risk, delta, sl]);

  // Persist session fields to sessionStorage (cleared on tab close)
  useEffect(() => {
    sessionStorage.setItem('calc_fields_v2', JSON.stringify({ entry, stop, contracts, ticker, side, refTicker, refSide }));
  }, [entry, stop, contracts, ticker, side, refTicker, refSide]);
  const readPlanLog=()=>{try{return JSON.parse(localStorage.getItem('trade_plan_log')||'[]');}catch{return [];}};
  const [planLog, setPlanLog] = useState(readPlanLog);

  const savePlanLog = (log) => {
    setPlanLog(log);
    localStorage.setItem('trade_plan_log', JSON.stringify(log));
  };

  useEffect(()=>{
    const onSync=()=>setPlanLog(readPlanLog());
    window.addEventListener('dashboard:synced',onSync);
    return ()=>window.removeEventListener('dashboard:synced',onSync);
  },[]);

  // Size-calc reference log — separate from Trade Plan Log, shown in Pre-Trade Reference
  const readRefLog = () => { try { return JSON.parse(localStorage.getItem('size_ref_log') || '[]'); } catch { return []; } };
  const [refLog, setRefLog] = useState(readRefLog);
  const saveRefLog = (log) => { setRefLog(log); localStorage.setItem('size_ref_log', JSON.stringify(log)); };

  // Today's premarket preps — read-only reference alongside the calculator
  const today = window.PM ? window.PM.iso(new Date()) : new Date().toISOString().slice(0,10);
  const readTodayPreps = () => {
    try {
      const all = window.PM_STORE ? window.PM_STORE.load() : {};
      return Object.values(all)
        .filter(p => p.date === today && p.symbol)
        .sort((a,b) => {
          if (a.topWatch && !b.topWatch) return -1;
          if (!a.topWatch && b.topWatch) return 1;
          return a.symbol.localeCompare(b.symbol);
        });
    } catch { return []; }
  };
  const [todayPreps, setTodayPreps] = useState(readTodayPreps);
  useEffect(()=>{
    const onSync=()=>setTodayPreps(readTodayPreps());
    window.addEventListener('dashboard:synced',onSync);
    window.addEventListener('storage',onSync);
    return ()=>{ window.removeEventListener('dashboard:synced',onSync); window.removeEventListener('storage',onSync); };
  },[]);

  // Size calc
  const sizeContracts = useMemo(() => {
    if (!risk || !delta || !sl || delta <= 0 || sl <= 0) return null;
    return Math.floor(risk / (delta * sl * 100)) || null;
  }, [risk, delta, sl]);

  // Auto-fill contracts from size calc
  useEffect(() => {
    if (sizeContracts && !contracts) setContracts(String(sizeContracts));
  }, [sizeContracts]);

  // Actual risk
  const arCalc = useMemo(() => {
    const e = parseFloat(entry), s = parseFloat(stop), c = parseInt(contracts);
    if (isNaN(e) || isNaN(s) || isNaN(c) || c < 1 || s >= e) return null;
    const riskPerCon = (e - s) * 100;
    const totalRisk  = riskPerCon * c;
    const levels = [
      { label: 'STOP',  r: 0,   pnl: -totalRisk, price: s },
      { label: '0.5R',  r: 0.5, pnl: totalRisk * 0.5, price: e + riskPerCon/100 * 0.5 },
      { label: '1R',    r: 1.0, pnl: totalRisk * 1.0, price: e + riskPerCon/100 * 1.0 },
      { label: '1.5R',  r: 1.5, pnl: totalRisk * 1.5, price: e + riskPerCon/100 * 1.5 },
      { label: '2R',    r: 2.0, pnl: totalRisk * 2.0, price: e + riskPerCon/100 * 2.0 },
      { label: '3R',    r: 3.0, pnl: totalRisk * 3.0, price: e + riskPerCon/100 * 3.0 },
    ];
    return { riskPerCon, totalRisk, levels, entry: e, stop: s, cons: c };
  }, [entry, stop, contracts]);

  const stopError = (() => {
    const e = parseFloat(entry), s = parseFloat(stop);
    return !isNaN(e) && !isNaN(s) && s >= e;
  })();

  const logTrade = () => {
    if (!arCalc) return;
    const newEntry = {
      ticker: ticker.trim().toUpperCase() || '—',
      side, cons: arCalc.cons,
      scRisk: risk, scDelta: delta, scSl: sl,
      entry: arCalc.entry, stop: arCalc.stop,
      totalRisk: arCalc.totalRisk,
      ts: Date.now(),
    };
    savePlanLog([...planLog, newEntry]);
  };

  const removeLog = (i) => {
    const next = planLog.filter((_, idx) => idx !== i);
    savePlanLog(next);
  };

  const logRef = () => {
    if (!sizeContracts) return;
    const newEntry = {
      ticker: refTicker.trim().toUpperCase() || '—',
      side: refSide, cons: sizeContracts,
      risk, delta, sl,
      ts: Date.now(),
    };
    saveRefLog([newEntry, ...refLog]);
  };

  const removeRef = (i) => {
    const next = refLog.filter((_, idx) => idx !== i);
    saveRefLog(next);
  };

  const C = window.C;

  const labelStyle = { fontSize:10, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.08em', color:C.muted, marginBottom:6 };
  const inputStyle = (err) => ({
    background: C.surface2, border:`1px solid ${err ? 'rgb(224,100,80)' : C.border}`,
    borderRadius:3, color:C.text, padding:'10px 14px', fontSize:18, fontWeight:700,
    outline:'none', width:'100%', fontFamily:'Barlow',
  });
  const chipStyle = (active) => ({
    background: active ? C.surface2 : 'transparent',
    border:`1px solid ${active ? C.accent : C.border}`,
    borderRadius:20, color: active ? C.accent : C.muted,
    padding:'3px 10px', fontSize:11, fontWeight:600,
    cursor:'pointer', fontFamily:'Barlow',
  });
  const sectionStyle = {
    background: C.surface, border:`1px solid ${C.border}`, borderRadius:3, overflow:'hidden',
  };
  const secTitle = {
    fontSize:10, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.1em',
    color:C.muted, padding:'12px 16px', borderBottom:`1px solid ${C.border}`, display:'block',
  };

  const sideToggle = (value, onChange) => (
    <div style={{ display:'flex', border:`1px solid ${C.border}`, borderRadius:3, overflow:'hidden' }}>
      {['long','short'].map(s => (
        <button key={s} onClick={()=>onChange(s)}
          style={{ background: value===s ? C.surface2 : 'transparent', border:'none', color: value===s ? (s==='long'?'rgb(93,184,120)':'rgb(224,100,80)') : C.muted, padding:'5px 14px', fontSize:11, fontWeight:700, cursor:'pointer', fontFamily:'Barlow', textTransform:'uppercase' }}>
          {s}
        </button>
      ))}
    </div>
  );

  return (
    <div style={{ flex:1, overflowY:'auto', padding:'24px 32px 40px' }}>

      {/* TODAY'S PREMARKET PREPS — reference while sizing, full width */}
      <div style={{ ...sectionStyle, marginBottom:20 }}>
        <span style={secTitle}>Today's Preps</span>
        {todayPreps.length === 0 ? (
          <div style={{ padding:'18px 16px', color:C.dim, fontSize:12, lineHeight:1.5 }}>No tickers prepped today. Add some in the Premarket tab.</div>
        ) : (
          <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill, minmax(220px, 1fr))', gap:1, background:C.border }}>
            {todayPreps.map(p => {
              const sc = (window.PM_SENT_STYLE && window.PM_SENT_STYLE[p.sentiment]) || (window.PM_SENT_STYLE ? window.PM_SENT_STYLE['Neutral'] : { dot:C.muted, text:C.muted });
              return (
                <div key={p.symbol} onClick={()=>setRefTicker(p.symbol)} style={{
                  padding:'10px 16px', cursor:'pointer', background: p.topWatch ? 'rgba(255,200,50,0.05)' : C.surface,
                  borderLeft: p.topWatch ? '3px solid #FFC832' : '3px solid transparent',
                }}
                onMouseEnter={e=>e.currentTarget.style.background = p.topWatch ? 'rgba(255,200,50,0.1)' : C.surface2}
                onMouseLeave={e=>e.currentTarget.style.background = p.topWatch ? 'rgba(255,200,50,0.05)' : C.surface}>
                  <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:4 }}>
                    {window.TickerLogo ? <window.TickerLogo symbol={p.symbol} size={16} /> : null}
                    <span style={{ fontSize:13, fontWeight:800, color:C.text }}>{p.symbol}</span>
                    {p.topWatch && <span style={{ fontSize:9, fontWeight:700, color:'#FFC832', letterSpacing:'0.06em', textTransform:'uppercase' }}>★</span>}
                    {p.sentiment && (
                      <span style={{ marginLeft:'auto', display:'flex', alignItems:'center', gap:5 }}>
                        <span style={{ width:6, height:6, borderRadius:'50%', background:sc.dot, flexShrink:0 }} />
                        <span style={{ fontSize:10.5, color:sc.text, fontWeight:600 }}>{p.sentiment}</span>
                      </span>
                    )}
                  </div>
                  {p.gameplan && (
                    <div style={{
                      fontSize:11, color:C.muted, lineHeight:1.4,
                      overflow:'hidden', textOverflow:'ellipsis',
                      display:'-webkit-box', WebkitLineClamp:2, WebkitBoxOrient:'vertical',
                    }}>{p.gameplan}</div>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {todayPreps.length > 0 && (
          <div style={{ padding:'8px 16px', borderTop:`1px solid ${C.border}`, fontSize:10, color:C.dim, fontStyle:'italic' }}>
            Click a ticker to fill it into Size Calculator
          </div>
        )}
      </div>

      <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:20, marginBottom:20, alignItems:'start' }}>

        {/* SIZE CALCULATOR */}
        <div style={sectionStyle}>
          <span style={secTitle}>Size Calculator</span>
          <div style={{ padding:'0 16px 8px' }}>
            <FieldRow label="Ticker">
              <TickerSelect value={refTicker} onChange={setRefTicker} options={todayPreps} />
              <div style={{ marginTop:6 }}>{sideToggle(refSide, setRefSide)}</div>
            </FieldRow>
            <FieldRow label="Total Risk ($)">
              <input style={inputStyle()} type="number" value={risk} onChange={e=>setRisk(+e.target.value)} />
              <ChipRow values={[100,200,300,400,500,600,700,800,1000]} active={risk} onSelect={v=>{setRisk(v);}} fmt={v=>`$${v}`} />
            </FieldRow>
            <FieldRow label="Option Delta">
              <input style={inputStyle()} type="number" min="0.01" max="1" step="0.05" value={delta} onChange={e=>setDelta(+e.target.value)} />
              <ChipRow values={[0.4,0.5,0.6]} active={delta} onSelect={setDelta} fmt={v=>`${v}`} />
            </FieldRow>
            <FieldRow label="Stop Loss ($)">
              <input style={inputStyle()} type="number" min="0.1" max="3" step="0.05" value={sl} onChange={e=>setSl(+e.target.value)} />
              <ChipRow values={[0.1,0.3,0.5,1.0,1.5,2.0,2.5,3.0]} active={sl} onSelect={setSl} fmt={v=>`${v}`} />
            </FieldRow>
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'14px 0', borderTop:`1px solid ${C.border}`, marginTop:8 }}>
              <span style={{ fontSize:10, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.1em', color:C.muted }}>Contracts</span>
              <span style={{ fontSize:52, fontWeight:900, letterSpacing:'-0.03em', color: sizeContracts ? C.accent : C.dim }}>
                {sizeContracts ?? '—'}
              </span>
            </div>
            <div style={{ display:'flex', justifyContent:'flex-end', padding:'10px 0 14px' }}>
              <button onClick={logRef} disabled={!sizeContracts}
                style={{ background: sizeContracts ? C.accent : C.surface2, border:'none', color: sizeContracts ? C.surface : C.dim, padding:'7px 16px', borderRadius:3, fontSize:12, fontWeight:700, cursor: sizeContracts ? 'pointer' : 'default', fontFamily:'Barlow' }}>
                + Log Reference
              </button>
            </div>
            {sizeContracts && (
              <div style={{ fontSize:11, color:C.muted, paddingBottom:10 }}>
                Will log: <strong style={{color: refSide==='long'?'rgb(93,184,120)':'rgb(224,100,80)'}}>{refSide.toUpperCase()}</strong> {refTicker || '—'} · {sizeContracts} contracts — see Pre-Trade Reference below
              </div>
            )}
          </div>
        </div>

        {/* ACTUAL RISK */}
        <div style={sectionStyle}>
          <span style={secTitle}>Actual Risk</span>
          <div style={{ padding:'0 16px 8px' }}>
            <FieldRow label="Ticker">
              <TickerSelect value={ticker} onChange={setTicker} options={todayPreps} />
              <div style={{ marginTop:6 }}>{sideToggle(side, setSide)}</div>
            </FieldRow>
            <FieldRow label="Entry Price ($)">
              <input style={inputStyle()} type="number" step="0.01" value={entry} onChange={e=>setEntry(e.target.value)} placeholder="e.g. 2.50" />
            </FieldRow>
            <FieldRow label={stopError ? '⚠ Stop must be below entry' : 'Stop Price ($)'}>
              <input style={inputStyle(stopError)} type="number" step="0.01" value={stop} onChange={e=>setStop(e.target.value)} placeholder="e.g. 2.20" />
            </FieldRow>
            <FieldRow label="Contracts">
              <input style={inputStyle()} type="number" step="1" value={contracts} onChange={e=>setContracts(e.target.value)} placeholder={sizeContracts ? `${sizeContracts} (from size calc)` : 'e.g. 5'} />
              <ChipRow values={[1,2,3,5,8,10,15,20]} active={parseInt(contracts)} onSelect={v=>setContracts(String(v))} fmt={v=>`${v}`} />
            </FieldRow>

            {arCalc ? (
              <div style={{ marginTop:8 }}>
                <div style={{ display:'flex', gap:20, padding:'10px 0', borderTop:`1px solid ${C.border}`, fontSize:12, color:C.muted }}>
                  <span>Risk: <strong style={{color:'rgb(224,100,80)'}}>${arCalc.totalRisk.toFixed(0)}</strong></span>
                  <span>Per contract: <strong style={{color:C.text}}>${arCalc.riskPerCon.toFixed(0)}</strong></span>
                </div>
                {arCalc.levels.map(lv => (
                  <div key={lv.label} style={{ display:'grid', gridTemplateColumns:'52px 1fr 1fr', alignItems:'center', padding:'7px 0', borderBottom:`1px solid ${C.border}` }}>
                    <span style={{ fontSize:10, fontWeight:800, textTransform:'uppercase', letterSpacing:'0.06em',
                      color: lv.r === 0 ? 'rgb(224,100,80)' : lv.r < 1 ? C.muted : 'rgb(93,184,120)' }}>{lv.label}</span>
                    <span style={{ fontSize:15, fontWeight:800, color:C.text }}>${lv.price.toFixed(2)}</span>
                    <span style={{ fontSize:13, fontWeight:700, color: lv.pnl >= 0 ? 'rgb(93,184,120)' : 'rgb(224,100,80)' }}>
                      {lv.pnl >= 0 ? '+' : ''}{lv.pnl >= 0 ? '$'+lv.pnl.toFixed(0) : '-$'+Math.abs(lv.pnl).toFixed(0)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ padding:'20px 0', color:C.dim, fontSize:12 }}>Fill Entry, Stop and Contracts above.</div>
            )}

            <div style={{ display:'flex', justifyContent:'flex-end', padding:'10px 0 14px' }}>
              <button onClick={logTrade} disabled={!arCalc}
                style={{ background: arCalc ? C.accent : C.surface2, border:'none', color: arCalc ? C.surface : C.dim, padding:'7px 16px', borderRadius:3, fontSize:12, fontWeight:700, cursor: arCalc ? 'pointer' : 'default', fontFamily:'Barlow' }}>
                + Log Trade
              </button>
            </div>
            {arCalc && (
              <div style={{ fontSize:11, color:C.muted, paddingBottom:10 }}>
                Will log: <strong style={{color: side==='long'?'rgb(93,184,120)':'rgb(224,100,80)'}}>{side.toUpperCase()}</strong> {ticker || '—'} · {arCalc.cons} contracts — see Trade Plan Log below
              </div>
            )}
          </div>
        </div>
      </div>

      {/* PRE-TRADE REFERENCE — logged from Size Calculator */}
      <div style={{ ...sectionStyle, marginBottom:20 }}>
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'10px 16px', borderBottom:`1px solid ${C.border}` }}>
          <span style={{ fontSize:10, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.1em', color:C.muted }}>Pre-Trade Reference</span>
          {refLog.length > 0 && (
            <button onClick={()=>{ if(confirm('Clear reference log?')) saveRefLog([]); }}
              style={{ background:'none', border:`1px solid ${C.border}`, color:C.muted, padding:'3px 10px', borderRadius:3, fontSize:11, cursor:'pointer', fontFamily:'Barlow' }}>
              Clear
            </button>
          )}
        </div>

        {refLog.length === 0 ? (
          <div style={{ padding:'24px 16px', color:C.dim, fontSize:13 }}>Log a reference from the Size Calculator to see it here.</div>
        ) : (
          <div>
            {refLog.map((r, i) => (
              <div key={r.ts} style={{ display:'flex', alignItems:'center', gap:20, padding:'12px 16px', borderBottom:`1px solid ${C.border}`, fontSize:12, flexWrap:'wrap' }}>
                <span><strong style={{color: r.side==='long'?'rgb(93,184,120)':'rgb(224,100,80)'}}>{r.side.toUpperCase()}</strong> {r.ticker}</span>
                <span><strong style={{color:C.text}}>{r.cons}</strong> contracts</span>
                <span>Risk <strong style={{color:'rgb(224,100,80)'}}>${r.risk}</strong></span>
                <span>Delta <strong style={{color:C.text}}>{r.delta}</strong></span>
                <span>SL <strong style={{color:C.text}}>{r.sl}</strong></span>
                <span style={{ color:C.dim, marginLeft:'auto' }}>{new Date(r.ts).toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit'})}</span>
                <button onClick={()=>removeRef(i)} style={{ background:'none', border:'none', color:C.muted, cursor:'pointer', fontSize:13, padding:'2px 6px', borderRadius:3 }}>✕</button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* TRADE PLAN LOG */}
      <div style={sectionStyle}>
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'10px 16px', borderBottom:`1px solid ${C.border}` }}>
          <span style={{ fontSize:10, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.1em', color:C.muted }}>Trade Plan Log</span>
          {planLog.length > 0 && (
            <button onClick={()=>{ if(confirm('Clear trade plan log?')) savePlanLog([]); }}
              style={{ background:'none', border:`1px solid ${C.border}`, color:C.muted, padding:'3px 10px', borderRadius:3, fontSize:11, cursor:'pointer', fontFamily:'Barlow' }}>
              Clear
            </button>
          )}
        </div>
        {planLog.length === 0 ? (
          <div style={{ padding:'24px 16px', color:C.dim, fontSize:13 }}>No trades logged yet.</div>
        ) : (
          <div style={{ overflowX:'auto' }}>
            <table style={{ width:'100%', borderCollapse:'collapse', fontSize:13, whiteSpace:'nowrap' }}>
              <thead>
                <tr>
                  {['Ticker','Side','Qty','Entry','Stop','Max Risk','1R','2R',''].map(h => (
                    <th key={h} style={{ background:C.surface2, color:C.muted, fontSize:10, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.08em', padding:'8px 14px', textAlign:'left', borderBottom:`1px solid ${C.border}` }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {planLog.map((t, i) => {
                  const hasPrice = t.entry != null && t.stop != null;
                  const rpc = hasPrice ? Math.abs(t.entry - t.stop) * 100 : 0;
                  const t1r = hasPrice ? t.entry + rpc/100 : null;
                  const t2r = hasPrice ? t.entry + rpc/100 * 2 : null;
                  return (
                    <tr key={t.ts} style={{ borderBottom:`1px solid ${C.border}` }}>
                      <td style={{ padding:'10px 14px', fontSize:16, fontWeight:800, color: t.side==='long'?'rgb(93,184,120)':'rgb(224,100,80)' }}>{t.ticker}</td>
                      <td style={{ padding:'10px 14px', fontSize:11, fontWeight:700, color: t.side==='long'?'rgb(93,184,120)':'rgb(224,100,80)' }}>{t.side.toUpperCase()}</td>
                      <td style={{ padding:'10px 14px', fontWeight:700, color:C.text }}>{t.cons}</td>
                      <td style={{ padding:'10px 14px', color:C.text }}>{hasPrice ? `$${t.entry.toFixed(2)}` : <span style={{color:C.dim}}>—</span>}</td>
                      <td style={{ padding:'10px 14px', color:C.text }}>{hasPrice ? `$${t.stop.toFixed(2)}` : <span style={{color:C.dim}}>—</span>}</td>
                      <td style={{ padding:'10px 14px', fontWeight:700, color:'rgb(224,100,80)' }}>-${t.totalRisk.toFixed(0)}</td>
                      <td style={{ padding:'10px 14px', color:'rgb(93,184,120)' }}>{t1r ? `$${t1r.toFixed(2)}` : '—'}</td>
                      <td style={{ padding:'10px 14px', color:'rgb(93,184,120)' }}>{t2r ? `$${t2r.toFixed(2)}` : '—'}</td>
                      <td style={{ padding:'10px 14px' }}>
                        <button onClick={()=>removeLog(i)} style={{ background:'none', border:'none', color:C.muted, cursor:'pointer', fontSize:13, padding:'2px 6px', borderRadius:3 }}>✕</button>
                      </td>
                    </tr>
                  );
                })}
                <tr>
                  <td colSpan={5} style={{ padding:'10px 14px', fontSize:10, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.08em', color:C.muted, background:C.surface2 }}>
                    Combined Risk ({planLog.length} trade{planLog.length!==1?'s':''})
                  </td>
                  <td style={{ padding:'10px 14px', fontWeight:800, color:'rgb(224,100,80)', background:C.surface2 }}>
                    -${planLog.reduce((s,t)=>s+t.totalRisk,0).toFixed(0)}
                  </td>
                  <td colSpan={3} style={{ background:C.surface2 }}></td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function TickerSelect({ value, onChange, options }) {
  const C = window.C;
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef(null);

  React.useEffect(() => {
    const onDoc = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  const selected = options.find(o => o.symbol === value);

  return (
    <div ref={ref} style={{ position:'relative' }}>
      <button onClick={()=>setOpen(o=>!o)} style={{
        width:'100%', display:'flex', alignItems:'center', gap:8,
        background:C.surface2, border:`1px solid ${C.border}`, borderRadius:3, color:C.text,
        padding:'9px 12px', fontSize:15, fontWeight:700, fontFamily:'Barlow', cursor:'pointer', textAlign:'left',
      }}>
        {selected && window.TickerLogo ? <window.TickerLogo symbol={selected.symbol} size={18} /> : null}
        <span style={{ flex:1, color: value ? C.text : C.dim }}>{value || 'Select ticker'}</span>
        <span style={{ color:C.muted, fontSize:11 }}>▾</span>
      </button>
      {open && (
        <div style={{
          position:'absolute', top:'calc(100% + 4px)', left:0, right:0, zIndex:30,
          background:C.surface, border:`1px solid ${C.border}`, borderRadius:3,
          maxHeight:240, overflowY:'auto', boxShadow:'0 8px 24px rgba(0,0,0,0.35)',
        }}>
          {options.length === 0 ? (
            <div style={{ padding:'12px 14px', color:C.dim, fontSize:12 }}>No tickers prepped today.</div>
          ) : options.map(o => (
            <div key={o.symbol} onClick={()=>{ onChange(o.symbol); setOpen(false); }}
              style={{
                display:'flex', alignItems:'center', gap:8, padding:'8px 14px', cursor:'pointer',
                background: o.symbol===value ? C.surface2 : 'transparent',
              }}
              onMouseEnter={e=>e.currentTarget.style.background=C.surface2}
              onMouseLeave={e=>e.currentTarget.style.background = o.symbol===value ? C.surface2 : 'transparent'}>
              {window.TickerLogo ? <window.TickerLogo symbol={o.symbol} size={16} /> : null}
              <span style={{ fontSize:13, fontWeight:700, color:C.text }}>{o.symbol}</span>
              {o.topWatch && <span style={{ fontSize:9, color:'#FFC832' }}>★</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function FieldRow({ label, children }) {
  const C = window.C;
  return (
    <div style={{ padding:'10px 0', borderBottom:`1px solid ${C.border}` }}>
      <div style={{ fontSize:10, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.08em', color:C.muted, marginBottom:6 }}>{label}</div>
      {children}
    </div>
  );
}

function ChipRow({ values, active, onSelect, fmt }) {
  const C = window.C;
  return (
    <div style={{ display:'flex', flexWrap:'wrap', gap:4, marginTop:6 }}>
      {values.map(v => (
        <button key={v} onClick={()=>onSelect(v)}
          style={{ background: active===v ? C.surface2 : 'transparent', border:`1px solid ${active===v ? C.accent : C.border}`, borderRadius:20, color: active===v ? C.accent : C.muted, padding:'3px 10px', fontSize:11, fontWeight:600, cursor:'pointer', fontFamily:'Barlow' }}>
          {fmt(v)}
        </button>
      ))}
    </div>
  );
}

Object.assign(window, { CalcTab });
