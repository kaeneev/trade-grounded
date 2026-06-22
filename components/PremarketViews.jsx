// ── PREMARKET VIEWS — Month (C), Week (A), Day (B) ─────────────────────────
// Design source: Premarket Prep Drafts.html (handoff bundle)
// Month → Option C  (two-line condensed: rail + ticker + sentiment + gameplan teaser)
// Week  → Option A  (rail card: surface bg + left rail + dot/sentiment row + gameplan)
// Day   → Option B  (Notion-style row table: logo | sentiment | gameplan | P&L)

// ── Shared P&L formatter ────────────────────────────────────────────────────
const _fmtPnl = (v) => {
  const a = Math.abs(v);
  const s = a >= 1000 ? '$' + (a/1000).toFixed(1)+'k' : '$'+Math.round(a);
  return v >= 0 ? '+'+s : '−'+s;
};

// ── MONTH VIEW — Option C (Two-line condensed) ──────────────────────────────
function MonthView({ year, month, preps, trades, today, onOpenTicker, onAddTicker, onOpenDay }) {
  const C = window.C;
  const cells = window.PM.monthCells(year, month);
  const DAYS_HDR = ['Mon','Tue','Wed','Thu','Fri'];
  const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const VISIBLE = 4; // Option C: show 4 tickers per cell (each is taller due to 2 lines)

  return (
    <div style={{ flex:1, display:'flex', flexDirection:'column', overflow:'hidden', minWidth:0 }}>
      {/* Day-of-week header */}
      <div style={{
        display:'grid', gridTemplateColumns:'repeat(5,1fr)',
        background: C.surface, borderBottom: `1px solid ${C.border}`, flexShrink: 0,
      }}>
        {DAYS_HDR.map(d => (
          <div key={d} style={{
            padding:'7px 0', paddingLeft:12,
            fontSize:10, fontWeight:700, textTransform:'uppercase',
            letterSpacing:'0.1em', color: C.muted,
          }}>{d}</div>
        ))}
      </div>

      {/* Grid — 260px rows to accommodate two-line ticker rows */}
      <div style={{
        flex:1, minHeight:0, overflowY:'auto', display:'grid',
        gridTemplateColumns:'repeat(5,1fr)',
        gridAutoRows: '260px',
        background: C.border, gap: 1,
      }}>
        {cells.map((date, i) => {
          if (!date) return <div key={`e-${i}`} style={{ background: C.bg }} />;
          const dPreps = Object.values(preps).filter(p => p.date === date)
            .sort((a,b) => a.symbol.localeCompare(b.symbol));
          const dTrades = trades.filter(t => t.date === date);
          const dayPnl = dTrades.reduce((s,t)=>s+t.pnl,0);
          const isToday = date === today;
          const dayNum = parseInt(date.slice(-2));
          const monthIdx = parseInt(date.slice(5,7)) - 1;
          const visible = dPreps.slice(0, VISIBLE);
          const extras = dPreps.length - VISIBLE;

          return (
            <div key={date} style={{
              background: isToday ? 'oklch(15% 0.012 250)' : C.bg,
              padding:'8px 8px 6px',
              display:'flex', flexDirection:'column', gap:1,
              position:'relative', overflow:'hidden',
            }}>
              {/* Today accent rail */}
              {isToday && (
                <div style={{ position:'absolute', top:0, left:0, right:0, height:2, background: C.accent }} />
              )}

              {/* Date + day P&L */}
              <div style={{
                display:'flex', justifyContent:'space-between', alignItems:'baseline',
                marginBottom:4, flexShrink:0,
              }}>
                <span style={{
                  fontSize:11, fontWeight:700,
                  color: isToday ? C.accent : C.muted,
                  letterSpacing:'0.02em',
                }}>{dayNum === 1 ? `${MONTHS[monthIdx].slice(0,3)} ${dayNum}` : dayNum}</span>
                {dTrades.length > 0 && (
                  <span style={{
                    fontSize:10, fontWeight:700, fontVariantNumeric:'tabular-nums',
                    color: dayPnl >= 0 ? C.green : C.red,
                  }}>{window.PM.fmtSign(dayPnl)}</span>
                )}
              </div>

              {/* Two-line ticker rows (Option C) */}
              <div style={{ display:'flex', flexDirection:'column', gap:6, minHeight:0, overflow:'hidden' }}>
                {visible.map(prep => {
                  const sc = window.PM_SENT_STYLE[prep.sentiment] || window.PM_SENT_STYLE['Neutral'];
                  const tradedHere = dTrades.some(t => t.symbol === prep.symbol);
                  const pnl = dTrades.filter(t=>t.symbol===prep.symbol).reduce((s,t)=>s+t.pnl,0);
                  return (
                    <button key={prep.symbol}
                      onClick={(e)=>{ e.stopPropagation(); onOpenTicker(date, prep.symbol); }}
                      style={{
                        display:'flex', flexDirection:'column', gap:2,
                        padding:'6px 8px 6px 10px',
                        borderLeft:`3px solid ${sc.rail}`,
                        borderRadius:'0 4px 4px 0',
                        background:'oklch(16% 0.012 250 / 0.6)',
                        border:'none', cursor:'pointer', fontFamily:'inherit',
                        textAlign:'left', flexShrink:0,
                        transition:'filter 80ms ease',
                      }}
                      onMouseEnter={e=>e.currentTarget.style.filter='brightness(1.15)'}
                      onMouseLeave={e=>e.currentTarget.style.filter=''}>
                      {/* Row 1: logo + ticker + sentiment + PnL */}
                      <div style={{ display:'flex', alignItems:'center', gap:7 }}>
                        <window.TickerLogo symbol={prep.symbol} size={13} />
                        <span style={{ fontSize:12.5, fontWeight:800, color:C.text, letterSpacing:'0.02em' }}>
                          {prep.symbol}
                        </span>
                        {prep.sentiment && (
                          <span style={{ fontSize:10.5, color:sc.text, fontWeight:600 }}>
                            {prep.sentiment}
                          </span>
                        )}
                        {dTrades.length > 0 && (
                          <span style={{
                            marginLeft:'auto', fontSize:11, fontWeight:700,
                            fontVariantNumeric:'tabular-nums', flexShrink:0,
                            color: !tradedHere ? C.dim : pnl>=0 ? C.green : C.red,
                          }}>{!tradedHere ? '—' : _fmtPnl(pnl)}</span>
                        )}
                      </div>
                      {/* Row 2: gameplan teaser */}
                      {prep.gameplan && (
                        <div style={{
                          fontSize:11, color:C.muted, lineHeight:1.35,
                          overflow:'hidden', textOverflow:'ellipsis',
                          display:'-webkit-box', WebkitLineClamp:1, WebkitBoxOrient:'vertical',
                        }}>{prep.gameplan}</div>
                      )}
                    </button>
                  );
                })}
                {extras > 0 && (
                  <button onClick={(e)=>{ e.stopPropagation(); onOpenDay && onOpenDay(date); }}
                    style={{
                      background:'transparent', border:'none', color:C.muted,
                      padding:'2px 6px', fontSize:10, fontWeight:600, cursor:'pointer',
                      fontFamily:'inherit', textAlign:'left', flexShrink:0,
                    }}>+{extras} more</button>
                )}
                {dPreps.length === 0 && (
                  <button onClick={() => onAddTicker(date)} style={{
                    background:'transparent', border:'none',
                    color:C.dim, padding:'2px 0', fontSize:10,
                    cursor:'pointer', fontFamily:'inherit', alignSelf:'flex-start',
                  }}>+ Add</button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── WEEK VIEW — Option A (Rail card + sentiment dot) ────────────────────────
function WeekView({ anchorDate, preps, trades, today, onOpenTicker, onAddTicker }) {
  const C = window.C;
  const cells = window.PM.weekCells(anchorDate);

  return (
    <div style={{
      flex:1, display:'grid', gridTemplateColumns:'repeat(5,1fr)',
      gap:1, background:C.border, overflow:'hidden', minHeight:0,
    }}>
      {cells.map(date => {
        const dPreps = Object.values(preps).filter(p => p.date === date)
          .sort((a,b)=>a.symbol.localeCompare(b.symbol));
        const dTrades = trades.filter(t => t.date === date);
        const dayPnl = dTrades.reduce((s,t)=>s+t.pnl,0);
        const isToday = date === today;
        const d = window.PM.fromISO(date);
        const dow = d.toLocaleDateString('en-US',{weekday:'short'});
        const dnum = d.getDate();

        return (
          <div key={date} style={{
            background:C.bg, display:'flex', flexDirection:'column',
            overflow:'hidden',
            outline: isToday ? `2px solid oklch(72% 0.13 195)` : 'none',
            outlineOffset: -2,
          }}>
            {/* Column header — weekday + date + day PnL */}
            <div style={{
              padding:'12px 16px', borderBottom:`1px solid ${C.border}`,
              display:'flex', justifyContent:'space-between', alignItems:'center',
              flexShrink:0,
            }}>
              <div>
                <div style={{
                  fontSize:10, fontWeight:700, textTransform:'uppercase',
                  letterSpacing:'0.1em', color:C.muted,
                }}>{dow}</div>
                <div style={{
                  fontSize:24, fontWeight:800,
                  color: isToday ? 'oklch(82% 0.14 195)' : C.text,
                  letterSpacing:'-0.02em', marginTop:2,
                }}>{dnum}</div>
              </div>
              {dTrades.length > 0 && (
                <div style={{ textAlign:'right' }}>
                  <div style={{
                    fontSize:14, fontWeight:800, fontVariantNumeric:'tabular-nums',
                    color: dayPnl >= 0 ? 'rgb(80,200,130)' : 'rgb(235,100,80)',
                  }}>{window.PM.fmtSign(dayPnl)}</div>
                  <div style={{ fontSize:10, color:C.muted, marginTop:2 }}>
                    {dTrades.length} trade{dTrades.length>1?'s':''}
                  </div>
                </div>
              )}
            </div>

            {/* Ticker cards — Option A style */}
            <div style={{ flex:1, overflowY:'auto', padding:10, display:'flex', flexDirection:'column', gap:8 }}>
              {dPreps.map(prep => {
                const sc = window.PM_SENT_STYLE[prep.sentiment] || window.PM_SENT_STYLE['Neutral'];
                const tradedHere = dTrades.some(t => t.symbol === prep.symbol);
                const pnl = dTrades.filter(t=>t.symbol===prep.symbol).reduce((s,t)=>s+t.pnl,0);
                return (
                  <div key={prep.symbol}
                    onClick={() => onOpenTicker(date, prep.symbol)}
                    style={{
                      background:C.surface,
                      border:`1px solid ${C.border}`,
                      borderLeft:`3px solid ${sc.rail}`,
                      borderRadius:4, padding:'10px 12px',
                      display:'flex', flexDirection:'column', gap:5,
                      cursor:'pointer',
                      transition:'filter 80ms ease',
                    }}
                    onMouseEnter={e=>e.currentTarget.style.filter='brightness(1.10)'}
                    onMouseLeave={e=>e.currentTarget.style.filter=''}>
                    {/* Row 1: logo + ticker + PnL */}
                    <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                      <window.TickerLogo symbol={prep.symbol} size={16} />
                      <span style={{ fontSize:13.5, fontWeight:800, color:C.text, letterSpacing:'0.02em' }}>
                        {prep.symbol}
                      </span>
                      {dTrades.length > 0 && (
                        <span style={{
                          marginLeft:'auto', fontSize:11, fontWeight:700,
                          fontVariantNumeric:'tabular-nums', flexShrink:0,
                          color: !tradedHere ? C.dim : pnl>=0 ? C.green : C.red,
                        }}>{!tradedHere ? '—' : _fmtPnl(pnl)}</span>
                      )}
                    </div>
                    {/* Row 2: sentiment dot + label */}
                    {prep.sentiment && (
                      <div style={{ display:'flex', alignItems:'center', gap:6 }}>
                        <span style={{ width:6, height:6, borderRadius:'50%', background:sc.dot, flexShrink:0 }} />
                        <span style={{ fontSize:11, color:sc.text, fontWeight:600, letterSpacing:'0.02em' }}>
                          {prep.sentiment}
                        </span>
                      </div>
                    )}
                    {/* Row 3: gameplan (2-line clamp) */}
                    {prep.gameplan && (
                      <div style={{
                        fontSize:12, color:C.muted, lineHeight:1.45,
                        overflow:'hidden', textOverflow:'ellipsis',
                        display:'-webkit-box', WebkitLineClamp:2, WebkitBoxOrient:'vertical',
                      }}>{prep.gameplan}</div>
                    )}
                  </div>
                );
              })}
              <button onClick={() => onAddTicker(date)} style={{
                background:'transparent', border:`1px dashed ${C.border}`,
                color:C.dim, padding:'5px 8px', borderRadius:3, fontSize:11,
                cursor:'pointer', fontFamily:'inherit',
                marginTop: dPreps.length===0 ? 0 : 'auto',
              }}>+ Add ticker</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── TODAY / DAY VIEW — Option B (Notion-style row table) ───────────────────
function TodayView({ date, preps, trades, onOpenTicker, onAddTicker, onChangeDate, onSavePreps, onToggleTopWatch }) {
  const C = window.C;
  const dPreps = Object.values(preps).filter(p => p.date === date)
    .sort((a,b) => {
      if (a.topWatch && !b.topWatch) return -1;
      if (!a.topWatch && b.topWatch) return 1;
      return a.symbol.localeCompare(b.symbol);
    });
  const dTrades = trades.filter(t => t.date === date);
  const dayPnl = dTrades.reduce((s,t)=>s+t.pnl,0);
  const planned = new Set(dPreps.map(p => p.symbol));
  const tradedSet = new Set(dTrades.map(t => t.symbol));
  const tradedNotPlanned = [...tradedSet].filter(s => !planned.has(s));

  const d = window.PM.fromISO(date);
  const label = d.toLocaleDateString('en-US', { weekday:'long', month:'long', day:'numeric', year:'numeric' });
  const weekCells = window.PM.weekCells(d);
  const today = window.PM.iso(new Date());

  const SUMMARY_KEY = `${date}|__summary__`;
  const [summary, setSummary] = React.useState(() => preps[SUMMARY_KEY]?.text || '');
  const [summaryEditing, setSummaryEditing] = React.useState(false);

  // Sync summary when date changes or preps reload
  React.useEffect(() => {
    setSummary(preps[SUMMARY_KEY]?.text || '');
    setSummaryEditing(false);
  }, [date, SUMMARY_KEY]);

  const saveSummary = (text) => {
    if (!onSavePreps) return;
    const next = { ...preps, [SUMMARY_KEY]: { text } };
    onSavePreps(next);
    setSummary(text);
    setSummaryEditing(false);
  };

  const autoGenerate = () => {
    if (!dPreps.length) return;
    const lines = dPreps.map(p => {
      const parts = [p.symbol];
      if (p.sentiment) parts.push(p.sentiment);
      if (p.structure1D || p.structure1H || p.structure15m) {
        const tf = [p.structure1D && `1D:${p.structure1D}`, p.structure1H && `1H:${p.structure1H}`, p.structure15m && `15m:${p.structure15m}`].filter(Boolean).join(' · ');
        parts.push(tf);
      }
      if (p.gameplan) parts.push(p.gameplan);
      return parts.join(' — ');
    });
    const generated = lines.join('\n');
    setSummary(generated);
    setSummaryEditing(true);
  };

  return (
    <div style={{ flex:1, display:'flex', flexDirection:'column', overflow:'hidden' }}>
      {/* Mini week strip */}
      <div style={{
        display:'grid', gridTemplateColumns:'repeat(5,1fr)', gap:1,
        background:C.border, borderBottom:`1px solid ${C.border}`, flexShrink:0,
      }}>
        {weekCells.map(wd => {
          const wDate = window.PM.fromISO(wd);
          const wPreps = Object.values(preps).filter(p => p.date === wd);
          const isCur = wd === date;
          const isToday = wd === today;
          return (
            <button key={wd} onClick={()=>onChangeDate(wd)} style={{
              background: isCur ? C.surface2 : C.bg, border:'none', padding:'10px 12px',
              cursor:'pointer', fontFamily:'inherit', textAlign:'left',
              borderTop: isCur ? `2px solid oklch(72% 0.13 195)` : '2px solid transparent',
              display:'flex', alignItems:'center', justifyContent:'space-between',
            }}>
              <div>
                <div style={{ fontSize:9, fontWeight:700, color:C.muted, letterSpacing:'0.1em', textTransform:'uppercase' }}>
                  {wDate.toLocaleDateString('en-US',{weekday:'short'})}
                </div>
                <div style={{ fontSize:18, fontWeight:800, color: isToday ? 'oklch(82% 0.14 195)' : C.text }}>
                  {wDate.getDate()}
                </div>
              </div>
              {wPreps.length > 0 && (
                <div style={{
                  background:C.surface, border:`1px solid ${C.border}`, borderRadius:10,
                  padding:'1px 7px', fontSize:10, fontWeight:700, color:C.muted,
                }}>{wPreps.length}</div>
              )}
            </button>
          );
        })}
      </div>

      {/* Header — two-row: date+PnL on top, meta below */}
      <div style={{
        padding:'14px 24px 12px', borderBottom:`1px solid ${C.border}`,
        flexShrink:0,
      }}>
        {/* Row 1: date + inline PnL */}
        <div style={{ display:'flex', alignItems:'baseline', gap:14, flexWrap:'wrap' }}>
          <span style={{ fontSize:22, fontWeight:800, color:C.text, letterSpacing:'-0.02em' }}>{label}</span>
          {dTrades.length > 0 && (
            <span style={{
              fontSize:14, fontWeight:700, fontVariantNumeric:'tabular-nums',
              color: dayPnl >= 0 ? 'rgb(80,200,130)' : 'rgb(235,100,80)',
            }}>
              {window.PM.fmtSign(dayPnl)}
              <span style={{ color:C.muted, fontWeight:500, fontSize:12 }}>
                {' · '}{dTrades.length} trade{dTrades.length!==1?'s':''}
              </span>
            </span>
          )}
        </div>
        {/* Row 2: tickers planned + warnings + add button */}
        <div style={{ display:'flex', alignItems:'center', gap:14, marginTop:5 }}>
          <span style={{ fontSize:12, color:C.muted }}>
            {dPreps.length} ticker{dPreps.length!==1?'s':''} planned
          </span>
          {tradedNotPlanned.length > 0 && (
            <span style={{ fontSize:12, color:'oklch(80% 0.13 60)', fontWeight:700 }}>
              ⚠ {tradedNotPlanned.length} off-plan
            </span>
          )}
          <button onClick={() => onAddTicker(date)} style={{
            background:'transparent', border:`1px solid ${C.border}`, color:C.muted,
            padding:'3px 10px', borderRadius:3, fontSize:11, cursor:'pointer',
            fontFamily:'inherit', marginLeft:'auto',
          }}>+ Add ticker</button>
        </div>
      </div>

      {/* Row table — Option B */}
      <div style={{ flex:1, overflowY:'auto', padding:'0' }}>
        {dPreps.length === 0 && tradedNotPlanned.length === 0 ? (
          <div style={{
            display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center',
            gap:12, paddingTop:64, color:C.muted,
          }}>
            <div style={{ fontSize:14 }}>No tickers planned for this day.</div>
            <button onClick={() => onAddTicker(date)} style={{
              background:'transparent', border:`1px solid ${C.border}`, color:'oklch(72% 0.13 195)',
              padding:'7px 20px', borderRadius:3, fontSize:13, fontWeight:600,
              cursor:'pointer', fontFamily:'inherit',
            }}>+ Add first ticker</button>
          </div>
        ) : (
          <div style={{
            display:'flex', flexDirection:'column', gap:1,
            background:C.border,
          }}>
            {dPreps.map(prep => {
              const sc = window.PM_SENT_STYLE[prep.sentiment] || window.PM_SENT_STYLE['Neutral'];
              const tradedHere = dTrades.some(t => t.symbol === prep.symbol);
              const pnl = dTrades.filter(t=>t.symbol===prep.symbol).reduce((s,t)=>s+t.pnl,0);
              const structures = [
                prep.structure1D  && ['1D',  prep.structure1D],
                prep.structure1H  && ['1H',  prep.structure1H],
                prep.structure15m && ['15m', prep.structure15m],
              ].filter(Boolean);

              return (
                <div key={prep.symbol}
                  onClick={() => onOpenTicker(date, prep.symbol)}
                  style={{
                    background: prep.topWatch ? 'oklch(18% 0.025 60 / 0.6)' : C.surface,
                    borderLeft: prep.topWatch ? '3px solid #FFC832' : '3px solid transparent',
                    padding:'20px 24px',
                    display:'grid',
                    gridTemplateColumns:'200px 190px 1fr 140px',
                    gap:20, alignItems:'flex-start',
                    cursor:'pointer',
                    transition:'filter 80ms ease',
                  }}
                  onMouseEnter={e=>e.currentTarget.style.filter='brightness(1.08)'}
                  onMouseLeave={e=>e.currentTarget.style.filter=''}>

                  {/* Col 1: logo + ticker + top-watch toggle */}
                  <div style={{ display:'flex', alignItems:'center', gap:12 }}>
                    <window.TickerLogo symbol={prep.symbol} size={28} />
                    <div style={{ display:'flex', flexDirection:'column', gap:4 }}>
                      <span style={{ fontSize:20, fontWeight:800, color:C.text, letterSpacing:'0.01em' }}>
                        {prep.symbol}
                      </span>
                      <button
                        onClick={e => { e.stopPropagation(); onToggleTopWatch && onToggleTopWatch(date, prep.symbol); }}
                        style={{
                          background: prep.topWatch ? 'rgba(255,200,50,.12)' : 'transparent',
                          border: `1px solid ${prep.topWatch ? 'rgba(255,200,50,.5)' : C.border}`,
                          color: prep.topWatch ? '#FFC832' : C.dim || C.muted,
                          borderRadius: 4, padding: '1px 7px', fontSize: 10, fontWeight: 700,
                          letterSpacing: '0.08em', textTransform: 'uppercase',
                          cursor: 'pointer', fontFamily: 'inherit', transition: 'all 0.15s',
                          alignSelf: 'flex-start',
                        }}>
                        {prep.topWatch ? '★ Top watch' : '☆ Top watch'}
                      </button>
                    </div>
                  </div>

                  {/* Col 2: sentiment dot + label + structure chips */}
                  <div style={{ display:'flex', flexDirection:'column', gap:7, paddingTop:3 }}>
                    <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                      <span style={{ width:9, height:9, borderRadius:'50%', background:sc.dot, flexShrink:0 }} />
                      <span style={{ fontSize:13, color:sc.text, fontWeight:600 }}>
                        {prep.sentiment || '—'}
                      </span>
                    </div>
                    {structures.length > 0 && (
                      <div style={{ display:'flex', gap:4, flexWrap:'wrap' }}>
                        {structures.map(([tf, val]) => (
                          <span key={tf} style={{
                            fontSize:10, color:sc.text, opacity:0.75,
                            background:'rgba(0,0,0,0.3)', borderRadius:3,
                            padding:'2px 6px', fontWeight:600,
                          }}>{tf}: {val}</span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Col 3: gameplan */}
                  <div style={{ display:'flex', flexDirection:'column', gap:8, paddingTop:2 }}>
                    {prep.gameplan ? (
                      <div style={{
                        fontSize:15, color:C.text, lineHeight:1.6, opacity:0.85,
                        overflow:'hidden', textOverflow:'ellipsis',
                        display:'-webkit-box', WebkitLineClamp:3, WebkitBoxOrient:'vertical',
                      }}>{prep.gameplan}</div>
                    ) : (
                      <span style={{ fontSize:15, color:C.dim, fontStyle:'italic' }}>No gameplan</span>
                    )}
                  </div>

                  {/* Col 4: P&L right-aligned */}
                  <div style={{ textAlign:'right', paddingTop:3 }}>
                    {dTrades.length > 0 ? (
                      <span style={{
                        fontSize:15, fontWeight:800, fontVariantNumeric:'tabular-nums',
                        color: !tradedHere ? C.dim : pnl>=0 ? 'rgb(80,200,130)' : 'rgb(235,100,80)',
                      }}>{!tradedHere ? '— not traded' : _fmtPnl(pnl)}</span>
                    ) : (
                      <span style={{ fontSize:13, color:C.dim }}>—</span>
                    )}
                  </div>
                </div>
              );
            })}

            {/* Off-plan tickers — amber rows, same table structure */}
            {tradedNotPlanned.map(sym => (
              <button key={sym}
                onClick={() => onAddTicker(date, sym)}
                style={{
                  background:'oklch(28% 0.06 60 / 0.25)',
                  borderTop:`1px solid oklch(55% 0.10 60 / 0.35)`,
                  padding:'18px 24px',
                  display:'grid', gridTemplateColumns:'200px 190px 1fr 140px',
                  gap:20, alignItems:'center',
                  cursor:'pointer', fontFamily:'inherit', textAlign:'left', border:'none',
                  transition:'filter 80ms ease', width:'100%',
                }}
                onMouseEnter={e=>e.currentTarget.style.filter='brightness(1.12)'}
                onMouseLeave={e=>e.currentTarget.style.filter=''}>
                <div style={{ display:'flex', alignItems:'center', gap:12 }}>
                  <window.TickerLogo symbol={sym} size={28} />
                  <span style={{ fontSize:20, fontWeight:800, color:'oklch(80% 0.13 60)', letterSpacing:'0.01em' }}>{sym}</span>
                </div>
                <div style={{ fontSize:12, color:'oklch(65% 0.10 60)', fontWeight:600 }}>
                  ⚠ Off-plan trade
                </div>
                <div style={{ fontSize:13, color:'oklch(65% 0.10 60)' }}>
                  Traded without a prep — tap to add
                </div>
                <div />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Day summary */}
      {onSavePreps && (
        <div style={{
          borderTop:`1px solid ${C.border}`, flexShrink:0,
          padding:'14px 24px', background:C.surface,
        }}>
          <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom: summaryEditing || summary ? 10 : 0 }}>
            <span style={{ fontSize:10, fontWeight:700, letterSpacing:'0.1em', textTransform:'uppercase', color:C.muted }}>
              Day summary
            </span>
            {!summaryEditing && (
              <>
                <button onClick={() => { setSummaryEditing(true); }} style={{
                  background:'transparent', border:`1px solid ${C.border}`, color:C.muted,
                  padding:'2px 9px', borderRadius:3, fontSize:10, cursor:'pointer', fontFamily:'inherit',
                }}>{summary ? 'Edit' : '+ Write'}</button>
                {!summary && dPreps.length > 0 && (
                  <button onClick={autoGenerate} style={{
                    background:'transparent', border:`1px solid ${C.border}`, color:'oklch(72% 0.13 195)',
                    padding:'2px 9px', borderRadius:3, fontSize:10, cursor:'pointer', fontFamily:'inherit',
                  }}>⚡ Auto-generate</button>
                )}
              </>
            )}
          </div>

          {/* Read mode */}
          {!summaryEditing && summary && (
            <div
              onClick={() => setSummaryEditing(true)}
              style={{
                fontSize:13, color:C.text, lineHeight:1.65, whiteSpace:'pre-wrap',
                cursor:'text', padding:'10px 12px',
                background:C.surface2, border:`1px solid ${C.border}`, borderRadius:4,
              }}>
              {summary}
            </div>
          )}

          {/* Edit mode */}
          {summaryEditing && (
            <div>
              <textarea
                autoFocus
                value={summary}
                onChange={e => setSummary(e.target.value)}
                rows={4}
                placeholder="Overall read for the day — market context, key themes, what you're watching and why…"
                style={{
                  width:'100%', background:C.surface2, border:`1px solid ${C.border}`,
                  color:C.text, borderRadius:4, padding:'10px 12px', fontSize:13,
                  fontFamily:'inherit', resize:'vertical', outline:'none',
                  boxSizing:'border-box', lineHeight:1.65,
                }}
              />
              <div style={{ display:'flex', gap:8, marginTop:8 }}>
                <button onClick={() => saveSummary(summary)} style={{
                  background:'oklch(72% 0.13 195)', color:'#fff', border:'none',
                  borderRadius:4, padding:'6px 16px', fontSize:12, fontWeight:700,
                  cursor:'pointer', fontFamily:'inherit',
                }}>Save</button>
                {dPreps.length > 0 && (
                  <button onClick={autoGenerate} style={{
                    background:'transparent', border:`1px solid ${C.border}`, color:'oklch(72% 0.13 195)',
                    borderRadius:4, padding:'6px 12px', fontSize:12, cursor:'pointer', fontFamily:'inherit',
                  }}>⚡ Re-generate</button>
                )}
                <button onClick={() => { setSummaryEditing(false); setSummary(preps[SUMMARY_KEY]?.text || ''); }} style={{
                  background:'transparent', border:`1px solid ${C.border}`, color:C.muted,
                  borderRadius:4, padding:'6px 12px', fontSize:12, cursor:'pointer', fontFamily:'inherit',
                }}>Cancel</button>
                {summary && (
                  <button onClick={() => saveSummary('')} style={{
                    background:'transparent', border:'none', color:C.dim || C.muted,
                    fontSize:11, cursor:'pointer', fontFamily:'inherit', marginLeft:'auto', opacity:0.6,
                  }}>Clear</button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// PrepCard kept for API compatibility (no longer used by the three main views)
function PrepCard({ prep, traded, tradedPnl, onClick, compact }) {
  const C = window.C;
  const sc = window.PM_SENT_STYLE[prep.sentiment] || window.PM_SENT_STYLE['Neutral'];
  return (
    <div onClick={onClick} style={{
      background:sc.bg, border:`1px solid ${sc.border}`, borderRadius:4,
      padding: compact ? '4px 7px' : '6px 8px',
      cursor:'pointer', display:'flex', flexDirection:'column', gap:3,
      flexShrink:0,
    }}>
      <div style={{ display:'flex', alignItems:'center', gap:6, minWidth:0 }}>
        <window.TickerLogo symbol={prep.symbol} size={compact ? 12 : 14} />
        <span style={{ fontSize: compact ? 11 : 12, fontWeight:700, color:sc.text, letterSpacing:'0.02em' }}>
          {prep.symbol}
        </span>
        {traded !== undefined && (
          <span style={{
            marginLeft:'auto', fontSize:10, fontWeight:700, flexShrink:0,
            color: traded === false ? C.dim : (tradedPnl >= 0 ? 'rgb(80,200,130)' : 'rgb(235,100,80)'),
          }}>{traded === false ? '○' : _fmtPnl(tradedPnl)}</span>
        )}
      </div>
      {prep.sentiment && !compact && (
        <div style={{ fontSize:10, color:sc.text, opacity:0.85, fontWeight:500 }}>
          {prep.sentiment}
        </div>
      )}
      {prep.gameplan && !compact && (
        <div style={{
          fontSize:10, color:C.muted, lineHeight:1.35,
          overflow:'hidden', textOverflow:'ellipsis',
          display:'-webkit-box', WebkitLineClamp:1, WebkitBoxOrient:'vertical',
        }}>{prep.gameplan}</div>
      )}
    </div>
  );
}

Object.assign(window, { PrepCard, MonthView, WeekView, TodayView });
