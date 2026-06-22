// ── HomeTab — modular draggable widgets (GridStack) ──────────────────────────
// Depends on: window.C, window.BE_THRESHOLD, Chart.js, GridStack loaded globally

const { useState, useEffect, useRef, useMemo, useCallback } = React;
const BE = 50;
const getC = () => window.C;

// ── Helpers ────────────────────────────────────────────────────────────────────
const fmt$ = (v, digits=0) => { const abs=Math.abs(v); const s=abs>=1000?'$'+(abs/1000).toFixed(1)+'k':'$'+abs.toFixed(digits); return v<0?'-'+s:s; };
const fmtSign = v => (v>=0?'+':'')+fmt$(v);
const fmtFull = v => { const abs=Math.abs(v); const s='$'+abs.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}); return v<0?'-'+s:s; };
const fmtPct  = v => (v===null||v===undefined||isNaN(v))?'—':v.toFixed(1)+'%';
const pnlCol  = v => { const C=getC(); return v>BE?C.green:v<-BE?C.red:C.muted; };
const wrCol   = v => { const C=getC(); return v>=40?C.green:v>=33?'#5ABCCC':C.red; };

function fullStats(trades) {
  if (!trades.length) return null;
  const wins=trades.filter(t=>t.pnl>BE), losses=trades.filter(t=>t.pnl<-BE), be=trades.filter(t=>Math.abs(t.pnl)<=BE);
  const totalPnL=trades.reduce((s,t)=>s+t.pnl,0);
  const winPnL=wins.reduce((s,t)=>s+t.pnl,0), lossPnL=losses.reduce((s,t)=>s+t.pnl,0);
  const avgWin=wins.length?winPnL/wins.length:0, avgLoss=losses.length?lossPnL/losses.length:0;
  const profitFactor=lossPnL?+(Math.abs(winPnL/lossPnL)).toFixed(2):null;
  const largestWin=wins.length?Math.max(...wins.map(t=>t.pnl)):0;
  const largestLoss=losses.length?Math.min(...losses.map(t=>t.pnl)):0;
  const decisive=wins.length+losses.length;
  const winRate=decisive?wins.length/decisive*100:0;
  const lossRate=decisive?losses.length/decisive*100:0;
  const expectancy=avgWin*(winRate/100)+avgLoss*(lossRate/100);
  const longs=trades.filter(t=>t.side==='long').length, shorts=trades.filter(t=>t.side==='short').length;
  let cum=0,peak=0,maxDD=0;
  [...trades].sort((a,b)=>a.date.localeCompare(b.date)).forEach(t=>{cum+=t.pnl;if(cum>peak)peak=cum;maxDD=Math.max(maxDD,peak-cum);});
  const winLossRatio=losses.length?+(Math.abs(avgWin/avgLoss)).toFixed(2):null;
  return {totalPnL,wins:wins.length,losses:losses.length,be:be.length,total:trades.length,
    winRate,avgWin,avgLoss,profitFactor,largestWin,largestLoss,
    avgPnL:totalPnL/trades.length,expectancy,maxDD:-maxDD,winLossRatio,
    longPct:trades.length?longs/trades.length*100:0,shortPct:trades.length?shorts/trades.length*100:0};
}

function bySymbol(trades) {
  const m={};
  trades.forEach(t=>{(m[t.symbol]=m[t.symbol]||{pnl:0,wins:0,losses:0,count:0});
    m[t.symbol].pnl+=t.pnl;m[t.symbol].count++;
    if(t.pnl>BE)m[t.symbol].wins++;else if(t.pnl<-BE)m[t.symbol].losses++;});
  return Object.entries(m).map(([symbol,d])=>({symbol,...d,winRate:d.count?(d.wins/d.count)*100:0})).sort((a,b)=>a.symbol.localeCompare(b.symbol));
}

// ── Widget shell ───────────────────────────────────────────────────────────────
// Header left side has .gs-drag-handle (cursor:grab), right side is interactive buttons
function Widget({title, children, headerRight, style={}, bodyStyle={}}) {
  const C = getC();
  return (
    <div style={{background:C.surface,border:`1px solid ${C.border}`,borderRadius:3,
      display:'flex',flexDirection:'column',height:'100%',...style}}>
      <div style={{display:'flex',alignItems:'center',height:38,
        background:C.surface2,borderBottom:`1px solid ${C.border}`,flexShrink:0}}>
        <div className="gs-drag-handle" style={{flex:1,display:'flex',alignItems:'center',
          height:'100%',padding:'0 14px',cursor:'grab'}}>
          <span style={{fontSize:10,fontWeight:700,textTransform:'uppercase',
            letterSpacing:'0.1em',color:'#5ABCCC'}}>{title}</span>
        </div>
        {headerRight && (
          <div style={{padding:'0 10px',display:'flex',alignItems:'center',gap:6}}>
            {headerRight}
          </div>
        )}
      </div>
      <div style={{flex:1,overflowY:'auto',overflowX:'hidden',minHeight:0,...bodyStyle}}>
        {children}
      </div>
    </div>
  );
}

// ── Pill ───────────────────────────────────────────────────────────────────────
function Pill({label,active,onClick}) {
  const C = getC();
  return <button onClick={onClick} style={{background:active?C.surface:'transparent',border:`1px solid ${active?C.border:'transparent'}`,borderRadius:20,color:active?C.text:C.muted,padding:'2px 10px',fontSize:11,fontWeight:active?700:400,cursor:'pointer',fontFamily:'Barlow',transition:'all 0.15s'}}>{label}</button>;
}

