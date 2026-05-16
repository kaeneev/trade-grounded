// ── PREMARKET MODAL — Notion-style ticker detail page ─────────────────────

// Hoisted out of the parent so input focus survives keystrokes.
function HoverInput({ value, onChange, placeholder, type='text', step }) {
  const C = window.C;
  const [hover, setHover] = React.useState(false);
  const [focus, setFocus] = React.useState(false);
  const active = hover || focus;
  const base = {
    background: active ? C.surface2 : 'transparent',
    border: `1px solid ${active ? C.border : 'transparent'}`,
    color: C.text, padding: '6px 10px', fontSize: 15, outline: 'none',
    fontFamily: 'inherit', borderRadius: 4, width: '100%',
  };
  return (
    <input
      type={type} step={step}
      value={value || ''}
      onChange={onChange}
      placeholder={placeholder}
      onMouseEnter={()=>setHover(true)} onMouseLeave={()=>setHover(false)}
      onFocus={()=>setFocus(true)} onBlur={()=>setFocus(false)}
      style={base}
    />
  );
}

function PillSelect({ value, options, onChange, palette }) {
  const C = window.C;
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef();
  React.useEffect(() => {
    if (!open) return;
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);
  const cur = value && palette[value] ? palette[value] : null;
  return (
    <div ref={ref} style={{ position:'relative', width:'fit-content' }}>
      <button onClick={()=>setOpen(o=>!o)} style={{
        background: cur ? cur.bg : 'transparent',
        border: cur ? `1px solid ${cur.border}` : `1px dashed ${C.border}`,
        color: cur ? cur.text : C.muted,
        padding: '5px 12px', borderRadius: 4, fontSize: 13, fontWeight: 600,
        cursor: 'pointer', fontFamily: 'inherit', display: 'flex',
        alignItems: 'center', gap: 6, letterSpacing: '0.01em',
      }}>
        {cur && <span style={{
          width:6, height:6, borderRadius:'50%', background:cur.dot,
        }}/>}
        {value || 'Empty'}
        <span style={{ opacity: 0.5, marginLeft: 2, fontSize: 10 }}>▾</span>
      </button>
      {open && (
        <div style={{
          position:'absolute', top:'calc(100% + 4px)', left:0, zIndex:10,
          background: C.surface2, border:`1px solid ${C.border}`,
          borderRadius: 5, padding: 4, minWidth: 180,
          boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
        }}>
          {value && (
            <button onClick={()=>{ onChange(''); setOpen(false); }} style={{
              display:'block', width:'100%', textAlign:'left',
              background:'transparent', border:'none', color: C.muted,
              padding: '6px 10px', fontSize: 13, cursor:'pointer',
              fontFamily:'inherit', borderRadius: 3,
            }}
            onMouseEnter={e=>e.currentTarget.style.background=C.surface}
            onMouseLeave={e=>e.currentTarget.style.background='transparent'}>
              Clear
            </button>
          )}
          {options.map(opt => {
            const p = palette[opt];
            return (
              <button key={opt} onClick={()=>{ onChange(opt); setOpen(false); }} style={{
                display:'flex', alignItems:'center', gap:8, width:'100%',
                textAlign:'left', background:'transparent', border:'none',
                padding: '6px 10px', fontSize: 13, cursor:'pointer',
                fontFamily:'inherit', borderRadius: 3, color: C.text,
              }}
              onMouseEnter={e=>e.currentTarget.style.background=C.surface}
              onMouseLeave={e=>e.currentTarget.style.background='transparent'}>
                <span style={{
                  background: p.bg, border: `1px solid ${p.border}`,
                  color: p.text, padding: '3px 10px', borderRadius: 3,
                  fontSize: 12, fontWeight: 600,
                }}>{opt}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

const navBtnStyle = (C, disabled) => ({
  background:'transparent', border:`1px solid ${C.border}`, color: disabled ? C.dim : C.text,
  width: 24, height: 24, borderRadius: 3, cursor: disabled ? 'default' : 'pointer',
  fontSize: 14, lineHeight: 1, display:'flex', alignItems:'center', justifyContent:'center',
  opacity: disabled ? 0.4 : 1, fontFamily: 'inherit',
});

function PremarketModal({ date, symbol, prep, dayTrades, onChange, onDelete, onClose, onPrev, onNext }) {
  const { useEffect } = React;
  const C = window.C;

  const tradedTrades = dayTrades.filter(t => t.symbol === symbol);
  const tradedPnl = tradedTrades.reduce((s,t)=>s+t.pnl, 0);
  const dayObj = window.PM.fromISO(date);
  const dayLabel = dayObj.toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric',
  });

  // Hot keys: Esc to close; ←/→ between adjacent tickers same day
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft' && onPrev) onPrev();
      else if (e.key === 'ArrowRight' && onNext) onNext();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, onPrev, onNext]);

  const labelStyle = {
    fontSize: 13, fontWeight: 600, color: C.muted,
    letterSpacing: '0.01em', display: 'flex', alignItems: 'center', gap: 6,
    minWidth: 148, paddingTop: 6,
  };
  const propRow = {
    display: 'grid', gridTemplateColumns: '148px 1fr', alignItems: 'start',
    gap: 16, padding: '9px 0',
  };

  return (
    <div onClick={(e)=>{ if (e.target===e.currentTarget) onClose(); }}
      style={{
        position:'fixed', inset:0, background:'rgba(0,0,0,0.78)', zIndex: 900,
        display:'flex', alignItems:'flex-start', justifyContent:'center',
        padding:'48px 24px 24px', overflowY:'auto',
      }}>

      <div style={{
        background: C.surface, border:`1px solid ${C.border}`, borderRadius: 8,
        width: '100%', maxWidth: 720, display:'flex', flexDirection:'column',
        boxShadow:'0 16px 64px rgba(0,0,0,0.65)', overflow:'hidden',
      }}>

        {/* Top bar */}
        <div style={{
          display:'flex', alignItems:'center', justifyContent:'space-between',
          padding:'10px 14px', borderBottom:`1px solid ${C.border}`,
        }}>
          <div style={{ display:'flex', alignItems:'center', gap:6 }}>
            <button onClick={onPrev} disabled={!onPrev} style={navBtnStyle(C, !onPrev)} title="Previous (←)">‹</button>
            <button onClick={onNext} disabled={!onNext} style={navBtnStyle(C, !onNext)} title="Next (→)">›</button>
            <span style={{ marginLeft:6, fontSize:13, color:C.muted, letterSpacing:'0.02em' }}>
              {dayLabel}
            </span>
          </div>
          <div style={{ display:'flex', alignItems:'center', gap:6 }}>
            <button onClick={onDelete} style={{
              background:'transparent', border:`1px solid ${C.border}`, color: C.muted,
              padding:'4px 10px', borderRadius:3, fontSize:11, cursor:'pointer',
              fontFamily:'inherit',
            }}>Delete</button>
            <button onClick={onClose} style={{
              background:'transparent', border:'none', color: C.muted,
              fontSize: 18, cursor:'pointer', padding: '0 6px', lineHeight: 1,
            }}>✕</button>
          </div>
        </div>

        {/* Notion-style header: big logo + ticker title */}
        <div style={{ padding: '40px 56px 16px' }}>
          <div style={{
            width: 76, height: 76, borderRadius: 8, overflow:'hidden',
            background: C.surface2, marginBottom: 14, display:'flex',
            alignItems:'center', justifyContent:'center',
          }}>
            <window.TickerLogo symbol={symbol} size={76} />
          </div>
          <h1 style={{
            fontSize: 40, fontWeight: 800, color: C.text, letterSpacing:'-0.01em',
            lineHeight: 1.1, marginBottom: 18,
          }}>{symbol}</h1>

          {/* Outcome banner */}
          {tradedTrades.length > 0 ? (
            <div style={{
              display:'inline-flex', alignItems:'center', gap:10,
              background: C.bg, border:`1px solid ${C.border}`, borderRadius: 4,
              padding:'7px 12px', marginBottom: 8,
            }}>
              <span style={{
                width:8, height:8, borderRadius:'50%',
                background: tradedPnl>=0 ? 'rgb(80,200,130)' : 'rgb(235,100,80)',
              }}/>
              <span style={{ fontSize:13, color: C.muted, fontWeight:500 }}>
                Traded {tradedTrades.length}× ·
              </span>
              <span style={{
                fontSize:14, fontWeight:800,
                color: tradedPnl>=0 ? 'rgb(80,200,130)' : 'rgb(235,100,80)',
              }}>
                {window.PM.fmtSign(tradedPnl)}
              </span>
            </div>
          ) : (
            <div style={{
              display:'inline-flex', alignItems:'center', gap:8,
              background: 'transparent', border:`1px dashed ${C.border}`, borderRadius: 4,
              padding:'7px 12px', marginBottom: 8,
            }}>
              <span style={{ width:8, height:8, borderRadius:'50%', background: C.dim }}/>
              <span style={{ fontSize:13, color: C.muted, fontWeight:500 }}>
                Planned · not traded
              </span>
            </div>
          )}
        </div>

        {/* Properties */}
        <div style={{ padding: '0 56px 16px' }}>
          <div style={{
            fontSize: 12, color: C.muted, fontWeight: 600,
            textTransform: 'uppercase', letterSpacing: '0.08em',
            marginBottom: 8, marginTop: 8,
          }}>Properties</div>

          <div style={propRow}>
            <span style={labelStyle}>📊 1D Structure</span>
            <PillSelect value={prep.structure1D} options={window.PM_STRUCTURES}
              palette={window.PM_STRUCT_STYLE}
              onChange={v=>onChange('structure1D', v)} />
          </div>
          <div style={propRow}>
            <span style={labelStyle}>📊 1H Structure</span>
            <PillSelect value={prep.structure1H} options={window.PM_STRUCTURES}
              palette={window.PM_STRUCT_STYLE}
              onChange={v=>onChange('structure1H', v)} />
          </div>
          <div style={propRow}>
            <span style={labelStyle}>📊 15m Structure</span>
            <PillSelect value={prep.structure15m} options={window.PM_STRUCTURES}
              palette={window.PM_STRUCT_STYLE}
              onChange={v=>onChange('structure15m', v)} />
          </div>
          <div style={propRow}>
            <span style={labelStyle}>🎯 Sentiment</span>
            <PillSelect value={prep.sentiment} options={window.PM_SENTIMENTS}
              palette={window.PM_SENT_STYLE}
              onChange={v=>onChange('sentiment', v)} />
          </div>
          <div style={propRow}>
            <span style={labelStyle}>📍 Key Levels</span>
            <HoverInput value={prep.keyLevels}
              onChange={e=>onChange('keyLevels', e.target.value)}
              placeholder="PDH 472.10 · PDL 467.30 · ATH 478" />
          </div>
        </div>

        {/* Gameplan section */}
        <div style={{ padding: '8px 56px 16px' }}>
          <div style={{
            display:'flex', alignItems:'center', gap:6, fontSize: 15,
            color: C.text, fontWeight: 700, marginBottom: 8,
          }}>
            <span>🎯</span><span>Gameplan</span>
          </div>
          <textarea
            value={prep.gameplan || ''}
            onChange={e=>onChange('gameplan', e.target.value)}
            rows={6}
            placeholder="What's the plan today? Key levels, scenarios, triggers, invalidation…"
            style={{
              width:'100%', background:'transparent', border:'none',
              color: C.text, padding:'4px 0', fontSize: 16,
              fontFamily:'inherit', resize:'vertical', outline:'none',
              lineHeight: 1.7,
            }}
          />
        </div>

        {/* Trades taken */}
        {tradedTrades.length > 0 && (
          <div style={{ padding: '8px 56px 32px' }}>
            <div style={{
              display:'flex', alignItems:'center', gap:6, fontSize: 15,
              color: C.text, fontWeight: 700, marginBottom: 8,
            }}>
              <span>📈</span><span>Trades Taken</span>
              <span style={{ marginLeft:'auto', fontSize: 12, color: C.muted, fontWeight: 500 }}>
                Day total: <strong style={{
                  color: tradedPnl>=0 ? 'rgb(80,200,130)' : 'rgb(235,100,80)',
                }}>{window.PM.fmtSign(tradedPnl)}</strong>
              </span>
            </div>
            <div style={{
              background: C.bg, border:`1px solid ${C.border}`, borderRadius: 4,
              overflow:'hidden',
            }}>
              {tradedTrades.map((t, i) => {
                const isWin = t.pnl > 50, isLoss = t.pnl < -50;
                return (
                  <div key={t.id} style={{
                    display:'grid', gridTemplateColumns: '64px 1fr 88px 88px',
                    gap:12, alignItems:'center', padding:'9px 14px', fontSize:13,
                    borderBottom: i<tradedTrades.length-1 ? `1px solid ${C.border}` : 'none',
                  }}>
                    <span style={{ color:C.muted, fontVariantNumeric:'tabular-nums' }}>
                      {(t.openTime||'').slice(0,5)}
                    </span>
                    <span style={{ color:C.text, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{t.desc}</span>
                    <span style={{ color: C.muted, textTransform: 'uppercase', fontSize: 12 }}>
                      {t.qty}× {t.side}
                    </span>
                    <span style={{
                      textAlign:'right', fontWeight:700, fontVariantNumeric:'tabular-nums',
                      color: isWin?'rgb(80,200,130)':isLoss?'rgb(235,100,80)':C.muted,
                    }}>{window.PM.fmtSign(t.pnl)}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Footer hint */}
        <div style={{
          padding: '10px 56px 16px', borderTop:`1px solid ${C.border}`,
          fontSize: 11, color: C.dim, display:'flex', gap:14,
          letterSpacing: '0.04em', textTransform: 'uppercase', fontWeight: 600,
        }}>
          <span>Esc to close</span>
          <span>← → between tickers</span>
          <span>Auto-saved</span>
        </div>
      </div>
    </div>
  );
}

Object.assign(window, { PremarketModal });
