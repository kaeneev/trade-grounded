// ── Position Sizing / Calculator Tab ───────────────────────────────────────
// Expects: window.C, window.fmtCurrency, window.BE_THRESHOLD

function CalcTab() {
  const { useState, useEffect, useRef, useMemo } = React;
  const _saved = (() => { try { return JSON.parse(sessionStorage.getItem('calc_fields') || '{}'); } catch { return {}; } })();
  const [risk, setRisk]     = useState(_saved.risk     ?? 300);
  const [delta, setDelta]   = useState(_saved.delta    ?? 0.5);
  const [sl, setSl]         = useState(_saved.sl       ?? 0.6);
  const [entry, setEntry]   = useState(_saved.entry    ?? '');
  const [stop, setStop]     = useState(_saved.stop     ?? '');
  const [contracts, setContracts] = useState(_saved.contracts ?? '');
  const [ticker, setTicker] = useState(_saved.ticker   ?? '');
  const [side, setSide]     = useState(_saved.side     ?? 'long');

  useEffect(() => {
    sessionStorage.setItem('calc_fields', JSON.stringify({ risk, delta, sl, entry, stop, contracts, ticker, side }));
  }, [risk, delta, sl, entry, stop, contracts, ticker, side]);
  const [planLog, setPlanLog] = useState(() => {
    try { return JSON.parse(localStorage.getItem('trade_plan_log') || '[]'); } catch { return []; }
  });

  const savePlanLog = (log) => {
    setPlanLog(log);
    localStorage.setItem('trade_plan_log', JSON.stringify(log));
  };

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
    if (!sizeContracts) return;
    const newEntry = {
      ticker: ticker.trim().toUpperCase() || '—',
      side, cons: sizeContracts,
      scRisk: risk, scDelta: delta, scSl: sl,
      entry: parseFloat(entry) || null,
      stop:  parseFloat(stop)  || null,
      totalRisk: risk,
      ts: Date.now(),
    };
    savePlanLog([...planLog, newEntry]);
  };

  const removeLog = (i) => {
    const next = planLog.filter((_, idx) => idx !== i);
    savePlanLog(next);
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

  return (
    <div style={{ flex:1, overflowY:'auto', padding:'24px 32px 40px' }}>
      <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:20, marginBottom:20 }}>

        {/* SIZE CALCULATOR */}
        <div style={sectionStyle}>
          <span style={secTitle}>Size Calculator</span>
          <div style={{ padding:'0 16px 8px' }}>
            <FieldRow label="Total Risk ($)">
              <input style={inputStyle()} type="number" value={risk} onChange={e=>setRisk(+e.target.value)} />
              <ChipRow values={[100,200,300,500,750,1000]} active={risk} onSelect={v=>{setRisk(v);}} fmt={v=>`$${v}`} />
            </FieldRow>
            <FieldRow label="Option Delta">
              <input style={inputStyle()} type="number" min="0.01" max="1" step="0.05" value={delta} onChange={e=>setDelta(+e.target.value)} />
              <ChipRow values={[0.2,0.3,0.4,0.5,0.6,0.7]} active={delta} onSelect={setDelta} fmt={v=>`${v}`} />
            </FieldRow>
            <FieldRow label="Stop Loss ($)">
              <input style={inputStyle()} type="number" step="0.05" value={sl} onChange={e=>setSl(+e.target.value)} />
              <ChipRow values={[0.3,0.4,0.5,0.6,0.7,0.8,1.0]} active={sl} onSelect={setSl} fmt={v=>`${v}`} />
            </FieldRow>
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'14px 0', borderTop:`1px solid ${C.border}`, marginTop:8 }}>
              <span style={{ fontSize:10, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.1em', color:C.muted }}>Contracts</span>
              <span style={{ fontSize:52, fontWeight:900, letterSpacing:'-0.03em', color: sizeContracts ? C.accent : C.dim }}>
                {sizeContracts ?? '—'}
              </span>
            </div>
          </div>
        </div>

        {/* ACTUAL RISK */}
        <div style={sectionStyle}>
          <span style={secTitle}>Actual Risk</span>
          <div style={{ padding:'0 16px 8px' }}>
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
                <div style={{ display:'flex', alignItems:'stretch', gap:0, marginBottom:10, borderRadius:4, overflow:'hidden', border:`1px solid rgba(224,100,80,0.35)` }}>
                  <div style={{ flex:1, background:'rgba(224,100,80,0.12)', padding:'10px 14px', borderRight:`1px solid rgba(224,100,80,0.25)` }}>
                    <div style={{ fontSize:10, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.1em', color:'rgb(224,100,80)', marginBottom:4 }}>Total Risk</div>
                    <div style={{ fontSize:26, fontWeight:900, color:'rgb(224,100,80)', letterSpacing:'-0.02em', lineHeight:1 }}>-${arCalc.totalRisk.toFixed(0)}</div>
                  </div>
                  <div style={{ flex:1, background:'rgba(224,100,80,0.06)', padding:'10px 14px' }}>
                    <div style={{ fontSize:10, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.1em', color:C.muted, marginBottom:4 }}>Per Contract</div>
                    <div style={{ fontSize:26, fontWeight:900, color:C.text, letterSpacing:'-0.02em', lineHeight:1 }}>${arCalc.riskPerCon.toFixed(0)}</div>
                  </div>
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
          </div>
        </div>
      </div>

      {/* PRE-TRADE REFERENCE */}
      <div style={{ ...sectionStyle, marginBottom:20 }}>
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'10px 16px', borderBottom:`1px solid ${C.border}` }}>
          <span style={{ fontSize:10, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.1em', color:C.muted }}>Pre-Trade Reference</span>
          <div style={{ display:'flex', alignItems:'center', gap:10 }}>
            <input
              value={ticker} onChange={e=>setTicker(e.target.value.toUpperCase())}
              placeholder="TICKER" maxLength={8}
              style={{ background:C.surface2, border:`1px solid ${C.border}`, borderRadius:3, color:C.text, padding:'5px 10px', fontSize:13, fontWeight:700, width:90, outline:'none', fontFamily:'Barlow', textTransform:'uppercase' }}
            />
            <div style={{ display:'flex', border:`1px solid ${C.border}`, borderRadius:3, overflow:'hidden' }}>
              {['long','short'].map(s => (
                <button key={s} onClick={()=>setSide(s)}
                  style={{ background: side===s ? C.surface2 : 'transparent', border:'none', color: side===s ? (s==='long'?'rgb(93,184,120)':'rgb(224,100,80)') : C.muted, padding:'5px 14px', fontSize:11, fontWeight:700, cursor:'pointer', fontFamily:'Barlow', textTransform:'uppercase' }}>
                  {s}
                </button>
              ))}
            </div>
            <button onClick={logTrade} disabled={!sizeContracts}
              style={{ background: sizeContracts ? C.accent : C.surface2, border:'none', color: sizeContracts ? C.surface : C.dim, padding:'6px 14px', borderRadius:3, fontSize:12, fontWeight:700, cursor: sizeContracts ? 'pointer' : 'default', fontFamily:'Barlow' }}>
              + Log Trade
            </button>
          </div>
        </div>

        {arCalc ? (
          <div>
            <div style={{ display:'flex', gap:24, padding:'10px 16px', borderBottom:`1px solid ${C.border}`, fontSize:12, flexWrap:'wrap' }}>
              <span><strong style={{color: side==='long'?'rgb(93,184,120)':'rgb(224,100,80)'}}>{side.toUpperCase()}</strong> {ticker || '—'}</span>
              <span>Entry <strong style={{color:C.text}}>${arCalc.entry.toFixed(2)}</strong></span>
              <span>Stop <strong style={{color:C.text}}>${arCalc.stop.toFixed(2)}</strong></span>
              <span><strong style={{color:C.text}}>{arCalc.cons}</strong> contracts</span>
              <span>Max risk <strong style={{color:'rgb(224,100,80)'}}>-${arCalc.totalRisk.toFixed(0)}</strong></span>
            </div>
            <div style={{ display:'grid', gridTemplateColumns:'60px 1fr 1fr 1fr', padding:'6px 16px', fontSize:10, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.08em', color:C.dim, borderBottom:`1px solid ${C.border}` }}>
              <span>Level</span><span>Price</span><span>P&L</span><span>Move</span>
            </div>
            {arCalc.levels.map(lv => (
              <div key={lv.label} style={{ display:'grid', gridTemplateColumns:'60px 1fr 1fr 1fr', padding:'10px 16px', borderBottom:`1px solid ${C.border}`, alignItems:'center',
                background: lv.r===0 ? 'rgba(224,100,80,0.04)' : 'transparent' }}>
                <span style={{ fontSize:10, fontWeight:800, textTransform:'uppercase', letterSpacing:'0.06em',
                  color: lv.r===0 ? 'rgb(224,100,80)' : lv.r<1 ? C.muted : 'rgb(93,184,120)' }}>{lv.label}</span>
                <span style={{ fontSize:15, fontWeight:800, color:C.text }}>${lv.price.toFixed(2)}</span>
                <span style={{ fontSize:13, fontWeight:700, color: lv.pnl>=0?'rgb(93,184,120)':'rgb(224,100,80)' }}>
                  {lv.pnl>=0?'+':''}{lv.pnl>=0?'$'+lv.pnl.toFixed(0):'-$'+Math.abs(lv.pnl).toFixed(0)}
                </span>
                <span style={{ fontSize:11, color:C.muted }}>${Math.abs(lv.price - arCalc.entry).toFixed(2)} move</span>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ padding:'24px 16px', color:C.dim, fontSize:13 }}>Fill Entry, Stop and Contracts in the Actual Risk panel above to generate your trade plan.</div>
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