// ── TRADE FILTER MODAL ─────────────────────────────────────────────────────────
// Reusable modal: shows a subset of trades with 7D/14D/MTD/MAX filter pills.
// Portals itself to document.body so it works even inside portaled widgets.
function TradeFilterModal({title, context, initialTrades, onClose}) {
  const C = getC();
  const [range, setRange] = useState('MAX');

  const localISO = d => {
    const y=d.getFullYear(), m=String(d.getMonth()+1).padStart(2,'0'), day=String(d.getDate()).padStart(2,'0');
    return `${y}-${m}-${day}`;
  };

  const filtered = useMemo(()=>{
    if (range==='MAX') return initialTrades;
    const today=new Date(), cutoff=new Date(today);
    if (range==='7D')  cutoff.setDate(today.getDate()-7);
    else if (range==='14D') cutoff.setDate(today.getDate()-14);
    else if (range==='MTD') cutoff.setDate(1);
    const cutStr=localISO(cutoff);
    return initialTrades.filter(t=>t.date>=cutStr);
  },[initialTrades,range]);

  const totalPnl = filtered.reduce((s,t)=>s+t.pnl,0);
  const wins     = filtered.filter(t=>t.pnl>BE).length;
  const wr       = filtered.length ? (wins/filtered.length*100) : 0;
  const sorted   = useMemo(()=>[...filtered].sort((a,b)=>b.date.localeCompare(a.date)||(b.openTime||'').localeCompare(a.openTime||'')),[filtered]);

  useEffect(()=>{
    const onKey=e=>{ if(e.key==='Escape') onClose(); };
    document.addEventListener('keydown',onKey);
    return ()=>document.removeEventListener('keydown',onKey);
  },[]);

  const thStyle={background:C.surface2,color:C.muted,padding:'8px 12px',textAlign:'left',fontSize:10,fontWeight:700,textTransform:'uppercase',letterSpacing:'0.08em',borderBottom:`1px solid ${C.border}`,whiteSpace:'nowrap'};
  const tdStyle=(extra={})=>({padding:'9px 12px',fontSize:13,fontVariantNumeric:'tabular-nums',...extra});

  return ReactDOM.createPortal(
    <div style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.72)',zIndex:1000,display:'flex',alignItems:'center',justifyContent:'center',padding:20}}
      onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
      <div style={{background:C.surface,border:`1px solid ${C.border}`,borderRadius:6,width:'100%',maxWidth:780,maxHeight:'86vh',display:'flex',flexDirection:'column',overflow:'hidden',boxShadow:'0 8px 40px rgba(0,0,0,0.5)'}}>
        {/* Header */}
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'14px 20px',borderBottom:`1px solid ${C.border}`,flexShrink:0}}>
          <div>
            <div style={{fontSize:15,fontWeight:800,letterSpacing:'-0.01em',color:C.text}}>{title}</div>
            {context&&<div style={{fontSize:11,color:C.muted,marginTop:2}}>{context}</div>}
          </div>
          <div style={{display:'flex',alignItems:'center',gap:10}}>
            <div style={{display:'flex',gap:3}}>
              {['7D','14D','MTD','MAX'].map(r=>(
                <button key={r} onClick={()=>setRange(r)}
                  style={{background:range===r?C.surface2:'transparent',border:`1px solid ${range===r?C.border:'transparent'}`,borderRadius:20,color:range===r?C.text:C.muted,padding:'3px 10px',fontSize:11,fontWeight:range===r?700:400,cursor:'pointer',fontFamily:'Barlow'}}>
                  {r}
                </button>
              ))}
            </div>
            <button onClick={onClose} style={{background:'none',border:'none',color:C.muted,fontSize:18,cursor:'pointer',padding:'2px 8px',lineHeight:1,borderRadius:2}}>✕</button>
          </div>
        </div>
        {/* Stats bar */}
        <div style={{display:'flex',gap:24,padding:'10px 20px',borderBottom:`1px solid ${C.border}`,flexShrink:0,fontSize:12}}>
          <span style={{color:C.muted}}>{filtered.length} trade{filtered.length!==1?'s':''}</span>
          <span style={{color:wrCol(wr),fontWeight:700}}>{wr.toFixed(0)}% win rate</span>
          <span style={{color:pnlCol(totalPnl),fontWeight:800}}>{fmtSign(totalPnl)} net P&L</span>
        </div>
        {/* Table */}
        <div style={{flex:1,overflowY:'auto',overflowX:'auto'}}>
          <table style={{width:'100%',borderCollapse:'collapse',fontSize:13,whiteSpace:'nowrap'}}>
            <thead>
              <tr>
                <th style={thStyle}>Date</th>
                <th style={thStyle}>Time</th>
                <th style={thStyle}>Symbol</th>
                <th style={thStyle}>Side</th>
                <th style={thStyle}>Qty</th>
                <th style={thStyle}>Avg Entry</th>
                <th style={thStyle}>Avg Exit</th>
                <th style={thStyle}>Fees</th>
                <th style={thStyle}>Net P&L</th>
              </tr>
            </thead>
            <tbody>
              {sorted.length===0&&(
                <tr><td colSpan={9} style={{padding:'20px 12px',color:C.muted,fontSize:12,textAlign:'center'}}>No trades in this period.</td></tr>
              )}
              {sorted.map((t,i)=>{
                const isWin=t.pnl>BE, isLoss=t.pnl<-BE;
                const pnlColor=isWin?C.green:isLoss?C.red:C.muted;
                return (
                  <tr key={t.id||i} style={{borderBottom:`1px solid ${C.border}`,background:isWin?'rgba(93,184,120,0.04)':isLoss?'rgba(224,100,80,0.04)':'transparent'}}
                    onMouseEnter={e=>e.currentTarget.style.filter='brightness(1.1)'}
                    onMouseLeave={e=>e.currentTarget.style.filter=''}>
                    <td style={tdStyle({color:C.muted})}>{t.date}</td>
                    <td style={tdStyle({color:C.muted})}>{t.openTime||'—'}</td>
                    <td style={tdStyle({fontWeight:800,color:C.text,letterSpacing:'0.03em'})}>
                      <div style={{display:'flex',alignItems:'center',gap:7}}>
                        {window.TickerLogo&&<window.TickerLogo symbol={t.symbol} size={18} />}
                        {t.symbol}
                      </div>
                    </td>
                    <td style={tdStyle()}>
                      <span style={{fontSize:10,fontWeight:700,padding:'2px 7px',borderRadius:2,background:t.side==='long'?'rgba(93,184,120,0.12)':'rgba(224,100,80,0.12)',color:t.side==='long'?C.green:C.red}}>{t.side.toUpperCase()}</span>
                    </td>
                    <td style={tdStyle({color:C.text})}>{t.qty}</td>
                    <td style={tdStyle({color:C.text})}>${t.entryPrice.toFixed(2)}</td>
                    <td style={tdStyle({color:C.text})}>${t.exitPrice.toFixed(2)}</td>
                    <td style={tdStyle({color:C.muted})}>({`$${t.fees.toFixed(2)}`})</td>
                    <td style={tdStyle({fontWeight:800,color:pnlColor})}>{fmtSign(t.pnl)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>,
    document.body
  );
}

// ── STATISTICS WIDGET ──────────────────────────────────────────────────────────

// Static metric definitions — outside component so references are stable
const SEC_DEFS = [
  { key:'TOTAL_TRADES', label:'TOTAL TRADES',  getValue:s=>s.total||0,                          getColor:()=>getC().text  },
  { key:'WINS',         label:'WINS',           getValue:s=>s.wins||0,                           getColor:()=>getC().green },
  { key:'LOSSES',       label:'LOSSES',         getValue:s=>s.losses||0,                         getColor:()=>getC().red   },
  { key:'AVG_WIN',      label:'AVG WIN',        getValue:s=>fmtFull(s.avgWin||0),               getColor:()=>getC().green },
  { key:'AVG_LOSS',     label:'AVG LOSS',       getValue:s=>fmtFull(Math.abs(s.avgLoss||0)),    getColor:()=>getC().red   },
  { key:'AVG_PNL',      label:'AVG P&L',        getValue:s=>fmtFull(s.avgPnL||0),              getColor:s=>pnlCol(s.avgPnL||0) },
  { key:'LARGEST_WIN',  label:'LARGEST WIN',    getValue:s=>fmtFull(s.largestWin||0),           getColor:()=>getC().green },
  { key:'LARGEST_LOSS', label:'LARGEST LOSS',   getValue:s=>fmtFull(Math.abs(s.largestLoss||0)),getColor:()=>getC().red   },
  { key:'EXPECTANCY',   label:'EXPECTANCY',     getValue:s=>fmtFull(s.expectancy||0),           getColor:s=>pnlCol(s.expectancy||0) },
  { key:'MAX_DD',       label:'MAX DRAWDOWN',   getValue:s=>fmtFull(Math.abs(s.maxDD||0)),      getColor:()=>getC().red   },
  { key:'LONG_PCT',     label:'LONG %',         getValue:s=>fmtPct(s.longPct),                  getColor:()=>getC().text  },
  { key:'SHORT_PCT',    label:'SHORT %',        getValue:s=>fmtPct(s.shortPct),                 getColor:()=>getC().text  },
];
const SEC_DEFAULT_ORDER = SEC_DEFS.map(d=>d.key);

// ── Stats Config Modal — portaled outside GridStack so DnD works freely ─────
function StatsConfigModal({secOrder, secHidden, onReorder, onToggle, onClose}) {
  const C = getC();
  const dragKey  = useRef(null);
  const dropKey  = useRef(null);
  const [dragging,   setDragging]   = useState(null);
  const [dropTarget, setDropTarget] = useState(null);

  useEffect(()=>{ const h=e=>{if(e.key==='Escape')onClose();}; document.addEventListener('keydown',h); return()=>document.removeEventListener('keydown',h); },[]);

  const onDS = (key,e)=>{ e.stopPropagation(); dragKey.current=key; setDragging(key); };
  const onDE = (key)  =>{ dropKey.current=key; setDropTarget(key); };
  const onDD = ()     =>{
    const from=dragKey.current, to=dropKey.current;
    if (from&&to&&from!==to) {
      const next=[...secOrder], fi=next.indexOf(from), ti=next.indexOf(to);
      if (fi>=0&&ti>=0){ next.splice(fi,1); next.splice(ti,0,from); onReorder(next); }
    }
    dragKey.current=dropKey.current=null; setDragging(null); setDropTarget(null);
  };
  const moveUp = key=>{ const n=[...secOrder],i=n.indexOf(key); if(i>0){[n[i-1],n[i]]=[n[i],n[i-1]];onReorder(n);} };
  const moveDn = key=>{ const n=[...secOrder],i=n.indexOf(key); if(i<n.length-1){[n[i],n[i+1]]=[n[i+1],n[i]];onReorder(n);} };

  const items = secOrder.map(k=>SEC_DEFS.find(d=>d.key===k)).filter(Boolean);

  return ReactDOM.createPortal(
    <div style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.68)',zIndex:1000,
      display:'flex',alignItems:'center',justifyContent:'center',padding:20}}
      onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
      <div style={{background:C.surface,border:`1px solid ${C.border}`,borderRadius:6,
        width:'min(440px, calc(100vw - 24px))',maxHeight:'82vh',display:'flex',flexDirection:'column',
        boxShadow:'0 8px 40px rgba(0,0,0,0.55)',overflow:'hidden'}}>

        {/* Modal header */}
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',
          padding:'13px 18px',borderBottom:`1px solid ${C.border}`,flexShrink:0}}>
          <span style={{fontSize:13,fontWeight:800,color:C.text,letterSpacing:'-0.01em'}}>Configure Metrics</span>
          <div style={{display:'flex',gap:12,alignItems:'center'}}>
            <span style={{fontSize:10,color:C.dim}}>Drag ⠿ or ↑↓ to reorder</span>
            <button onClick={onClose} style={{background:'none',border:'none',color:C.muted,fontSize:18,cursor:'pointer',padding:'0 2px',lineHeight:1}}>✕</button>
          </div>
        </div>

        {/* Draggable list */}
        <div style={{flex:1,overflowY:'auto'}}>
          {items.map((def,i)=>{
            const hidden    = secHidden.has(def.key);
            const isDragging= dragging===def.key;
            const isTarget  = dropTarget===def.key && dragging!==def.key;
            return (
              <div key={def.key}
                draggable
                onDragStart={e=>onDS(def.key,e)}
                onDragEnter={()=>onDE(def.key)}
                onDragEnd={onDD}
                onDragOver={e=>e.preventDefault()}
                style={{display:'flex',alignItems:'center',gap:10,padding:'10px 18px',
                  borderBottom:`1px solid ${C.border}`,
                  borderLeft:isTarget?'2px solid #5ABCCC':'2px solid transparent',
                  background:isTarget?'oklch(22% 0.020 200/0.4)':isDragging?'oklch(15% 0.008 250)':'transparent',
                  opacity:isDragging?0.35:1,cursor:'grab',transition:'background 0.1s, opacity 0.1s',
                  userSelect:'none'}}>
                <span style={{fontSize:14,color:C.dim,flexShrink:0,lineHeight:1}}>⠿</span>
                <span style={{flex:1,fontSize:11,fontWeight:700,letterSpacing:'0.06em',
                  textTransform:'uppercase',
                  color:hidden?C.dim:C.text,
                  textDecoration:hidden?'line-through':'none'}}>{def.label}</span>
                <div style={{display:'flex',gap:1,flexShrink:0}}>
                  <button onClick={()=>moveUp(def.key)} disabled={i===0}
                    style={{background:'none',border:'none',color:i===0?C.dim:C.muted,
                      cursor:i===0?'default':'pointer',fontSize:12,padding:'3px 5px',lineHeight:1,borderRadius:2}}>↑</button>
                  <button onClick={()=>moveDn(def.key)} disabled={i===items.length-1}
                    style={{background:'none',border:'none',color:i===items.length-1?C.dim:C.muted,
                      cursor:i===items.length-1?'default':'pointer',fontSize:12,padding:'3px 5px',lineHeight:1,borderRadius:2}}>↓</button>
                </div>
                <button onClick={()=>onToggle(def.key)}
                  style={{background:hidden?'transparent':C.surface2,
                    border:`1px solid ${hidden?C.border:'#5ABCCC55'}`,borderRadius:20,
                    color:hidden?C.dim:'#5ABCCC',fontSize:10,fontWeight:700,
                    padding:'3px 11px',cursor:'pointer',fontFamily:'Barlow',minWidth:50,flexShrink:0}}>
                  {hidden?'Show':'Hide'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>,
    document.body
  );
}

function StatsWidget({trades}) {
  const C = getC();
  const [filter, setFilter] = useState('all');
  const [monthFilter, setMonthFilter] = useState('');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [layout, setLayout] = useState(()=>{
    const v = localStorage.getItem('stats_layout');
    return ['2x6','6x2','3x4','4x3'].includes(v) ? v : '2x6';
  });
  const [showConfig, setShowConfig] = useState(false);
  const [hoveredKey, setHoveredKey] = useState(null);

  // ── Modular SEC state ────────────────────────────────────────────────────
  const [secOrder, setSecOrder] = useState(()=>{
    try {
      const saved = JSON.parse(localStorage.getItem('stats_sec_order')||'null');
      if (Array.isArray(saved) && saved.length && saved.every(k=>SEC_DEFAULT_ORDER.includes(k))) return saved;
    } catch {}
    return SEC_DEFAULT_ORDER;
  });
  const [secHidden, setSecHidden] = useState(()=>{
    try {
      const saved = JSON.parse(localStorage.getItem('stats_sec_hidden')||'[]');
      return new Set(Array.isArray(saved)?saved:[]);
    } catch { return new Set(); }
  });

  const saveSecOrder = order => { setSecOrder(order); localStorage.setItem('stats_sec_order',JSON.stringify(order)); };
  const toggleHide = key => {
    const next = new Set(secHidden);
    next.has(key) ? next.delete(key) : next.add(key);
    setSecHidden(new Set(next));
    localStorage.setItem('stats_sec_hidden',JSON.stringify([...next]));
  };

  // ── Data ─────────────────────────────────────────────────────────────────
  const months = useMemo(()=>[...new Set(trades.map(t=>t.date.slice(0,7)))].sort().reverse(),[trades]);
  const filtered = useMemo(()=>{
    if (filter==='ytd') { const yr=new Date().getFullYear()+''; return trades.filter(t=>t.date.startsWith(yr)); }
    if (filter==='month'&&monthFilter) return trades.filter(t=>t.date.startsWith(monthFilter));
    if (filter==='custom') return trades.filter(t=>{
      if(customFrom && t.date<customFrom) return false;
      if(customTo && t.date>customTo) return false;
      return true;
    });
    return trades;
  },[trades,filter,monthFilter,customFrom,customTo]);
  const s = useMemo(()=>fullStats(filtered)||{},[filtered]);

  // Rule-compliance streak — reads from Session Log tab's session_logs,
  // matching exactly what is shown on the Session Log tab.
  const streak = useMemo(()=>{
    let logs=[];
    try { logs=JSON.parse(localStorage.getItem('session_logs')||'[]').sort((a,b)=>b.date.localeCompare(a.date)); } catch {}
    if (!logs.length) return {n:0,type:'none'};
    // Count consecutive 'yes' from most recent (good streak)
    let n=0;
    for (const l of logs) { if (l.result==='yes') n++; else break; }
    if (n>0) return {n,type:'win'};
    // Count consecutive non-yes (losing streak)
    let ln=0;
    for (const l of logs) { if (l.result!=='yes') ln++; else break; }
    return ln>0 ? {n:ln,type:'loss'} : {n:0,type:'none'};
  },[filtered]);

  const cycleLayout = () => {
    const order=['2x6','3x4','4x3','6x2'], next=order[(order.indexOf(layout)+1)%4];
    setLayout(next); localStorage.setItem('stats_layout',next);
  };
  const layoutConfig = {'2x6':{cols:6,fontSize:15},'6x2':{cols:2,fontSize:22},'3x4':{cols:4,fontSize:18},'4x3':{cols:3,fontSize:20}};
  const {cols, fontSize:secFontSize} = layoutConfig[layout];

  const streakEmoji = streak.type==='win'?'🔥':streak.type==='loss'?'⛔':'';
  const HERO = [
    {label:'Net P&L',        value:fmtFull(s.totalPnL||0),                             color:pnlCol(s.totalPnL||0)},
    {label:'Win Rate',       value:fmtPct(s.winRate),                                   color:wrCol(s.winRate||0)},
    {label:'Profit Factor',  value:s.profitFactor??'—',                                 color:(s.profitFactor??0)>=1?C.green:C.red},
    {label:'Win/Loss Ratio', value:s.winLossRatio!=null?s.winLossRatio+'R':'—',         color:(s.winLossRatio??0)>=1?C.green:C.red},
    {label:'Rule Streak',    value:streak.n>0?`${streak.n} ${streakEmoji}`:'—',         color:streak.type==='win'?C.green:streak.type==='loss'?C.red:C.muted},
  ];

  const visibleSec = secOrder.filter(k=>!secHidden.has(k)).map(k=>SEC_DEFS.find(d=>d.key===k)).filter(Boolean);

  return (
    <>
    <div style={{background:C.surface,border:`1px solid ${C.border}`,borderRadius:3,
      height:'100%',display:'flex',flexDirection:'column',overflow:'hidden'}}>

      {/* Header */}
      <div style={{display:'flex',alignItems:'center',height:38,
        background:C.surface2,borderBottom:`1px solid ${C.border}`,flexShrink:0}}>
        <div className="gs-drag-handle" style={{display:'flex',alignItems:'center',
          height:'100%',padding:'0 14px',cursor:'grab',minWidth:100}}>
          <span style={{fontSize:10,fontWeight:700,textTransform:'uppercase',
            letterSpacing:'0.1em',color:'#5ABCCC'}}>Statistics</span>
        </div>
        <div style={{display:'flex',gap:3,alignItems:'center',padding:'0 10px',marginLeft:'auto',flexWrap:'wrap'}}>
          <Pill label="All"    active={filter==='all'}    onClick={()=>setFilter('all')} />
          <Pill label="YTD"    active={filter==='ytd'}    onClick={()=>setFilter('ytd')} />
          <Pill label="Month"  active={filter==='month'}  onClick={()=>setFilter('month')} />
          <Pill label="Custom" active={filter==='custom'} onClick={()=>setFilter('custom')} />
          {filter==='month'&&(
            <select value={monthFilter} onChange={e=>setMonthFilter(e.target.value)}
              style={{background:C.surface2,border:`1px solid ${C.border}`,borderRadius:20,color:C.text,fontSize:11,padding:'2px 8px',outline:'none',fontFamily:'Barlow'}}>
              {months.map(m=><option key={m} value={m}>{new Date(m+'-01').toLocaleString('en-US',{month:'short',year:'numeric'})}</option>)}
            </select>
          )}
          {filter==='custom'&&(
            <>
              <input type="date" value={customFrom} onChange={e=>setCustomFrom(e.target.value)}
                style={{background:C.surface2,border:`1px solid ${C.border}`,borderRadius:20,color:C.text,fontSize:11,padding:'2px 8px',outline:'none',fontFamily:'Barlow',colorScheme:'dark'}} />
              <span style={{color:C.muted,fontSize:11}}>–</span>
              <input type="date" value={customTo} onChange={e=>setCustomTo(e.target.value)}
                style={{background:C.surface2,border:`1px solid ${C.border}`,borderRadius:20,color:C.text,fontSize:11,padding:'2px 8px',outline:'none',fontFamily:'Barlow',colorScheme:'dark'}} />
            </>
          )}
          <button onClick={cycleLayout} style={{background:'none',border:`1px solid ${C.border}`,borderRadius:20,
            color:'#5ABCCC',fontSize:11,fontWeight:700,padding:'2px 10px',cursor:'pointer',fontFamily:'Barlow'}}>
            {layout}
          </button>
          <button onClick={()=>setShowConfig(v=>!v)} title="Configure metrics"
            style={{background:showConfig?'oklch(18% 0.012 250)':'none',
              border:`1px solid ${showConfig?'#5ABCCC':C.border}`,borderRadius:20,
              color:showConfig?'#5ABCCC':C.muted,fontSize:13,padding:'0px 9px',
              cursor:'pointer',fontFamily:'Barlow',lineHeight:'22px'}}>⚙</button>
        </div>
      </div>

      <div style={{flex:1,overflowY:'auto',minHeight:0}}>

        {/* Hero — 5 stats */}
        <div className="stats-hero" style={{display:'grid',gridTemplateColumns:'repeat(5,1fr)',borderBottom:`1px solid ${C.border}`}}>
          {HERO.map((item,i)=>(
            <div key={item.label} style={{padding:'16px 20px',borderRight:i<4?`1px solid ${C.border}`:'none'}}>
              <div style={{fontSize:10,fontWeight:700,textTransform:'uppercase',letterSpacing:'0.1em',
                color:C.muted,marginBottom:8}}>{item.label}</div>
              <div style={{fontSize:34,fontWeight:900,lineHeight:1,letterSpacing:'-0.03em',
                color:item.color,whiteSpace:'nowrap'}}>{item.value}</div>
            </div>
          ))}
        </div>

        {/* Secondary — modular mini-cards; hover to reveal ✕ hide button */}
        <div style={{display:'grid',gridTemplateColumns:`repeat(${cols},1fr)`,gap:1,background:C.border}}>
          {visibleSec.map(def=>{
            const isHovered = hoveredKey===def.key;
            return (
              <div key={def.key}
                onMouseEnter={()=>setHoveredKey(def.key)}
                onMouseLeave={()=>setHoveredKey(null)}
                style={{background:C.surface,padding:'14px',textAlign:'center',position:'relative'}}>
                {isHovered&&(
                  <button onClick={()=>toggleHide(def.key)}
                    style={{position:'absolute',top:4,right:5,background:'none',border:'none',
                      color:C.muted,fontSize:10,cursor:'pointer',padding:'1px 3px',
                      lineHeight:1,borderRadius:2}}>✕</button>
                )}
                <div style={{fontSize:9,fontWeight:700,textTransform:'uppercase',letterSpacing:'0.07em',
                  color:C.muted,marginBottom:7,whiteSpace:'nowrap',overflow:'hidden',
                  textOverflow:'ellipsis'}}>{def.label}</div>
                <div style={{fontSize:secFontSize,fontWeight:800,letterSpacing:'-0.01em',
                  color:def.getColor(s)}}>{def.getValue(s)}</div>
              </div>
            );
          })}
        </div>

      </div>
    </div>

    {/* Config modal — portaled outside GridStack so HTML5 DnD works */}
    {showConfig && ReactDOM.createPortal(
      <StatsConfigModal
        secOrder={secOrder}
        secHidden={secHidden}
        onReorder={saveSecOrder}
        onToggle={toggleHide}
        onClose={()=>setShowConfig(false)}
      />,
      document.body
    )}
    </>
  );
}

// ── EQUITY CHART WIDGET ────────────────────────────────────────────────────────
function EquityWidget({trades, startBal}) {
  const C = getC();
  const canvasRef = useRef(null);
  const chartRef  = useRef(null);
  const [mode, setMode]   = useState('value');
  const [range, setRange] = useState('MAX');
  const [monthLabel, setMonthLabel] = useState('MTD');
  const [showMonthDrop, setShowMonthDrop] = useState(false);
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo]     = useState('');
  const [zoomWindow, setZoomWindow] = useState(null); // {start,end} indices into filtered data | null
  const zoomWindowRef = useRef(null);

  const sorted = useMemo(()=>[...trades].sort((a,b)=>a.date.localeCompare(b.date)),[trades]);
  const allEquity = useMemo(()=>{ let cum=startBal||0; return sorted.map(t=>{cum+=t.pnl;return{date:t.date,val:parseFloat(cum.toFixed(2))};});},[sorted,startBal]);
  const availMonths = useMemo(()=>[...new Set(allEquity.map(e=>e.date.slice(0,7)))].sort().reverse(),[allEquity]);

  const filterEquity = useCallback((r)=>{
    if (/^\d{4}-\d{2}$/.test(r)) return allEquity.filter(e=>e.date.startsWith(r));
    if(r==='CUSTOM'){
      const from=customFrom, to=customTo;
      if(!from&&!to) return allEquity;
      return allEquity.filter(e=>((!from||e.date>=from)&&(!to||e.date<=to)));
    }
    const today=new Date(), cutoff=new Date();
    if(r==='7D')cutoff.setDate(today.getDate()-7);
    else if(r==='14D')cutoff.setDate(today.getDate()-14);
    else if(r==='YTD'){cutoff.setMonth(0);cutoff.setDate(1);}
    else return allEquity;
    const f=allEquity.filter(e=>e.date>=cutoff.toISOString().slice(0,10));
    return f.length?f:allEquity;
  },[allEquity,customFrom,customTo]);

  const getPerfBase = useCallback((r)=>{
    let cutStr;
    if(/^\d{4}-\d{2}$/.test(r))cutStr=r+'-01';
    else if(r==='7D'){const c=new Date();c.setDate(c.getDate()-7);cutStr=c.toISOString().slice(0,10);}
    else if(r==='14D'){const c=new Date();c.setDate(c.getDate()-14);cutStr=c.toISOString().slice(0,10);}
    else if(r==='YTD')cutStr=new Date().getFullYear()+'-01-01';
    else if(r==='CUSTOM')cutStr=customFrom||null;
    else return startBal||allEquity[0]?.val||0;
    if(!cutStr) return startBal||allEquity[0]?.val||0;
    const before=allEquity.filter(e=>e.date<cutStr);
    return before.length?before[before.length-1].val:startBal||allEquity[0]?.val||0;
  },[allEquity,startBal,customFrom]);

  const [statDisplay, setStatDisplay] = useState({value:'—',label:'Current balance',color:'#5ABCCC'});

  // Reset zoom whenever the range or mode changes
  useEffect(()=>{ setZoomWindow(null); zoomWindowRef.current=null; },[range,mode]);

  useEffect(()=>{
    if (!canvasRef.current||!allEquity.length) return;
    zoomWindowRef.current=null; // clear any stale zoom on chart rebuild
    if (chartRef.current){chartRef.current.destroy();chartRef.current=null;}
    const data=filterEquity(range), base=getPerfBase(range), isPerf=mode==='performance';
    const vals=isPerf?data.map(e=>base?parseFloat(((e.val-base)/Math.abs(base)*100).toFixed(2)):0):data.map(e=>e.val);
    const last=vals[vals.length-1]??0, baseVal=isPerf?0:(startBal||0);
    const color=last>=baseVal?'rgb(93,184,120)':'rgb(224,100,80)';
    setStatDisplay({
      value:isPerf?`${last>=0?'+':''}${last.toFixed(2)}%`:fmtFull(data[data.length-1]?.val??0),
      label:isPerf?'Total return':'Current balance', color,
    });
    const ctx=canvasRef.current.getContext('2d');
    chartRef.current=new Chart(ctx,{
      type:'line',
      data:{labels:data.map(e=>e.date),datasets:[{
        data:vals,borderWidth:2,pointRadius:0,pointHoverRadius:0,fill:true,tension:0.3,
        ...(isPerf?{borderColor:color,segment:{borderColor:c=>c.p1.parsed.y<0?'rgb(224,100,80)':'rgb(93,184,120)'},backgroundColor:'transparent'}:
          {borderColor:color,backgroundColor:color==='rgb(93,184,120)'?'rgba(93,184,120,0.08)':'rgba(224,100,80,0.08)'}),
      }]},
      plugins:isPerf?[{id:'pg',beforeDraw(chart){
        const{scales,chartArea,ctx:c}=chart;
        if(!scales?.y||!chartArea)return;
        const yZ=scales.y.getPixelForValue(0),{top,bottom}=chartArea;
        const t=Math.max(0,Math.min(1,(yZ-top)/(bottom-top)));
        const g=c.createLinearGradient(0,top,0,bottom);
        if(t>0){g.addColorStop(0,'rgba(93,184,120,0.13)');g.addColorStop(Math.max(0,t-0.001),'rgba(93,184,120,0.01)');}
        if(t<1){g.addColorStop(Math.min(1,t+0.001),'rgba(224,100,80,0.01)');g.addColorStop(1,'rgba(224,100,80,0.13)');}
        chart.data.datasets[0].backgroundColor=g;
      }}]:[],
      options:{responsive:true,maintainAspectRatio:false,
        plugins:{legend:{display:false},tooltip:{enabled:false}},
        scales:{x:{display:false},y:{grid:{color:'oklch(18% 0.012 250)'},ticks:{color:'oklch(40% 0.008 250)',font:{family:'Barlow',size:11},callback:v=>isPerf?(v>=0?'+':'')+v.toFixed(1)+'%':fmtFull(v)},border:{display:false}}}}
    });
    const wrap=canvasRef.current.parentElement;
    wrap.querySelectorAll('.eq-hair,.eq-tip').forEach(e=>e.remove());
    const hair=document.createElement('canvas');
    hair.className='eq-hair';
    hair.style.cssText='position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none';
    wrap.appendChild(hair);
    const tip=document.createElement('div');
    tip.className='eq-tip';
    tip.style.cssText='position:absolute;pointer-events:none;display:none;background:oklch(14% 0.012 250);border:1px solid oklch(24% 0.014 250);border-radius:3px;padding:8px 14px;white-space:nowrap;z-index:10;';
    wrap.appendChild(tip);
    const onMove=evt=>{
      const rect=canvasRef.current.getBoundingClientRect(),chart=chartRef.current;
      if(!chart)return;
      const ca=chart.chartArea,xS=chart.scales.x;
      let nearest=0,minD=Infinity;
      for(let i=0;i<vals.length;i++){const px=xS.getPixelForValue(i),d=Math.abs(px-(evt.clientX-rect.left));if(d<minD){minD=d;nearest=i;}}
      const px=xS.getPixelForValue(nearest),py=chart.scales.y.getPixelForValue(vals[nearest]),v=vals[nearest];
      const dateStr=new Date(data[nearest].date+'T12:00:00').toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric',year:'numeric'});
      hair.width=rect.width;hair.height=rect.height;
      const hc=hair.getContext('2d');hc.clearRect(0,0,hair.width,hair.height);
      hc.beginPath();hc.moveTo(px,ca.top);hc.lineTo(px,ca.bottom);
      hc.strokeStyle='rgba(145,151,174,0.35)';hc.lineWidth=1;hc.setLineDash([4,3]);hc.stroke();hc.setLineDash([]);
      const dc=isPerf?(v<0?'rgb(224,100,80)':'rgb(93,184,120)'):color;
      hc.beginPath();hc.arc(px,py,4,0,Math.PI*2);hc.fillStyle=dc;hc.fill();
      hc.strokeStyle='oklch(10% 0.012 250)';hc.lineWidth=2;hc.stroke();
      const tv=isPerf?`${v>=0?'+':''}${v.toFixed(2)}%`:fmtFull(v);
      tip.innerHTML=`<div style="font-size:10px;color:oklch(55% 0.010 250);margin-bottom:3px">${dateStr}</div><div style="font-size:15px;font-weight:800;color:${dc}">${tv}</div>`;
      tip.style.display='block';
      const tipW=160,left=px+14>rect.width-tipW?px-tipW-14:px+14;
      tip.style.left=left+'px';tip.style.top=Math.max(ca.top,py-30)+'px';
    };
    const onLeave=()=>{tip.style.display='none';hair.getContext('2d').clearRect(0,0,hair.width,hair.height);};
    const onWheel=(evt)=>{
      evt.preventDefault();
      const total=data.length;
      if(total<3||!chartRef.current?.chartArea)return;
      const cur=zoomWindowRef.current??{start:0,end:total};
      const curLen=cur.end-cur.start;
      const rect=canvasRef.current.getBoundingClientRect();
      const ca=chartRef.current.chartArea;
      const xFrac=Math.max(0,Math.min(1,(evt.clientX-rect.left-ca.left)/(ca.right-ca.left)));
      const zoomIn=evt.deltaY<0;
      const factor=zoomIn?1/1.15:1.15;
      let newLen=Math.round(curLen*factor);
      newLen=Math.max(2,Math.min(total,newLen));
      const pivot=cur.start+xFrac*curLen;
      let newStart=Math.round(pivot-xFrac*newLen);
      let newEnd=newStart+newLen;
      if(newStart<0){newStart=0;newEnd=Math.min(total,newLen);}
      if(newEnd>total){newEnd=total;newStart=Math.max(0,total-newLen);}
      const next=(newStart<=0&&newEnd>=total)?null:{start:newStart,end:newEnd};
      zoomWindowRef.current=next;
      setZoomWindow(next);
      // Update chart directly — no React rebuild needed
      const vis=next?data.slice(next.start,next.end):data;
      const newVals=isPerf?vis.map(e=>base?parseFloat(((e.val-base)/Math.abs(base)*100).toFixed(2)):0):vis.map(e=>e.val);
      chartRef.current.data.labels=vis.map(e=>e.date);
      chartRef.current.data.datasets[0].data=newVals;
      if(!isPerf){
        const last2=newVals[newVals.length-1]??0;
        const c2=last2>=(startBal||0)?'rgb(93,184,120)':'rgb(224,100,80)';
        chartRef.current.data.datasets[0].borderColor=c2;
        chartRef.current.data.datasets[0].backgroundColor=c2==='rgb(93,184,120)'?'rgba(93,184,120,0.08)':'rgba(224,100,80,0.08)';
      }
      chartRef.current.update('none');
      const lastV=newVals[newVals.length-1]??0;
      const newC=lastV>=(isPerf?0:startBal||0)?'rgb(93,184,120)':'rgb(224,100,80)';
      setStatDisplay({value:isPerf?`${lastV>=0?'+':''}${lastV.toFixed(2)}%`:fmtFull(vis[vis.length-1]?.val??0),label:isPerf?'Total return':'Current balance',color:newC});
    };
    canvasRef.current.addEventListener('mousemove',onMove);
    canvasRef.current.addEventListener('mouseleave',onLeave);
    canvasRef.current.addEventListener('wheel',onWheel,{passive:false});
    return ()=>{
      canvasRef.current?.removeEventListener('mousemove',onMove);
      canvasRef.current?.removeEventListener('mouseleave',onLeave);
      canvasRef.current?.removeEventListener('wheel',onWheel);
    };
  },[allEquity,range,mode,customFrom,customTo]);

  const RANGES=['7D','14D','MTD','YTD','MAX','CUSTOM'];
  const monthNames=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const headerRight=(
    <>
      <button onClick={()=>setMode('value')} style={{background:'none',border:'none',color:mode==='value'?C.text:C.muted,fontSize:12,fontWeight:mode==='value'?700:400,cursor:'pointer',fontFamily:'Barlow',padding:'0 2px'}}>Value</button>
      <span style={{color:C.border}}>|</span>
      <button onClick={()=>setMode('performance')} style={{background:'none',border:'none',color:mode==='performance'?C.text:C.muted,fontSize:12,fontWeight:mode==='performance'?700:400,cursor:'pointer',fontFamily:'Barlow',padding:'0 2px'}}>Performance</button>
    </>
  );

  return (
    <Widget title="Equity Chart" headerRight={headerRight} bodyStyle={{display:'flex',flexDirection:'column',overflowY:'hidden'}}>
      <div style={{padding:'14px 20px 6px',flexShrink:0}}>
        <div style={{fontSize:28,fontWeight:800,letterSpacing:'-0.02em',color:statDisplay.color,lineHeight:1}}>{statDisplay.value}</div>
        <div style={{fontSize:12,color:C.muted,marginTop:3}}>{statDisplay.label}</div>
      </div>
      {zoomWindow&&(()=>{
        const bd=filterEquity(range);
        const fromDate=bd[zoomWindow.start]?.date;
        const toDate=bd[Math.min(zoomWindow.end-1,bd.length-1)]?.date;
        const fmt=d=>d?new Date(d+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric'}):'';
        const resetZoom=()=>{
          zoomWindowRef.current=null;setZoomWindow(null);
          if(!chartRef.current)return;
          const bd2=filterEquity(range),base2=getPerfBase(range),isP=mode==='performance';
          const v2=isP?bd2.map(e=>base2?parseFloat(((e.val-base2)/Math.abs(base2)*100).toFixed(2)):0):bd2.map(e=>e.val);
          chartRef.current.data.labels=bd2.map(e=>e.date);
          chartRef.current.data.datasets[0].data=v2;
          if(!isP){const l=v2[v2.length-1]??0;const c2=l>=(startBal||0)?'rgb(93,184,120)':'rgb(224,100,80)';chartRef.current.data.datasets[0].borderColor=c2;chartRef.current.data.datasets[0].backgroundColor=c2==='rgb(93,184,120)'?'rgba(93,184,120,0.08)':'rgba(224,100,80,0.08)';}
          chartRef.current.update('none');
          const lv=v2[v2.length-1]??0;const nc=lv>=(isP?0:startBal||0)?'rgb(93,184,120)':'rgb(224,100,80)';
          setStatDisplay({value:isP?`${lv>=0?'+':''}${lv.toFixed(2)}%`:fmtFull(bd2[bd2.length-1]?.val??0),label:isP?'Total return':'Current balance',color:nc});
        };
        return(
          <div style={{display:'flex',alignItems:'center',gap:10,padding:'2px 20px 4px',flexShrink:0}}>
            <span style={{fontSize:11,color:C.muted,fontVariantNumeric:'tabular-nums'}}>{fmt(fromDate)} – {fmt(toDate)}</span>
            <button onClick={resetZoom} style={{background:'none',border:'none',color:'#5ABCCC',fontSize:11,fontWeight:600,cursor:'pointer',fontFamily:'Barlow',padding:0,letterSpacing:'0.02em'}}>Reset zoom</button>
          </div>
        );
      })()}
      <div style={{position:'relative',flex:1,minHeight:80,padding:'0 8px'}}>
        <canvas ref={canvasRef} style={{width:'100%',height:'100%',display:'block'}} />
      </div>
      <div style={{display:'flex',alignItems:'center',justifyContent:'space-evenly',padding:'6px 0',borderTop:`1px solid ${C.border}`,flexShrink:0}}>
        {RANGES.map(r=>{
          if (r==='MTD') return (
            <div key="MTD" style={{position:'relative',flex:1,textAlign:'center'}}>
              <button onClick={()=>setShowMonthDrop(v=>!v)}
                style={{background:/^\d{4}-\d{2}$/.test(range)?C.surface2:'transparent',border:'none',color:/^\d{4}-\d{2}$/.test(range)||range==='MTD'?C.text:C.muted,fontSize:12,fontWeight:700,cursor:'pointer',fontFamily:'Barlow',padding:'4px 8px',borderRadius:20}}>
                {monthLabel}
              </button>
              {showMonthDrop&&(
                <div style={{position:'absolute',bottom:'calc(100% + 6px)',left:'50%',transform:'translateX(-50%)',background:C.surface2,border:`1px solid ${C.border}`,borderRadius:3,padding:4,zIndex:50,minWidth:120,boxShadow:'0 -8px 24px rgba(0,0,0,0.45)'}}>
                  {availMonths.map(m=>{const[y,mo]=m.split('-');return(
                    <button key={m} onClick={()=>{setRange(m);setMonthLabel(`${monthNames[+mo-1]} ${y}`);setShowMonthDrop(false);}}
                      style={{display:'block',width:'100%',background:'none',border:'none',color:C.muted,fontSize:12,fontWeight:600,textAlign:'left',padding:'7px 12px',borderRadius:3,cursor:'pointer',fontFamily:'Barlow'}}>
                      {monthNames[+mo-1]} {y}
                    </button>);
                  })}
                </div>
              )}
            </div>
          );
          if (r==='CUSTOM') {
            const active=range==='CUSTOM';
            return <button key="CUSTOM" onClick={()=>{setRange('CUSTOM');setMonthLabel('MTD');setShowMonthDrop(false);}}
              style={{flex:1,background:active?C.surface2:'transparent',border:'none',color:active?C.text:C.muted,fontSize:12,fontWeight:active?700:400,padding:'4px 8px',borderRadius:20,cursor:'pointer',fontFamily:'Barlow'}}>Custom</button>;
          }
          const active=range===r;
          return <button key={r} onClick={()=>{setRange(r);setMonthLabel('MTD');setShowMonthDrop(false);}}
            style={{flex:1,background:active?C.surface2:'transparent',border:'none',color:active?C.text:C.muted,fontSize:12,fontWeight:active?700:400,padding:'4px 8px',borderRadius:20,cursor:'pointer',fontFamily:'Barlow'}}>{r}</button>;
        })}
      </div>
      {range==='CUSTOM'&&(
        <div style={{display:'flex',alignItems:'center',gap:8,padding:'6px 14px 8px',borderTop:`1px solid ${C.border}`,flexShrink:0}}>
          <span style={{fontSize:11,color:C.muted,whiteSpace:'nowrap'}}>From</span>
          <input type="date" value={customFrom} onChange={e=>setCustomFrom(e.target.value)}
            style={{flex:1,background:C.surface2,border:`1px solid ${C.border}`,borderRadius:4,color:C.text,fontSize:11,fontFamily:'Barlow',padding:'3px 6px',colorScheme:'dark'}} />
          <span style={{fontSize:11,color:C.muted,whiteSpace:'nowrap'}}>To</span>
          <input type="date" value={customTo} onChange={e=>setCustomTo(e.target.value)}
            style={{flex:1,background:C.surface2,border:`1px solid ${C.border}`,borderRadius:4,color:C.text,fontSize:11,fontFamily:'Barlow',padding:'3px 6px',colorScheme:'dark'}} />
        </div>
      )}
    </Widget>
  );
}

// ── PERFORMANCE BY SYMBOL ──────────────────────────────────────────────────────
function SymbolWidget({trades}) {
  const C = getC();
  const [sort, setSort]       = useState({col:'pnl',dir:-1});
  const [selected, setSelected] = useState(null);
  const data   = useMemo(()=>bySymbol(trades),[trades]);
  const sorted = useMemo(()=>[...data].sort((a,b)=>{
    const av=a[sort.col],bv=b[sort.col];
    return typeof av==='string'?sort.dir*av.localeCompare(bv):sort.dir*(av-bv);
  }),[data,sort]);

  const symTrades = useMemo(()=>
    selected ? trades.filter(t=>t.symbol===selected) : []
  ,[trades,selected]);

  const sortBtns=[{col:'pnl',label:'P&L'},{col:'winRate',label:'Win %'},{col:'count',label:'Trades'},{col:'symbol',label:'A–Z'}];
  const headerRight=(
    <div style={{display:'flex',gap:3}}>
      {sortBtns.map(b=>(
        <Pill key={b.col} label={b.label} active={sort.col===b.col}
          onClick={()=>setSort(s=>s.col===b.col?{col:b.col,dir:-s.dir}:{col:b.col,dir:b.col==='symbol'?1:-1})} />
      ))}
    </div>
  );

  return (
    <>
      <Widget title="Performance by Symbol" headerRight={headerRight}>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(160px,1fr))',gap:1,background:C.border}}>
          {sorted.map(r=>{
            const winPct=r.count?r.wins/r.count:0, lossPct=r.count?r.losses/r.count:0, bePct=1-winPct-lossPct;
            return (
              <div key={r.symbol}
                onClick={()=>setSelected(r.symbol)}
                style={{background:C.surface,padding:'14px 16px',display:'flex',flexDirection:'column',gap:10,cursor:'pointer',transition:'filter 0.1s'}}
                onMouseEnter={e=>e.currentTarget.style.filter='brightness(1.15)'}
                onMouseLeave={e=>e.currentTarget.style.filter=''}>
                <div style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between'}}>
                  <div style={{display:'flex',alignItems:'center',gap:8}}>
                    {window.TickerLogo && <window.TickerLogo symbol={r.symbol} size={28} />}
                    <span style={{fontSize:20,fontWeight:900,letterSpacing:'0.02em',color:C.text,lineHeight:1}}>{r.symbol}</span>
                  </div>
                  <span style={{fontSize:14,fontWeight:800,color:pnlCol(r.pnl),letterSpacing:'-0.01em',lineHeight:1,marginTop:2}}>{fmtSign(r.pnl)}</span>
                </div>
                <div style={{height:3,borderRadius:2,overflow:'hidden',display:'flex',gap:1}}>
                  <div style={{flex:winPct,background:'rgb(93,184,120)',borderRadius:2}} />
                  <div style={{flex:bePct,background:'oklch(35% 0.008 250)',borderRadius:2}} />
                  <div style={{flex:lossPct,background:'rgb(224,100,80)',borderRadius:2}} />
                </div>
                <div style={{display:'flex',justifyContent:'space-between',fontSize:11,color:C.muted}}>
                  <span style={{color:wrCol(r.winRate),fontWeight:700}}>{r.winRate.toFixed(0)}% W</span>
                  <span>{r.count} trades</span>
                  <span><span style={{color:'rgb(93,184,120)'}}>{r.wins}W</span> <span style={{color:'rgb(224,100,80)'}}>{r.losses}L</span></span>
                </div>
              </div>
            );
          })}
        </div>
      </Widget>
      {selected && ReactDOM.createPortal(
        <TradeFilterModal
          title={selected}
          context="Performance by Symbol"
          initialTrades={symTrades}
          onClose={()=>setSelected(null)}
        />,
        document.body
      )}
    </>
  );
}

// ── NET DAILY P&L WIDGET ───────────────────────────────────────────────────────
function NetDailyPnLWidget({trades}) {
  const C = getC();
  const canvasRef = useRef(null);
  const chartRef  = useRef(null);

  const dailyData = useMemo(()=>{
    const m={};
    trades.forEach(t=>{ m[t.date]=(m[t.date]||0)+t.pnl; });
    return Object.entries(m).map(([date,pnl])=>({date,pnl:parseFloat(pnl.toFixed(2))})).sort((a,b)=>a.date.localeCompare(b.date));
  },[trades]);

  const stats = useMemo(()=>{
    if (!dailyData.length) return null;
    const pnls=dailyData.map(d=>d.pnl);
    const avg=pnls.reduce((s,v)=>s+v,0)/pnls.length;
    const best=Math.max(...pnls), worst=Math.min(...pnls);
    const greenDays=pnls.filter(p=>p>BE).length;
    return {avg,best,worst,greenDays,redDays:pnls.filter(p=>p<-BE).length,total:pnls.length};
  },[dailyData]);

  useEffect(()=>{
    if (!canvasRef.current||!dailyData.length) return;
    if (chartRef.current){chartRef.current.destroy();chartRef.current=null;}
    const recent=dailyData.slice(-30);
    chartRef.current=new Chart(canvasRef.current,{
      type:'bar',
      data:{
        labels:recent.map(d=>d.date.slice(5)),
        datasets:[{
          data:recent.map(d=>d.pnl),
          backgroundColor:recent.map(d=>d.pnl>=0?'rgba(93,184,120,0.7)':'rgba(224,100,80,0.7)'),
          borderRadius:2,borderSkipped:false,
        }]
      },
      options:{
        responsive:true,maintainAspectRatio:false,
        plugins:{legend:{display:false},tooltip:{callbacks:{label:ctx=>fmtFull(ctx.raw)}}},
        scales:{
          x:{display:false},
          y:{grid:{color:'oklch(18% 0.012 250)'},ticks:{color:'oklch(40% 0.008 250)',font:{family:'Barlow',size:10},callback:v=>fmt$(v)},border:{display:false}}
        }
      }
    });
    return ()=>{if(chartRef.current){chartRef.current.destroy();chartRef.current=null;}};
  },[dailyData]);

  if (!stats) return <Widget title="Net Daily P&L"><div style={{padding:20,color:getC().muted,fontSize:12}}>No data yet.</div></Widget>;

  return (
    <Widget title="Net Daily P&L" bodyStyle={{display:'flex',flexDirection:'column',overflowY:'hidden'}}>
      <div style={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',borderBottom:`1px solid ${C.border}`,flexShrink:0}}>
        {[['Avg / Day',fmtSign(stats.avg),pnlCol(stats.avg)],['Best Day','+'+fmt$(stats.best),C.green],['Worst Day',fmt$(Math.abs(stats.worst)),C.red]].map(([label,val,col])=>(
          <div key={label} style={{padding:'12px 14px',borderRight:label!=='Worst Day'?`1px solid ${C.border}`:'none'}}>
            <div style={{fontSize:9,fontWeight:700,textTransform:'uppercase',letterSpacing:'0.08em',color:C.muted,marginBottom:5}}>{label}</div>
            <div style={{fontSize:18,fontWeight:800,color:col,letterSpacing:'-0.01em'}}>{val}</div>
          </div>
        ))}
      </div>
      <div style={{display:'flex',gap:16,padding:'8px 14px',borderBottom:`1px solid ${C.border}`,flexShrink:0,fontSize:11}}>
        <span style={{color:C.green,fontWeight:700}}>{stats.greenDays} green days</span>
        <span style={{color:C.red,fontWeight:700}}>{stats.redDays} red days</span>
        <span style={{color:C.muted}}>{stats.total} total</span>
      </div>
      <div style={{position:'relative',flex:1,minHeight:60,padding:'8px 6px'}}>
        <canvas ref={canvasRef} style={{width:'100%',height:'100%',display:'block'}} />
      </div>
    </Widget>
  );
}

// ── TRADE TIME PERFORMANCE ─────────────────────────────────────────────────────
function TradeTimeWidget({trades}) {
  const C = getC();
  const [selectedSlot, setSelectedSlot] = useState(null);

  const slotData = useMemo(()=>{
    const m={};
    trades.forEach(t=>{
      if (!t.openTime) return;
      const [hh,mm] = t.openTime.split(':').map(Number);
      const slot = hh * 60 + Math.floor(mm / 15) * 15; // minutes since midnight, floored to 15m
      if (!m[slot]) m[slot]={pnl:0,wins:0,losses:0,count:0};
      m[slot].pnl+=t.pnl; m[slot].count++;
      if(t.pnl>BE)m[slot].wins++; else if(t.pnl<-BE)m[slot].losses++;
    });
    return Object.entries(m)
      .map(([slot,d])=>({slot:parseInt(slot),winRate:d.count?d.wins/d.count*100:0,...d}))
      .sort((a,b)=>a.slot-b.slot);
  },[trades]);

  const fmtSlot = mins => {
    const h=Math.floor(mins/60), m=mins%60;
    const ampm=h>=12?'PM':'AM', h12=h%12||12;
    return `${h12}:${String(m).padStart(2,'0')} ${ampm}`;
  };

  const slotTrades = useMemo(()=>
    selectedSlot !== null ? trades.filter(t=>{
      if (!t.openTime) return false;
      const [hh,mm] = t.openTime.split(':').map(Number);
      return hh*60 + Math.floor(mm/15)*15 === selectedSlot;
    }) : []
  ,[trades,selectedSlot]);

  return (
    <>
      <Widget title="Trade Time Performance">
        <table style={{width:'100%',borderCollapse:'collapse',fontSize:12}}>
          <thead>
            <tr>
              {['Window','Trades','Win %','P&L'].map(h=>(
                <th key={h} style={{background:C.surface2,color:C.muted,fontSize:9,fontWeight:700,textTransform:'uppercase',
                  letterSpacing:'0.08em',padding:'7px 12px',textAlign:'left',
                  borderBottom:`1px solid ${C.border}`,whiteSpace:'nowrap'}}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {slotData.map(r=>(
              <tr key={r.slot} style={{borderBottom:`1px solid ${C.border}`,cursor:'pointer'}}
                onClick={()=>setSelectedSlot(r.slot)}
                onMouseEnter={e=>e.currentTarget.style.background=C.surface2}
                onMouseLeave={e=>e.currentTarget.style.background='transparent'}>
                <td style={{padding:'8px 12px',color:C.text,fontWeight:600,fontVariantNumeric:'tabular-nums',whiteSpace:'nowrap'}}>
                  {fmtSlot(r.slot)}
                </td>
                <td style={{padding:'8px 12px',color:C.muted}}>{r.count}</td>
                <td style={{padding:'8px 12px',fontWeight:700,color:wrCol(r.winRate)}}>{r.winRate.toFixed(0)}%</td>
                <td style={{padding:'8px 12px',fontWeight:700,color:pnlCol(r.pnl)}}>{fmtSign(r.pnl)}</td>
              </tr>
            ))}
            {!slotData.length && (
              <tr><td colSpan={4} style={{padding:'16px 12px',color:C.muted,fontSize:12}}>No open-time data yet.</td></tr>
            )}
          </tbody>
        </table>
      </Widget>
      {selectedSlot !== null && ReactDOM.createPortal(
        <TradeFilterModal
          title={`${fmtSlot(selectedSlot)} – ${fmtSlot(selectedSlot+15)}`}
          context="Trade Time Performance"
          initialTrades={slotTrades}
          onClose={()=>setSelectedSlot(null)}
        />,
        document.body
      )}
    </>
  );
}

// ── MINI P&L CALENDAR ──────────────────────────────────────────────────────────
function MiniCalendarWidget({trades}) {
  const C = getC();
  const [viewDate, setViewDate]   = useState(()=>new Date());
  const [selectedDay, setSelectedDay] = useState(null);
  const year=viewDate.getFullYear(), month=viewDate.getMonth();

  const dailyPnl = useMemo(()=>{
    const m={};
    trades.forEach(t=>{ m[t.date]=(m[t.date]||0)+t.pnl; });
    return m;
  },[trades]);

  // Group trades by date for the day modal
  const byDateTrades = useMemo(()=>{
    const m={};
    trades.forEach(t=>{ (m[t.date]=m[t.date]||[]).push(t); });
    return m;
  },[trades]);

  // Monthly P&L total for the header
  const monthKey = `${year}-${String(month+1).padStart(2,'0')}`;
  const monthlyPnl = useMemo(()=>
    trades.filter(t=>t.date.startsWith(monthKey)).reduce((s,t)=>s+t.pnl,0)
  ,[trades,monthKey]);
  const hasMonthTrades = trades.some(t=>t.date.startsWith(monthKey));

  const cells = useMemo(()=>{
    const firstDow=new Date(year,month,1).getDay(); // 0=Sun
    const padCount=firstDow===0?4:firstDow-1; // align to Mon
    const result=Array(padCount).fill(null);
    const daysInMonth=new Date(year,month+1,0).getDate();
    for(let d=1;d<=daysInMonth;d++){
      const dow=new Date(year,month,d).getDay();
      if(dow>=1&&dow<=5){
        result.push(`${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`);
      }
    }
    return result;
  },[year,month]);

  const today=new Date().toISOString().slice(0,10);
  const monthLabel=viewDate.toLocaleString('en-US',{month:'long',year:'numeric'});

  const navBtn=(dir)=>(
    <button onClick={()=>setViewDate(d=>{const n=new Date(d);n.setMonth(d.getMonth()+dir);return n;})}
      style={{background:'none',border:'none',color:C.muted,cursor:'pointer',fontSize:16,padding:'0 4px',lineHeight:1}}>
      {dir<0?'‹':'›'}
    </button>
  );

  // Tiered tonal-fill helper — returns CSS-variable strings for bg / border / pnl-text.
  // Day-number and trade-count captions use fixed --text-primary / --text-muted so they
  // are never tinted by the ramp.
  const pnlCellTokens = (pnl) => {
    if (pnl == null || Math.abs(pnl) <= BE)
      return { bg:'var(--surface-cell-empty)', border:'var(--border-cell)', text:'var(--text-primary)' };
    const tier = Math.abs(pnl) < 250 ? 1 : Math.abs(pnl) < 750 ? 2 : Math.abs(pnl) < 1500 ? 3 : 4;
    const ramp = pnl > 0 ? 'gain' : 'loss';
    return {
      bg:     `var(--${ramp}-${tier}-bg)`,
      border: `var(--${ramp}-${tier}-border)`,
      text:   `var(--${ramp}-${tier}-text)`,
    };
  };

  const isCurrentMonth = year===new Date().getFullYear() && month===new Date().getMonth();

  return (
    <>
      <Widget title="P&L Calendar" headerRight={
        <div style={{display:'flex',alignItems:'center',gap:4}}>
          {!isCurrentMonth && (
            <button onClick={()=>setViewDate(new Date())}
              style={{background:'none',border:`1px solid ${C.border}`,borderRadius:20,
                color:'#5ABCCC',fontSize:10,fontWeight:700,padding:'2px 8px',
                cursor:'pointer',fontFamily:'Barlow',letterSpacing:'0.04em',marginRight:2}}>
              Today
            </button>
          )}
          {navBtn(-1)}
          <span style={{fontSize:11,color:C.text,fontWeight:600,minWidth:110,textAlign:'center'}}>{monthLabel}</span>
          {navBtn(1)}
          {hasMonthTrades&&(()=>{
            const chipCol = monthlyPnl > BE  ? 'var(--gain-1-text)'
                          : monthlyPnl < -BE ? 'var(--loss-1-text)'
                          : 'var(--text-muted)';
            const chipBdr = monthlyPnl > BE  ? '#2E5A3E55'
                          : monthlyPnl < -BE ? '#5C2E3155'
                          : 'var(--border-cell)';
            return (
              <span style={{fontSize:12,fontWeight:800,color:chipCol,marginLeft:6,
                whiteSpace:'nowrap',padding:'1px 7px',borderRadius:20,
                border:`1px solid ${chipBdr}`}}>
                {fmtSign(monthlyPnl)}
              </span>
            );
          })()}
        </div>
      } bodyStyle={{display:'flex',flexDirection:'column',overflow:'hidden'}}>
        {/* Day headers */}
        <div style={{display:'grid',gridTemplateColumns:'repeat(5,1fr)',gap:1,background:C.border,flexShrink:0}}>
          {['MON','TUE','WED','THU','FRI'].map(d=>(
            <div key={d} style={{background:C.surface2,padding:'5px',textAlign:'center',
              fontSize:9,fontWeight:700,color:C.muted,letterSpacing:'0.08em'}}>{d}</div>
          ))}
        </div>
        {/* Day cells — equal row heights that stretch to fill the widget */}
        {(() => {
          const numRows = Math.max(1, Math.ceil(cells.length / 5));
          return (
            <div style={{flex:1,minHeight:0,display:'grid',
              gridTemplateColumns:'repeat(5,1fr)',
              gridTemplateRows:`repeat(${numRows},1fr)`,
              gap:1,background:C.border}}>
              {cells.map((date,i)=>{
                if (!date) return <div key={`e-${i}`} style={{background:C.bg}} />;
                const pnl      = dailyPnl[date];
                const count    = (byDateTrades[date]||[]).length;
                const hasTrades= pnl !== undefined;
                const isToday  = date === today;
                const tok      = pnlCellTokens(hasTrades ? pnl : null);
                return (
                  <div key={date}
                    onClick={hasTrades?()=>setSelectedDay(date):undefined}
                    style={{
                      background:tok.bg,
                      borderLeft:`2px solid ${tok.border}`,
                      padding:'6px 8px',
                      outline:isToday?`1px solid var(--accent-cyan)`:'none',outlineOffset:-1,
                      display:'flex',flexDirection:'column',gap:2,overflow:'hidden',
                      cursor:hasTrades?'pointer':'default',transition:'filter 0.12s'}}
                    onMouseEnter={hasTrades?e=>e.currentTarget.style.filter='brightness(1.18)':undefined}
                    onMouseLeave={hasTrades?e=>e.currentTarget.style.filter='':undefined}>
                    {/* Date number — neutral, never tinted */}
                    <span style={{fontSize:11,fontWeight:700,lineHeight:1,
                      color:isToday?'var(--accent-cyan)':'var(--text-disabled)'}}>
                      {parseInt(date.slice(-2))}
                    </span>
                    {/* P&L — ramp text, always more luminous than fill */}
                    {hasTrades && (
                      <span style={{fontSize:12,fontWeight:800,color:tok.text,letterSpacing:'-0.01em',lineHeight:1}}>
                        {fmtSign(pnl)}
                      </span>
                    )}
                    {/* Trade count — fixed muted, not tinted */}
                    {hasTrades && (
                      <span style={{fontSize:9,fontWeight:600,color:'var(--text-muted)',
                        letterSpacing:'0.02em',lineHeight:1,marginTop:'auto'}}>
                        {count} trade{count!==1?'s':''}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })()}
      </Widget>
      {selectedDay && window.CalendarDayModal && ReactDOM.createPortal(
        <window.CalendarDayModal
          dateKey={selectedDay}
          dayTrades={byDateTrades[selectedDay]||[]}
          onClose={()=>setSelectedDay(null)}
        />,
        document.body
      )}
    </>
  );
}

// ── ACCOUNT GROWTH WIDGET ──────────────────────────────────────────────────────
function GrowthWidget({trades}) {
  const C = getC();
  const [startBal, setStartBalState] = useState(()=>parseFloat(localStorage.getItem('start_bal'))||null);
  const [balInput, setBalInput]       = useState('');
  const [cfType, setCfType]           = useState('deposit');
  const [cfAmount, setCfAmount]       = useState('');
  const [cfDate, setCfDate]           = useState(new Date().toISOString().slice(0,10));
  const [cfNote, setCfNote]           = useState('');
  const [showForm, setShowForm]       = useState(false);
  const [flows, setFlows]             = useState(()=>{try{return JSON.parse(localStorage.getItem('cash_flows')||'[]');}catch{return [];}});

  const saveFlows   = f => { setFlows(f); localStorage.setItem('cash_flows',JSON.stringify(f)); };
  const saveStartBal= v => { setStartBalState(v); localStorage.setItem('start_bal',String(v)); };

  useEffect(()=>{
    const onSync=()=>{
      const sb=parseFloat(localStorage.getItem('start_bal'))||null;
      setStartBalState(sb);
      try{setFlows(JSON.parse(localStorage.getItem('cash_flows')||'[]'));}catch{}
    };
    window.addEventListener('dashboard:synced',onSync);
    return ()=>window.removeEventListener('dashboard:synced',onSync);
  },[]);

  const totalPnL    = useMemo(()=>trades.reduce((s,t)=>s+t.pnl,0),[trades]);
  const netDeposits = useMemo(()=>flows.reduce((s,f)=>s+(f.type==='deposit'?f.amount:-f.amount),0),[flows]);
  const currentBal  = startBal!=null?startBal+totalPnL+netDeposits:null;
  const growthPct   = startBal?totalPnL/startBal*100:null;

  const addFlow = () => {
    const amount=parseFloat(cfAmount);
    if (!amount||amount<=0||!cfDate) return;
    saveFlows([{id:Date.now()+'',date:cfDate,type:cfType,amount,note:cfNote},...flows]);
    setCfAmount(''); setCfNote(''); setShowForm(false);
  };
  const inp={background:C.surface2,border:`1px solid ${C.border}`,borderRadius:3,color:C.text,padding:'6px 10px',fontSize:13,outline:'none',fontFamily:'Barlow',width:'100%'};

  if (startBal===null) return (
    <Widget title="Account Growth">
      <div style={{padding:20}}>
        <div style={{fontSize:11,color:C.muted,marginBottom:12}}>Set your starting balance to track growth.</div>
        <div style={{display:'flex',gap:8}}>
          <input type="number" value={balInput} onChange={e=>setBalInput(e.target.value)} placeholder="e.g. 25000" style={{...inp,flex:1}} />
          <button onClick={()=>{const v=parseFloat(balInput);if(!isNaN(v)&&v>0)saveStartBal(v);}}
            style={{background:'#5ABCCC',border:'none',color:'#fff',padding:'6px 16px',borderRadius:3,fontSize:12,fontWeight:700,cursor:'pointer',fontFamily:'Barlow'}}>Set</button>
        </div>
      </div>
    </Widget>
  );

  return (
    <Widget title="Account Growth" headerRight={
      <button onClick={()=>setShowForm(v=>!v)} style={{background:'none',border:`1px solid ${C.border}`,borderRadius:20,color:'#5ABCCC',fontSize:11,fontWeight:600,padding:'2px 10px',cursor:'pointer',fontFamily:'Barlow'}}>
        {showForm?'✕ Cancel':'+ Log'}
      </button>
    }>
      <div style={{display:'flex',borderBottom:`1px solid ${C.border}`}}>
        {[
          ['Starting',  fmtFull(startBal),                                   C.muted],
          ['Total P&L', fmtSign(totalPnL),                                   pnlCol(totalPnL)],
          ['Current',   fmtFull(currentBal),                                 currentBal>=startBal?C.green:C.red],
          ['Growth',    (growthPct>=0?'+':'')+growthPct.toFixed(2)+'%',      pnlCol(growthPct)],
        ].map(([label,val,col])=>(
          <div key={label} style={{flex:1,padding:'12px 14px',borderRight:label!=='Growth'?`1px solid ${C.border}`:'none'}}>
            <div style={{fontSize:9,fontWeight:700,textTransform:'uppercase',letterSpacing:'0.08em',color:C.muted,marginBottom:5}}>{label}</div>
            <div style={{fontSize:18,fontWeight:800,color:col}}>{val}</div>
          </div>
        ))}
      </div>
      {showForm&&(
        <div style={{padding:'12px 14px',borderBottom:`1px solid ${C.border}`,background:C.surface2}}>
          <div style={{display:'flex',gap:6,marginBottom:8}}>
            {['deposit','withdrawal'].map(t=>(
              <button key={t} onClick={()=>setCfType(t)}
                style={{flex:1,padding:'5px',border:`1px solid ${cfType===t?(t==='deposit'?'rgb(93,184,120)':'rgb(224,100,80)'):C.border}`,borderRadius:20,background:'none',color:cfType===t?(t==='deposit'?C.green:C.red):C.muted,fontSize:11,fontWeight:700,cursor:'pointer',fontFamily:'Barlow',textTransform:'capitalize'}}>
                {t}
              </button>
            ))}
          </div>
          <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
            <input type="number" value={cfAmount} onChange={e=>setCfAmount(e.target.value)} placeholder="Amount ($)" style={{...inp,flex:1,minWidth:100}} />
            <input type="date" value={cfDate} onChange={e=>setCfDate(e.target.value)} style={{...inp,flex:1,minWidth:120}} />
            <input type="text" value={cfNote} onChange={e=>setCfNote(e.target.value)} placeholder="Note (optional)" style={{...inp,flex:2,minWidth:140}} />
            <button onClick={addFlow} style={{background:'#5ABCCC',border:'none',color:'#fff',padding:'6px 14px',borderRadius:3,fontSize:12,fontWeight:700,cursor:'pointer',fontFamily:'Barlow'}}>Add</button>
          </div>
        </div>
      )}
      <div style={{overflowY:'auto'}}>
        {flows.length===0?<div style={{padding:'14px 16px',color:C.dim,fontSize:12}}>No transactions logged.</div>:
        flows.map(f=>(
          <div key={f.id} style={{display:'flex',alignItems:'center',gap:10,padding:'8px 14px',borderBottom:`1px solid ${C.border}`,fontSize:12}}>
            <span style={{color:C.muted,minWidth:80}}>{f.date}</span>
            <span style={{fontWeight:700,color:f.type==='deposit'?C.green:C.red,textTransform:'capitalize',minWidth:80}}>{f.type}</span>
            <span style={{fontWeight:700,color:C.text}}>{fmtFull(f.amount)}</span>
            <span style={{flex:1,color:C.muted,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{f.note}</span>
            <button onClick={()=>saveFlows(flows.filter(x=>x.id!==f.id))} style={{background:'none',border:'none',color:C.border,cursor:'pointer',fontSize:11,padding:'2px 4px'}}>✕</button>
          </div>
        ))}
      </div>
    </Widget>
  );
}

// ── WINNER'S MINDSET ───────────────────────────────────────────────────────────
const DEFAULT_MINDSET = {
  title:"WINNER'S MINDSET",
  items:[
    'I objectively identify my edges.',
    'I completely accept the risk — or I let go of the trade.',
    'I act on my edges without reservation or hesitation.',
    'I pay myself as the market makes money available.',
    'I continually monitor my susceptibility to making errors.',
    'I understand the absolute necessity of these principles and never violate them.',
  ]
};

function MindsetWidget() {
  const C = getC();
  const load=()=>{try{return JSON.parse(localStorage.getItem('custom_mindset'))||DEFAULT_MINDSET;}catch{return DEFAULT_MINDSET;}};
  const [data, setData]         = useState(load);
  const [editing, setEditing]   = useState(false);

  useEffect(()=>{
    const onSync=()=>setData(load());
    window.addEventListener('dashboard:synced',onSync);
    return ()=>window.removeEventListener('dashboard:synced',onSync);
  },[]);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftItems, setDraftItems] = useState([]);

  const startEdit  = ()=>{ setDraftTitle(data.title); setDraftItems([...data.items]); setEditing(true); };
  const cancelEdit = ()=>setEditing(false);
  const saveEdit   = ()=>{
    const next={title:draftTitle||DEFAULT_MINDSET.title,items:draftItems.filter(Boolean)};
    setData(next); localStorage.setItem('custom_mindset',JSON.stringify(next)); setEditing(false);
  };

  return (
    <div style={{background:C.surface,border:`1px solid ${C.border}`,
      borderLeft:'3px solid #5ABCCC',borderRadius:3,
      display:'flex',flexDirection:'column',height:'100%',overflow:'hidden'}}>
      {/* Header */}
      <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',
        borderBottom:`1px solid ${C.border}`,flexShrink:0}}>
        <div className="gs-drag-handle" style={{flex:1,padding:'12px 14px',cursor:'grab'}}>
          <div style={{fontSize:10,fontWeight:700,textTransform:'uppercase',letterSpacing:'0.12em',color:'#5ABCCC'}}>{data.title}</div>
          <div style={{fontSize:10,color:C.dim,marginTop:2}}>{data.items.length} principles</div>
        </div>
        <div style={{padding:'0 14px'}}>
          <button onClick={editing?cancelEdit:startEdit}
            style={{background:'none',border:`1px solid ${C.border}`,borderRadius:2,color:C.muted,
              fontSize:11,cursor:'pointer',padding:'3px 10px',fontFamily:'Barlow'}}>
            {editing?'Cancel':'Edit'}
          </button>
        </div>
      </div>

      {/* Body */}
      {!editing ? (
        <div style={{overflowY:'auto',flex:1}}>
          {data.items.map((item,i)=>(
            <div key={i} style={{display:'flex',alignItems:'flex-start',gap:14,
              padding:'12px 14px',
              borderBottom:i<data.items.length-1?`1px solid ${C.border}`:'none'}}>
              <span style={{fontSize:10,fontWeight:700,color:'#5ABCCC',fontFamily:'Barlow',
                minWidth:22,flexShrink:0,marginTop:2,letterSpacing:'0.05em'}}>
                {String(i+1).padStart(2,'0')}
              </span>
              <span style={{fontSize:13,lineHeight:1.6,color:C.text,fontWeight:500,flex:1}}>{item}</span>
            </div>
          ))}
        </div>
      ) : (
        <div style={{padding:14,display:'flex',flexDirection:'column',gap:10,overflowY:'auto',flex:1}}>
          <div>
            <div style={{fontSize:10,fontWeight:700,textTransform:'uppercase',letterSpacing:'0.08em',color:C.muted,marginBottom:6}}>Title</div>
            <input value={draftTitle} onChange={e=>setDraftTitle(e.target.value)}
              style={{background:C.surface2,border:`1px solid ${C.border}`,borderRadius:3,color:C.text,padding:'7px 10px',fontSize:13,outline:'none',width:'100%',fontFamily:'Barlow',boxSizing:'border-box'}} />
          </div>
          <div style={{display:'flex',flexDirection:'column',gap:6}}>
            {draftItems.map((item,i)=>(
              <div key={i} style={{display:'flex',gap:6,alignItems:'center'}}>
                <span style={{fontSize:10,fontWeight:700,color:'#5ABCCC',fontFamily:'Barlow',minWidth:22,textAlign:'right'}}>{String(i+1).padStart(2,'0')}</span>
                <input value={item} onChange={e=>{const next=[...draftItems];next[i]=e.target.value;setDraftItems(next);}}
                  style={{flex:1,background:C.surface2,border:`1px solid ${C.border}`,borderRadius:3,color:C.text,padding:'6px 10px',fontSize:12,outline:'none',fontFamily:'Barlow'}} />
                <button onClick={()=>setDraftItems(draftItems.filter((_,j)=>j!==i))}
                  style={{background:'none',border:'none',color:C.muted,cursor:'pointer',fontSize:12,padding:'3px 5px'}}>✕</button>
              </div>
            ))}
            <button onClick={()=>setDraftItems([...draftItems,''])}
              style={{background:'none',border:`1px dashed ${C.border}`,borderRadius:3,color:'#5ABCCC',
                fontSize:12,fontWeight:600,padding:6,cursor:'pointer',fontFamily:'Barlow'}}>＋ Add principle</button>
          </div>
          <div style={{display:'flex',gap:8,justifyContent:'flex-end',paddingTop:4,borderTop:`1px solid ${C.border}`}}>
            <button onClick={cancelEdit} style={{background:C.surface2,border:`1px solid ${C.border}`,color:C.text,padding:'6px 16px',borderRadius:3,fontSize:12,cursor:'pointer',fontFamily:'Barlow'}}>Cancel</button>
            <button onClick={saveEdit} style={{background:'#5ABCCC',border:'none',color:'#fff',padding:'6px 16px',borderRadius:3,fontSize:12,fontWeight:700,cursor:'pointer',fontFamily:'Barlow'}}>Save</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── PERFORMANCE BY SETUP ───────────────────────────────────────────────────────
function SetupWidget({trades}) {
  const C = getC();
  const [sort, setSort]         = useState({col:'pnl',dir:-1});
  const [selected, setSelected] = useState(null);
  const journals = useMemo(()=>{try{return JSON.parse(localStorage.getItem('trade_journals')||'{}');}catch{return {};}  },[]);
  const data = useMemo(()=>{
    const m={};
    trades.forEach(t=>{
      const setup=journals[t.id]?.setup;
      if(!setup) return;
      (m[setup]=m[setup]||{setup,pnl:0,wins:0,count:0}).pnl+=t.pnl;
      m[setup].count++;
      if(t.pnl>BE)m[setup].wins++;
    });
    return Object.values(m).map(d=>({...d,winRate:d.count?(d.wins/d.count)*100:0}));
  },[trades,journals]);
  const sorted = useMemo(()=>[...data].sort((a,b)=>{const av=a[sort.col],bv=b[sort.col];return typeof av==='string'?sort.dir*av.localeCompare(bv):sort.dir*(av-bv);}),[data,sort]);

  const setupTrades = useMemo(()=>
    selected ? trades.filter(t=>journals[t.id]?.setup===selected) : []
  ,[trades,selected,journals]);

  const th=(col,label)=>(
    <th onClick={()=>setSort(s=>s.col===col?{col,dir:-s.dir}:{col,dir:-1})}
      style={{background:C.surface2,color:C.muted,fontSize:9,fontWeight:700,textTransform:'uppercase',letterSpacing:'0.08em',padding:'8px 12px',textAlign:'left',cursor:'pointer',userSelect:'none',borderBottom:`1px solid ${C.border}`,whiteSpace:'nowrap'}}>
      {label}{sort.col===col?(sort.dir===-1?' ↓':' ↑'):''}
    </th>
  );
  if (!sorted.length) return (
    <Widget title="Performance by Setup">
      <div style={{padding:'20px 16px',color:C.muted,fontSize:12}}>No setup data — add setups via the journal panel in Trade Log.</div>
    </Widget>
  );
  return (
    <>
      <Widget title="Performance by Setup">
        <table style={{width:'100%',borderCollapse:'collapse',fontSize:13}}>
          <thead><tr style={{position:'sticky',top:0,zIndex:1}}>{th('setup','Setup')}{th('count','Trades')}{th('winRate','Win Rate')}{th('pnl','Net P&L')}</tr></thead>
          <tbody>
            {sorted.map(r=>(
              <tr key={r.setup} style={{borderBottom:`1px solid ${C.border}`,cursor:'pointer'}}
                onClick={()=>setSelected(r.setup)}
                onMouseEnter={e=>e.currentTarget.style.background=C.surface2}
                onMouseLeave={e=>e.currentTarget.style.background='transparent'}>
                <td style={{padding:'9px 12px',fontWeight:600,color:'#5ABCCC'}}>{r.setup}</td>
                <td style={{padding:'9px 12px',color:C.muted}}>{r.count}</td>
                <td style={{padding:'9px 12px',fontWeight:700,color:wrCol(r.winRate)}}>{r.winRate.toFixed(1)}%</td>
                <td style={{padding:'9px 12px',fontWeight:800,color:pnlCol(r.pnl)}}>{fmtSign(r.pnl)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Widget>
      {selected && ReactDOM.createPortal(
        <TradeFilterModal
          title={selected}
          context="Performance by Setup"
          initialTrades={setupTrades}
          onClose={()=>setSelected(null)}
        />,
        document.body
      )}
    </>
  );
}

// ── HOME TAB — GridStack modular layout ────────────────────────────────────────
const GRID_WIDGETS = [
  { id:'stats',     x:0,  y:0,  w:12, h:5  },
  { id:'equity',    x:0,  y:5,  w:8,  h:6  },
  { id:'netdaily',  x:8,  y:5,  w:4,  h:6  },
  { id:'symbols',   x:0,  y:11, w:8,  h:5  },
  { id:'tradetime', x:8,  y:11, w:4,  h:5  },
  { id:'pnlcal',   x:0,  y:16, w:12, h:7  },
  { id:'growth',    x:0,  y:23, w:6,  h:5  },
  { id:'mindset',   x:6,  y:23, w:6,  h:5  },
  { id:'setup',     x:0,  y:28, w:12, h:4  },
];

// Heights (px) for each widget in the mobile stack layout
const MOBILE_HEIGHTS = {
  stats:     520,
  equity:    380,
  netdaily:  320,
  symbols:   340,
  tradetime: 300,
  pnlcal:    440,
  growth:    320,
  mindset:   300,
  setup:     260,
};

function HomeTab({trades, tweaks}) {
  const containerRef = useRef(null);
  const [mounts, setMounts] = useState(null);
  const startBal = useMemo(()=>parseFloat(localStorage.getItem('start_bal'))||null, []);
  const C = getC();
  const isMobile = window.useIsMobile ? window.useIsMobile() : false;

  useEffect(()=>{
    // Skip GridStack entirely on mobile
    if (isMobile) { setMounts(null); return; }
    if (!containerRef.current) return;

    const savedLayout = (()=>{ try{ return JSON.parse(localStorage.getItem('home_gs_layout')||'null'); }catch{ return null; } })();
    const posMap = {};
    if (savedLayout) savedLayout.forEach(item=>{ posMap[item.id]={x:item.x,y:item.y,w:item.w,h:item.h}; });

    const grid = GridStack.init({
      column: 12,
      cellHeight: 62,
      margin: 8,
      handle: '.gs-drag-handle',
      float: false,
      animate: false,
      disableOneColumnMode: true,
      resizable: { handles: 'n,ne,e,se,s,sw,w,nw' },
    }, containerRef.current);

    const points = {};
    GRID_WIDGETS.forEach(cfg=>{
      const pos = posMap[cfg.id] || {x:cfg.x,y:cfg.y,w:cfg.w,h:cfg.h};
      const item = document.createElement('div');
      item.className = 'grid-stack-item';
      const content = document.createElement('div');
      content.className = 'grid-stack-item-content';
      content.style.overflow = 'hidden';
      item.appendChild(content);
      grid.addWidget(item, {...pos, id:cfg.id});
      points[cfg.id] = content;
    });

    grid.on('change', ()=>{
      try{ localStorage.setItem('home_gs_layout', JSON.stringify(grid.save(false))); }catch(e){}
    });

    setMounts(points);

    return ()=>{
      setMounts(null);
      grid.destroy(true);
    };
  }, [isMobile]);

  const resetLayout = () => {
    localStorage.removeItem('home_gs_layout');
    window.location.reload();
  };

  // ── Mobile layout: simple vertical stack, no GridStack ──────────────────────
  if (isMobile) {
    const mobileStack = [
      { id:'stats',     node:<StatsWidget trades={trades} /> },
      { id:'equity',    node:<EquityWidget trades={trades} startBal={startBal} /> },
      { id:'netdaily',  node:<NetDailyPnLWidget trades={trades} /> },
      { id:'pnlcal',    node:<MiniCalendarWidget trades={trades} /> },
      { id:'symbols',   node:<SymbolWidget trades={trades} /> },
      { id:'tradetime', node:<TradeTimeWidget trades={trades} /> },
      { id:'growth',    node:<GrowthWidget trades={trades} /> },
      { id:'mindset',   node:<MindsetWidget /> },
      { id:'setup',     node:<SetupWidget trades={trades} /> },
    ];
    return (
      <div style={{flex:1,overflowY:'auto',overflowX:'hidden',padding:8,
        display:'flex',flexDirection:'column',gap:8,background:C.bg,boxSizing:'border-box'}}>
        {mobileStack.map(({id,node})=>(
          <div key={id} style={{height:MOBILE_HEIGHTS[id],flexShrink:0,minWidth:0}}>
            {node}
          </div>
        ))}
      </div>
    );
  }

  // ── Desktop layout: GridStack ────────────────────────────────────────────────
  return (
    <div style={{flex:1,overflowY:'auto',overflowX:'hidden',position:'relative',background:C.bg}}>
      <div ref={containerRef} className="grid-stack" style={{minHeight:'100%'}} />

      {mounts && (
        <>
          {mounts.stats     && ReactDOM.createPortal(<StatsWidget     trades={trades} />,            mounts.stats)}
          {mounts.equity    && ReactDOM.createPortal(<EquityWidget    trades={trades} startBal={startBal} />, mounts.equity)}
          {mounts.netdaily  && ReactDOM.createPortal(<NetDailyPnLWidget trades={trades} />,          mounts.netdaily)}
          {mounts.symbols   && ReactDOM.createPortal(<SymbolWidget    trades={trades} />,            mounts.symbols)}
          {mounts.tradetime && ReactDOM.createPortal(<TradeTimeWidget trades={trades} />,            mounts.tradetime)}
          {mounts.pnlcal   && ReactDOM.createPortal(<MiniCalendarWidget trades={trades} />,         mounts.pnlcal)}
          {mounts.growth    && ReactDOM.createPortal(<GrowthWidget    trades={trades} />,            mounts.growth)}
          {mounts.mindset   && ReactDOM.createPortal(<MindsetWidget />,                             mounts.mindset)}
          {mounts.setup     && ReactDOM.createPortal(<SetupWidget     trades={trades} />,            mounts.setup)}
        </>
      )}
    </div>
  );
}

Object.assign(window, { HomeTab });
