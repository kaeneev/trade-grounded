// ── HomeTab — modular draggable widgets in the new editorial style ─────────
// Depends on: window.C, window.BE_THRESHOLD, Chart.js loaded globally

const { useState, useEffect, useRef, useMemo, useCallback } = React;
const BE = 50;
// C is always read lazily via window.C so timing doesn't matter
const getC = () => window.C;

// ── Helpers ────────────────────────────────────────────────────────────────
const fmt$ = (v, digits=0) => { const abs=Math.abs(v); const s=abs>=1000?'$'+(abs/1000).toFixed(1)+'k':'$'+abs.toFixed(digits); return v<0?'-'+s:s; };
const fmtSign = v => (v>=0?'+':'')+fmt$(v);
const fmtFull = v => { const abs=Math.abs(v); const s='$'+abs.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}); return v<0?'-'+s:s; };
const fmtPct  = v => v===null?'—':v.toFixed(1)+'%';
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
  trades.forEach(t=>{(m[t.symbol]=m[t.symbol]||{pnl:0,wins:0,losses:0,count:0,sides:[]});
    m[t.symbol].pnl+=t.pnl;m[t.symbol].count++;
    if(t.pnl>BE)m[t.symbol].wins++;else if(t.pnl<-BE)m[t.symbol].losses++;});
  return Object.entries(m).map(([symbol,d])=>({symbol,...d,winRate:d.count?(d.wins/d.count)*100:0})).sort((a,b)=>a.symbol.localeCompare(b.symbol));
}

// ── Widget shell ────────────────────────────────────────────────────────────
// height:100% + overflow:hidden so it fills the GridStack item content area
function Widget({title, children, headerRight, style={}, bodyStyle={}}) {
  const C = getC();
  return (
    <div style={{background:C.surface,border:`1px solid ${C.border}`,borderRadius:3,display:'flex',flexDirection:'column',height:'100%',overflow:'hidden',...style}}>
      <div className="gs-drag-handle" style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'0 14px',height:38,background:C.surface2,borderBottom:`1px solid ${C.border}`,flexShrink:0,cursor:'grab',userSelect:'none'}}>
        <span style={{fontSize:10,fontWeight:700,textTransform:'uppercase',letterSpacing:'0.1em',color:'#5ABCCC'}}>{title}</span>
        {headerRight && <div style={{display:'flex',alignItems:'center',gap:6}}>{headerRight}</div>}
      </div>
      <div style={{overflowY:'auto',overflowX:'hidden',flex:1,...bodyStyle}}>{children}</div>
    </div>
  );
}

// ── Pill button ─────────────────────────────────────────────────────────────
function Pill({label,active,onClick}) {
  const C = getC();
  return <button onClick={onClick} style={{background:active?C.surface:'transparent',border:`1px solid ${active?C.border:'transparent'}`,borderRadius:20,color:active?C.text:C.muted,padding:'2px 10px',fontSize:11,fontWeight:active?700:400,cursor:'pointer',fontFamily:'Barlow',transition:'all 0.15s'}}>{label}</button>;
}

// ── STATISTICS WIDGET ───────────────────────────────────────────────────────
function StatsWidget({trades}) {
  const C = getC();
  const [filter, setFilter] = useState('all');
  const [monthFilter, setMonthFilter] = useState('');
  const [layout, setLayout] = useState(()=>localStorage.getItem('stats_layout')||'3x4');

  const months = useMemo(()=>[...new Set(trades.map(t=>t.date.slice(0,7)))].sort().reverse(),[trades]);

  const filtered = useMemo(()=>{
    if (filter==='ytd') { const yr=new Date().getFullYear()+''; return trades.filter(t=>t.date.startsWith(yr)); }
    if (filter==='month'&&monthFilter) return trades.filter(t=>t.date.startsWith(monthFilter));
    return trades;
  },[trades,filter,monthFilter]);

  const s = useMemo(()=>fullStats(filtered)||{},[filtered]);

  const LAYOUTS = ['3x4','4x3','2x6','6x2'];
  const layoutConfig = {'3x4':{cols:4,fontSize:19},'4x3':{cols:3,fontSize:22},'2x6':{cols:6,fontSize:16},'6x2':{cols:2,fontSize:26}};
  const {cols, fontSize: secFontSize} = layoutConfig[layout] || layoutConfig['3x4'];
  const cycleLayout = () => {
    const next = LAYOUTS[(LAYOUTS.indexOf(layout)+1) % LAYOUTS.length];
    setLayout(next); localStorage.setItem('stats_layout', next);
  };

  // Hero 4
  const HERO = [
    {label:'Net P&L',       value: fmtFull(s.totalPnL||0),          color: pnlCol(s.totalPnL||0)},
    {label:'Win Rate',      value: fmtPct(s.winRate),                color: wrCol(s.winRate||0)},
    {label:'Profit Factor', value: s.profitFactor??'—',              color: (s.profitFactor??0)>=1?C.green:C.red},
    {label:'Win/Loss Ratio',value: s.winLossRatio!=null?s.winLossRatio+'R':'—', color: (s.winLossRatio??0)>=1?C.green:C.red},
  ];

  // Secondary 12
  const SEC = [
    {label:'TOTAL TRADES',  value:s.total||0,                         color:C.text},
    {label:'WINS',          value:s.wins||0,                          color:C.green},
    {label:'LOSSES',        value:s.losses||0,                        color:C.red},
    {label:'AVG WIN',       value:fmtFull(s.avgWin||0),               color:C.green},
    {label:'AVG LOSS',      value:fmtFull(Math.abs(s.avgLoss||0)),    color:C.red},
    {label:'AVG P&L',       value:fmtFull(s.avgPnL||0),               color:'#E8A822'},
    {label:'LARGEST WIN',   value:fmtFull(s.largestWin||0),           color:C.green},
    {label:'LARGEST LOSS',  value:fmtFull(Math.abs(s.largestLoss||0)),color:C.red},
    {label:'EXPECTANCY',    value:fmtFull(s.expectancy||0),           color:'#E8A822'},
    {label:'MAX DRAWDOWN',  value:fmtFull(Math.abs(s.maxDD||0)),      color:C.red},
    {label:'LONG %',        value:fmtPct(s.longPct),                  color:C.text},
    {label:'SHORT %',       value:fmtPct(s.shortPct),                 color:C.text},
  ];

  return (
    <div style={{background:C.surface,border:`1px solid ${C.border}`,borderRadius:3,height:'100%',overflow:'hidden',display:'flex',flexDirection:'column'}}>

      {/* Drag handle header */}
      <div className="gs-drag-handle" style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'0 14px',height:38,background:C.surface2,borderBottom:`1px solid ${C.border}`,flexShrink:0,cursor:'grab',userSelect:'none'}}>
        <span style={{fontSize:10,fontWeight:700,textTransform:'uppercase',letterSpacing:'0.1em',color:'#5ABCCC'}}>Statistics</span>
        <button onClick={cycleLayout} style={{background:'none',border:`1px solid ${C.border}`,borderRadius:20,color:'#5ABCCC',fontSize:11,fontWeight:700,padding:'2px 10px',cursor:'pointer',fontFamily:'Barlow'}}>{layout}</button>
      </div>

      <div style={{flex:1,overflowY:'auto',overflowX:'hidden'}}>
        {/* Hero row — 4 big stats */}
        <div style={{display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:0,borderBottom:`1px solid ${C.border}`}}>
          {HERO.map((item,i)=>(
            <div key={item.label} style={{padding:'18px 24px',borderRight: i<3?`1px solid ${C.border}`:'none'}}>
              <div style={{fontSize:10,fontWeight:700,textTransform:'uppercase',letterSpacing:'0.1em',color:C.muted,marginBottom:8}}>{item.label}</div>
              <div style={{fontSize:44,fontWeight:900,lineHeight:1,letterSpacing:'-0.03em',color:item.color,textWrap:'nowrap'}}>{item.value}</div>
            </div>
          ))}
        </div>

        {/* Filter row */}
        <div style={{display:'flex',alignItems:'center',gap:8,padding:'10px 20px',borderBottom:`1px solid ${C.border}`}}>
          <div style={{display:'flex',gap:3}}>
            <Pill label="All"   active={filter==='all'}   onClick={()=>setFilter('all')} />
            <Pill label="YTD"   active={filter==='ytd'}   onClick={()=>setFilter('ytd')} />
            <Pill label="Month" active={filter==='month'} onClick={()=>setFilter('month')} />
            {filter==='month' && (
              <select value={monthFilter} onChange={e=>setMonthFilter(e.target.value)}
                style={{background:C.surface2,border:`1px solid ${C.border}`,borderRadius:20,color:C.text,fontSize:11,padding:'2px 8px',outline:'none',fontFamily:'Barlow'}}>
                {months.map(m=><option key={m} value={m}>{new Date(m+'-01').toLocaleString('en-US',{month:'short',year:'numeric'})}</option>)}
              </select>
            )}
          </div>
        </div>

        {/* Secondary grid — 12 cells */}
        <div style={{display:'grid',gridTemplateColumns:`repeat(${cols},1fr)`,gap:1,background:C.border}}>
          {SEC.map(item=>(
            <div key={item.label} style={{background:C.surface,padding:'14px 14px',textAlign:'center'}}>
              <div style={{fontSize:9,fontWeight:700,textTransform:'uppercase',letterSpacing:'0.07em',color:C.muted,marginBottom:7,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{item.label}</div>
              <div style={{fontSize:secFontSize,fontWeight:800,letterSpacing:'-0.01em',color:item.color}}>{item.value}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── EQUITY CHART WIDGET ─────────────────────────────────────────────────────
function EquityWidget({trades, startBal}) {
  const C = getC();
  const canvasRef = useRef(null);
  const chartRef  = useRef(null);
  const [mode, setMode]   = useState('value');
  const [range, setRange] = useState('MAX');
  const [monthLabel, setMonthLabel] = useState('MTD');
  const [showMonthDrop, setShowMonthDrop] = useState(false);

  const sorted = useMemo(()=>[...trades].sort((a,b)=>a.date.localeCompare(b.date)),[trades]);
  const allEquity = useMemo(()=>{
    let cum=startBal||0;
    return sorted.map(t=>{cum+=t.pnl;return{date:t.date,val:parseFloat(cum.toFixed(2))};});
  },[sorted,startBal]);

  const availMonths = useMemo(()=>[...new Set(allEquity.map(e=>e.date.slice(0,7)))].sort().reverse(),[allEquity]);

  const filterEquity = useCallback((r)=>{
    if (/^\d{4}-\d{2}$/.test(r)) return allEquity.filter(e=>e.date.startsWith(r));
    const today=new Date(), cutoff=new Date();
    if(r==='7D')cutoff.setDate(today.getDate()-7);
    else if(r==='14D')cutoff.setDate(today.getDate()-14);
    else if(r==='YTD'){cutoff.setMonth(0);cutoff.setDate(1);}
    else return allEquity;
    const cutStr=cutoff.toISOString().slice(0,10);
    const f=allEquity.filter(e=>e.date>=cutStr);
    return f.length?f:allEquity;
  },[allEquity]);

  const getPerfBase = useCallback((r)=>{
    let cutStr;
    if(/^\d{4}-\d{2}$/.test(r))cutStr=r+'-01';
    else if(r==='7D'){const c=new Date();c.setDate(c.getDate()-7);cutStr=c.toISOString().slice(0,10);}
    else if(r==='14D'){const c=new Date();c.setDate(c.getDate()-14);cutStr=c.toISOString().slice(0,10);}
    else if(r==='YTD')cutStr=new Date().getFullYear()+'-01-01';
    else return startBal||allEquity[0]?.val||0;
    const before=allEquity.filter(e=>e.date<cutStr);
    return before.length?before[before.length-1].val:startBal||allEquity[0]?.val||0;
  },[allEquity,startBal]);

  const [statDisplay, setStatDisplay] = useState({value:'—',label:'Current balance',color:C.text});

  useEffect(()=>{
    if (!canvasRef.current||!allEquity.length) return;
    if (chartRef.current){chartRef.current.destroy();chartRef.current=null;}

    const data = filterEquity(range);
    const base = getPerfBase(range);
    const isPerf = mode==='performance';
    const vals = isPerf ? data.map(e=>base?parseFloat(((e.val-base)/Math.abs(base)*100).toFixed(2)):0) : data.map(e=>e.val);
    const last = vals[vals.length-1]??0;
    const baseVal = isPerf?0:(startBal||0);
    const color = last>=baseVal?'rgb(93,184,120)':'rgb(224,100,80)';

    setStatDisplay({
      value: isPerf?`${last>=0?'+':''}${last.toFixed(2)}%`:fmtFull(data[data.length-1]?.val??0),
      label: isPerf?'Total return':'Current balance',
      color,
    });

    const ctx = canvasRef.current.getContext('2d');
    chartRef.current = new Chart(ctx,{
      type:'line',
      data:{labels:data.map(e=>e.date),datasets:[{
        data:vals, borderWidth:2, pointRadius:0, pointHoverRadius:0, fill:true, tension:0.3,
        ...(isPerf?{
          borderColor:color,
          segment:{borderColor:c=>c.p1.parsed.y<0?'rgb(224,100,80)':'rgb(93,184,120)'},
          backgroundColor:'transparent',
        }:{
          borderColor:color,
          backgroundColor:color==='rgb(93,184,120)'?'rgba(93,184,120,0.08)':'rgba(224,100,80,0.08)',
        }),
      }]},
      plugins: isPerf?[{id:'pg',beforeDraw(chart){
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
        scales:{x:{display:false},y:{grid:{color:getC().border},ticks:{color:getC().dim,font:{family:'Barlow',size:11},callback:v=>isPerf?(v>=0?'+':'')+v.toFixed(1)+'%':fmtFull(v)},border:{display:false}}}}
    });

    // Crosshair
    const wrap = canvasRef.current.parentElement;
    wrap.querySelectorAll('.eq-hair,.eq-tip').forEach(e=>e.remove());
    const hair=document.createElement('canvas');
    hair.className='eq-hair';
    hair.style.cssText='position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none';
    wrap.appendChild(hair);
    const tip=document.createElement('div');
    tip.className='eq-tip';
    tip.style.cssText=`position:absolute;pointer-events:none;display:none;background:${getC().surface};border:1px solid ${getC().border};border-radius:3px;padding:8px 14px;white-space:nowrap;z-index:10;`;
    wrap.appendChild(tip);

    const onMove = evt=>{
      const rect=canvasRef.current.getBoundingClientRect();
      const chart=chartRef.current;
      if(!chart)return;
      const ca=chart.chartArea,xS=chart.scales.x;
      let nearest=0,minD=Infinity;
      for(let i=0;i<vals.length;i++){const px=xS.getPixelForValue(i),d=Math.abs(px-(evt.clientX-rect.left));if(d<minD){minD=d;nearest=i;}}
      const px=xS.getPixelForValue(nearest),py=chart.scales.y.getPixelForValue(vals[nearest]);
      const v=vals[nearest];
      const dateStr=new Date(data[nearest].date+'T12:00:00').toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric',year:'numeric'});
      hair.width=rect.width;hair.height=rect.height;
      const hc=hair.getContext('2d');hc.clearRect(0,0,hair.width,hair.height);
      hc.beginPath();hc.moveTo(px,ca.top);hc.lineTo(px,ca.bottom);
      hc.strokeStyle='rgba(145,151,174,0.35)';hc.lineWidth=1;hc.setLineDash([4,3]);hc.stroke();hc.setLineDash([]);
      const dc=isPerf?(v<0?'rgb(224,100,80)':'rgb(93,184,120)'):color;
      hc.beginPath();hc.arc(px,py,4,0,Math.PI*2);hc.fillStyle=dc;hc.fill();
      hc.strokeStyle=getC().bg;hc.lineWidth=2;hc.stroke();
      const tv=isPerf?`${v>=0?'+':''}${v.toFixed(2)}%`:fmtFull(v);
      tip.innerHTML=`<div style="font-size:10px;color:oklch(55% 0.010 250);margin-bottom:3px">${dateStr}</div><div style="font-size:15px;font-weight:800;color:${dc}">${tv}</div>`;
      tip.style.display='block';
      const tipW=160,left=px+14>rect.width-tipW?px-tipW-14:px+14;
      tip.style.left=left+'px';tip.style.top=Math.max(ca.top,py-30)+'px';
    };
    const onLeave=()=>{tip.style.display='none';hair.getContext('2d').clearRect(0,0,hair.width,hair.height);};
    canvasRef.current.addEventListener('mousemove',onMove);
    canvasRef.current.addEventListener('mouseleave',onLeave);
    return ()=>{
      canvasRef.current?.removeEventListener('mousemove',onMove);
      canvasRef.current?.removeEventListener('mouseleave',onLeave);
    };
  },[allEquity,range,mode]);

  const RANGES = ['7D','14D','MTD','YTD','MAX'];
  const monthNames=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

  const headerRight = (
    <>
      <button onClick={()=>setMode('value')} style={{background:'none',border:'none',color:mode==='value'?C.text:C.muted,fontSize:12,fontWeight:mode==='value'?700:400,cursor:'pointer',fontFamily:'Barlow',padding:'0 2px'}}>Value</button>
      <span style={{color:C.border}}>|</span>
      <button onClick={()=>setMode('performance')} style={{background:'none',border:'none',color:mode==='performance'?C.text:C.muted,fontSize:12,fontWeight:mode==='performance'?700:400,cursor:'pointer',fontFamily:'Barlow',padding:'0 2px'}}>Performance</button>
    </>
  );

  return (
    <Widget title="Equity Chart" headerRight={headerRight} bodyStyle={{display:'flex',flexDirection:'column'}}>
      <div style={{padding:'16px 20px 8px',flexShrink:0}}>
        <div style={{fontSize:32,fontWeight:800,letterSpacing:'-0.02em',color:statDisplay.color,lineHeight:1}}>{statDisplay.value}</div>
        <div style={{fontSize:12,color:C.muted,marginTop:4}}>{statDisplay.label}</div>
      </div>
      <div style={{position:'relative',flex:1,minHeight:120,padding:'0 8px'}}>
        <canvas ref={canvasRef} style={{width:'100%',height:'100%',display:'block'}} />
      </div>
      <div style={{display:'flex',alignItems:'center',justifyContent:'space-evenly',padding:'8px 0',borderTop:`1px solid ${C.border}`,flexShrink:0}}>
        {RANGES.map(r=>{
          if (r==='MTD') return (
            <div key="MTD" style={{position:'relative',flex:1,textAlign:'center'}}>
              <button onClick={()=>setShowMonthDrop(v=>!v)}
                style={{background:range===monthLabel||/^\d{4}-\d{2}$/.test(range)?C.surface2:'transparent',border:'none',color:/^\d{4}-\d{2}$/.test(range)||range==='MTD'?C.text:C.muted,fontSize:12,fontWeight:700,cursor:'pointer',fontFamily:'Barlow',padding:'4px 8px',borderRadius:20}}>
                {monthLabel}
              </button>
              {showMonthDrop && (
                <div style={{position:'absolute',bottom:'calc(100% + 6px)',left:'50%',transform:'translateX(-50%)',background:C.surface2,border:`1px solid ${C.border}`,borderRadius:3,padding:4,zIndex:50,minWidth:120,boxShadow:'0 -8px 24px rgba(0,0,0,0.45)'}}>
                  {availMonths.map(m=>{
                    const[y,mo]=m.split('-');
                    return <button key={m} onClick={()=>{setRange(m);setMonthLabel(`${monthNames[+mo-1]} ${y}`);setShowMonthDrop(false);}}
                      style={{display:'block',width:'100%',background:'none',border:'none',color:C.muted,fontSize:12,fontWeight:600,textAlign:'left',padding:'7px 12px',borderRadius:3,cursor:'pointer',fontFamily:'Barlow'}}>
                      {monthNames[+mo-1]} {y}
                    </button>;
                  })}
                </div>
              )}
            </div>
          );
          const active=range===r;
          return <button key={r} onClick={()=>{setRange(r);setMonthLabel('MTD');setShowMonthDrop(false);}}
            style={{flex:1,background:active?C.surface2:'transparent',border:'none',color:active?C.text:C.muted,fontSize:12,fontWeight:active?700:400,padding:'4px 8px',borderRadius:20,cursor:'pointer',fontFamily:'Barlow'}}>{r}</button>;
        })}
      </div>
    </Widget>
  );
}

// ── Range filter helper ─────────────────────────────────────────────────────
function filterByRange(trades, range, mtdMonth) {
  if (range === 'MAX') return trades;
  const today = new Date();
  if (range === 'YTD') {
    const c = today.getFullYear() + '-01-01';
    return trades.filter(t => t.date >= c);
  }
  if (range === '7D') {
    const c = new Date(today); c.setDate(c.getDate()-7);
    return trades.filter(t => t.date >= c.toISOString().slice(0,10));
  }
  if (range === '14D') {
    const c = new Date(today); c.setDate(c.getDate()-14);
    return trades.filter(t => t.date >= c.toISOString().slice(0,10));
  }
  if (range === 'MTD') {
    const m = mtdMonth || today.toISOString().slice(0,7);
    return trades.filter(t => t.date.startsWith(m));
  }
  return trades;
}

// ── Symbol trade modal ──────────────────────────────────────────────────────
function SymbolTradeModal({symbol, trades, rangeLabel, onClose}) {
  const C = getC();
  const TickerLogo = window.TickerLogo;
  useEffect(()=>{
    const onKey = e=>{ if(e.key==='Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return ()=>document.removeEventListener('keydown', onKey);
  },[]);
  const wins = trades.filter(t=>t.pnl>BE);
  const losses = trades.filter(t=>t.pnl<-BE);
  const totalPnl = trades.reduce((s,t)=>s+t.pnl, 0);
  const decisive = wins.length + losses.length;
  const winRate = decisive ? wins.length/decisive*100 : 0;
  const sorted = [...trades].sort((a,b)=>b.date.localeCompare(a.date)||(b.openTime||'').localeCompare(a.openTime||''));
  const thS = {background:C.surface2,color:C.muted,padding:'7px 12px',textAlign:'left',fontSize:10,fontWeight:700,textTransform:'uppercase',letterSpacing:'0.08em',borderBottom:`1px solid ${C.border}`,whiteSpace:'nowrap'};
  const td = (extra={})=>({padding:'8px 12px',fontSize:13,fontVariantNumeric:'tabular-nums',...extra});
  return (
    <div style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.72)',zIndex:900,display:'flex',alignItems:'center',justifyContent:'center',padding:20}}
      onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
      <div style={{background:C.surface,border:`1px solid ${C.border}`,borderRadius:6,width:'100%',maxWidth:780,maxHeight:'84vh',display:'flex',flexDirection:'column',overflow:'hidden',boxShadow:'0 8px 40px rgba(0,0,0,0.5)'}}>
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'14px 20px',borderBottom:`1px solid ${C.border}`}}>
          <div style={{display:'flex',alignItems:'center',gap:12}}>
            <TickerLogo symbol={symbol} size={30} />
            <div>
              <div style={{fontSize:17,fontWeight:900,letterSpacing:'0.02em'}}>{symbol}</div>
              <div style={{fontSize:11,color:C.muted,marginTop:1}}>{rangeLabel}</div>
            </div>
          </div>
          <button onClick={onClose} style={{background:'none',border:'none',color:C.muted,fontSize:18,cursor:'pointer',padding:'2px 8px',lineHeight:1,borderRadius:2}}>✕</button>
        </div>
        <div style={{display:'flex',borderBottom:`1px solid ${C.border}`,flexShrink:0}}>
          {[['Total P&L',fmtSign(totalPnl),pnlCol(totalPnl)],['Trades',trades.length,C.text],['Win Rate',decisive?winRate.toFixed(1)+'%':'—',wrCol(winRate)],['Wins',wins.length,C.green],['Losses',losses.length,C.red]].map(([label,val,color],i)=>(
            <div key={label} style={{flex:1,padding:'11px 16px',borderRight:i<4?`1px solid ${C.border}`:'none'}}>
              <div style={{fontSize:9,fontWeight:700,textTransform:'uppercase',letterSpacing:'0.08em',color:C.muted,marginBottom:4}}>{label}</div>
              <div style={{fontSize:18,fontWeight:800,color}}>{val}</div>
            </div>
          ))}
        </div>
        <div style={{overflowY:'auto',overflowX:'auto'}}>
          <table style={{width:'100%',borderCollapse:'collapse',fontSize:13,whiteSpace:'nowrap'}}>
            <thead>
              <tr>
                <th style={thS}>Date</th>
                <th style={thS}>Time</th>
                <th style={thS}>Side</th>
                <th style={thS}>Qty</th>
                <th style={thS}>Avg Entry</th>
                <th style={thS}>Avg Exit</th>
                <th style={thS}>Fees</th>
                <th style={thS}>Net P&L</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((t,i)=>{
                const isWin=t.pnl>BE, isLoss=t.pnl<-BE;
                const pnlColor=isWin?C.green:isLoss?C.red:C.muted;
                return (
                  <tr key={t.id||i} style={{borderBottom:`1px solid ${C.border}`,background:isWin?'rgba(93,184,120,0.04)':isLoss?'rgba(224,100,80,0.04)':'transparent'}}>
                    <td style={td({color:C.muted})}>{t.date}</td>
                    <td style={td({color:C.muted,fontFamily:'monospace'})}>{t.openTime||'—'}</td>
                    <td style={td()}>
                      <span style={{fontSize:10,fontWeight:700,padding:'2px 7px',borderRadius:2,background:t.side==='long'?'rgba(93,184,120,0.12)':'rgba(224,100,80,0.12)',color:t.side==='long'?C.green:C.red}}>{t.side.toUpperCase()}</span>
                    </td>
                    <td style={td({color:C.text})}>{t.qty}</td>
                    <td style={td({color:C.text})}>${t.entryPrice.toFixed(2)}</td>
                    <td style={td({color:C.text})}>${t.exitPrice.toFixed(2)}</td>
                    <td style={td({color:C.muted})}>({`$${t.fees.toFixed(2)}`})</td>
                    <td style={td({fontWeight:800,color:pnlColor})}>{fmtSign(t.pnl)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ── SYMBOL CARD GRID ────────────────────────────────────────────────────────
function SymbolWidget({trades}) {
  const C = getC();
  const TickerLogo = window.TickerLogo;
  const [sort, setSort] = useState({col:'pnl',dir:-1});
  const [range, setRange] = useState('MAX');
  const [mtdMonth, setMtdMonth] = useState(()=>new Date().toISOString().slice(0,7));
  const [showMtdDrop, setShowMtdDrop] = useState(false);
  const [selectedSymbol, setSelectedSymbol] = useState(null);

  const availMonths = useMemo(()=>[...new Set(trades.map(t=>t.date.slice(0,7)))].sort().reverse(),[trades]);
  const monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

  const filtered = useMemo(()=>filterByRange(trades, range, mtdMonth),[trades,range,mtdMonth]);
  const data = useMemo(()=>bySymbol(filtered),[filtered]);
  const sorted = useMemo(()=>[...data].sort((a,b)=>{
    const av=a[sort.col],bv=b[sort.col];
    return typeof av==='string'?sort.dir*av.localeCompare(bv):sort.dir*(av-bv);
  }),[data,sort]);

  const rangeLabel = range==='MTD'
    ? new Date(mtdMonth+'-15').toLocaleString('en-US',{month:'long',year:'numeric'})
    : range==='MAX' ? 'All time' : range==='YTD' ? new Date().getFullYear()+' YTD' : `Last ${range}`;

  const symbolTrades = useMemo(()=>selectedSymbol ? filtered.filter(t=>t.symbol===selectedSymbol) : [],[filtered,selectedSymbol]);

  const RANGES = ['7D','14D','MTD','YTD','MAX'];
  const sortBtns = [{col:'pnl',label:'P&L'},{col:'winRate',label:'Win %'},{col:'count',label:'Trades'},{col:'symbol',label:'A–Z'}];

  const headerRight = (
    <div style={{display:'flex',gap:3}}>
      {sortBtns.map(b=>(
        <Pill key={b.col} label={b.label} active={sort.col===b.col}
          onClick={()=>setSort(s=>s.col===b.col?{col:b.col,dir:-s.dir}:{col:b.col,dir:b.col==='symbol'?1:-1})} />
      ))}
    </div>
  );

  return (
    <>
      {selectedSymbol && (
        <SymbolTradeModal symbol={selectedSymbol} trades={symbolTrades} rangeLabel={rangeLabel} onClose={()=>setSelectedSymbol(null)} />
      )}
      <Widget title="Performance by Symbol" headerRight={headerRight} bodyStyle={{padding:0,display:'flex',flexDirection:'column'}}>
        {/* Time range filter */}
        <div style={{display:'flex',alignItems:'center',gap:3,padding:'7px 12px',borderBottom:`1px solid ${C.border}`,flexShrink:0}}>
          {RANGES.map(r=>{
            if (r==='MTD') return (
              <div key="MTD" style={{position:'relative'}}>
                <button onClick={()=>setShowMtdDrop(v=>!v)}
                  style={{background:range==='MTD'?C.surface2:'transparent',border:`1px solid ${range==='MTD'?C.border:'transparent'}`,borderRadius:20,color:range==='MTD'?C.text:C.muted,padding:'3px 11px',fontSize:11,fontWeight:range==='MTD'?700:400,cursor:'pointer',fontFamily:'Barlow',transition:'all 0.15s'}}>
                  {range==='MTD' ? monthNames[+mtdMonth.split('-')[1]-1]+' ↓' : 'MTD'}
                </button>
                {showMtdDrop && (
                  <div style={{position:'absolute',top:'calc(100% + 4px)',left:0,background:C.surface2,border:`1px solid ${C.border}`,borderRadius:3,padding:4,zIndex:50,minWidth:120,boxShadow:'0 8px 24px rgba(0,0,0,0.45)'}}>
                    {availMonths.map(m=>{
                      const [y,mo]=m.split('-');
                      return <button key={m} onClick={()=>{setRange('MTD');setMtdMonth(m);setShowMtdDrop(false);}}
                        style={{display:'block',width:'100%',background:'none',border:'none',color:mtdMonth===m&&range==='MTD'?C.text:C.muted,fontSize:12,fontWeight:600,textAlign:'left',padding:'7px 12px',borderRadius:3,cursor:'pointer',fontFamily:'Barlow'}}>
                        {monthNames[+mo-1]} {y}
                      </button>;
                    })}
                  </div>
                )}
              </div>
            );
            const active = range===r;
            return <button key={r} onClick={()=>{setRange(r);setShowMtdDrop(false);}}
              style={{background:active?C.surface2:'transparent',border:`1px solid ${active?C.border:'transparent'}`,borderRadius:20,color:active?C.text:C.muted,padding:'3px 11px',fontSize:11,fontWeight:active?700:400,cursor:'pointer',fontFamily:'Barlow',transition:'all 0.15s'}}>{r}</button>;
          })}
        </div>
        {/* Cards */}
        <div style={{flex:1,overflowY:'auto',overflowX:'hidden'}}>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(165px,1fr))',gap:1,background:C.border}}>
          {sorted.map(r=>{
            const winPct = r.count ? r.wins/r.count : 0;
            const lossPct = r.count ? r.losses/r.count : 0;
            const bePct = 1 - winPct - lossPct;
            return (
              <div key={r.symbol}
                onClick={()=>setSelectedSymbol(r.symbol)}
                onMouseEnter={e=>e.currentTarget.style.filter='brightness(1.12)'}
                onMouseLeave={e=>e.currentTarget.style.filter=''}
                style={{background:C.surface,padding:'14px 16px',display:'flex',flexDirection:'column',gap:10,cursor:'pointer',transition:'filter 0.12s'}}>
                <div style={{display:'flex',alignItems:'center',justifyContent:'space-between'}}>
                  <div style={{display:'flex',alignItems:'center',gap:8}}>
                    <TickerLogo symbol={r.symbol} size={26} />
                    <span style={{fontSize:18,fontWeight:900,letterSpacing:'0.02em',color:C.text,lineHeight:1}}>{r.symbol}</span>
                  </div>
                  <span style={{fontSize:14,fontWeight:800,color:pnlCol(r.pnl),letterSpacing:'-0.01em',lineHeight:1}}>{fmtSign(r.pnl)}</span>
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
        </div>
      </Widget>
    </>
  );
}

// ── ACCOUNT GROWTH WIDGET ───────────────────────────────────────────────────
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

  const saveFlows = f => { setFlows(f); localStorage.setItem('cash_flows',JSON.stringify(f)); };
  const saveStartBal = v => { setStartBalState(v); localStorage.setItem('start_bal',String(v)); };

  const totalPnL = useMemo(()=>trades.reduce((s,t)=>s+t.pnl,0),[trades]);
  const netDeposits = useMemo(()=>flows.reduce((s,f)=>s+(f.type==='deposit'?f.amount:-f.amount),0),[flows]);
  const currentBal = startBal!=null ? startBal + totalPnL + netDeposits : null;

  const addFlow = () => {
    const amount=parseFloat(cfAmount);
    if (!amount||amount<=0||!cfDate) return;
    const next=[{id:Date.now()+'',date:cfDate,type:cfType,amount,note:cfNote},...flows];
    saveFlows(next); setCfAmount(''); setCfNote(''); setShowForm(false);
  };

  const inputStyle={background:C.surface2,border:`1px solid ${C.border}`,borderRadius:3,color:C.text,padding:'6px 10px',fontSize:13,outline:'none',fontFamily:'Barlow',width:'100%'};

  if (startBal===null) return (
    <Widget title="Account Growth">
      <div style={{padding:20}}>
        <div style={{fontSize:11,color:C.muted,marginBottom:12}}>Set your starting account balance to track growth.</div>
        <div style={{display:'flex',gap:8}}>
          <input type="number" value={balInput} onChange={e=>setBalInput(e.target.value)} placeholder="e.g. 25000" style={{...inputStyle,flex:1}} />
          <button onClick={()=>{const v=parseFloat(balInput);if(!isNaN(v)&&v>0)saveStartBal(v);}}
            style={{background:C.accent,border:'none',color:C.surface,padding:'6px 16px',borderRadius:3,fontSize:12,fontWeight:700,cursor:'pointer',fontFamily:'Barlow'}}>Set</button>
        </div>
      </div>
    </Widget>
  );

  return (
    <Widget title="Account Growth" headerRight={
      <button onClick={()=>setShowForm(v=>!v)} style={{background:'none',border:`1px solid ${C.border}`,borderRadius:20,color:C.accent,fontSize:11,fontWeight:600,padding:'2px 10px',cursor:'pointer',fontFamily:'Barlow'}}>
        {showForm?'✕ Cancel':'+ Log'}
      </button>
    }>
      <div style={{display:'flex',borderBottom:`1px solid ${C.border}`}}>
        {[['Starting Balance',fmtFull(startBal),'#E8A822'],[`Total P&L`,fmtSign(totalPnL),pnlCol(totalPnL)],['Current Balance',fmtFull(currentBal),currentBal>=startBal?C.green:C.red]].map(([label,val,col])=>(
          <div key={label} style={{flex:1,padding:'14px 16px',borderRight:`1px solid ${C.border}`}}>
            <div style={{fontSize:9,fontWeight:700,textTransform:'uppercase',letterSpacing:'0.08em',color:C.muted,marginBottom:6}}>{label}</div>
            <div style={{fontSize:20,fontWeight:800,color:col}}>{val}</div>
          </div>
        ))}
      </div>
      {showForm && (
        <div style={{padding:'12px 16px',borderBottom:`1px solid ${C.border}`,background:C.surface2}}>
          <div style={{display:'flex',gap:6,marginBottom:10}}>
            {['deposit','withdrawal'].map(t=>(
              <button key={t} onClick={()=>setCfType(t)}
                style={{flex:1,padding:'5px',border:`1px solid ${cfType===t?(t==='deposit'?'rgb(93,184,120)':'rgb(224,100,80)'):C.border}`,borderRadius:20,background:'none',color:cfType===t?(t==='deposit'?C.green:C.red):C.muted,fontSize:11,fontWeight:700,cursor:'pointer',fontFamily:'Barlow',textTransform:'capitalize'}}>
                {t}
              </button>
            ))}
          </div>
          <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
            <input type="number" value={cfAmount} onChange={e=>setCfAmount(e.target.value)} placeholder="Amount ($)" style={{...inputStyle,flex:1,minWidth:100}} />
            <input type="date" value={cfDate} onChange={e=>setCfDate(e.target.value)} style={{...inputStyle,flex:1,minWidth:120}} />
            <input type="text" value={cfNote} onChange={e=>setCfNote(e.target.value)} placeholder="Note (optional)" style={{...inputStyle,flex:2,minWidth:140}} />
            <button onClick={addFlow} style={{background:C.accent,border:'none',color:C.surface,padding:'6px 14px',borderRadius:3,fontSize:12,fontWeight:700,cursor:'pointer',fontFamily:'Barlow'}}>Add</button>
          </div>
        </div>
      )}
      <div style={{overflowY:'auto'}}>
        {flows.length===0 ? <div style={{padding:'14px 16px',color:C.dim,fontSize:12}}>No transactions logged.</div> :
        flows.map(f=>(
          <div key={f.id} style={{display:'flex',alignItems:'center',gap:10,padding:'8px 16px',borderBottom:`1px solid ${C.border}`,fontSize:12}}>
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

// ── MINDSET WIDGET ──────────────────────────────────────────────────────────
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
  const load = () => { try{return JSON.parse(localStorage.getItem('custom_mindset'))||DEFAULT_MINDSET;}catch{return DEFAULT_MINDSET;} };
  const [data, setData]   = useState(load);
  const [editing, setEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftItems, setDraftItems] = useState([]);

  const startEdit = () => { setDraftTitle(data.title); setDraftItems([...data.items]); setEditing(true); };
  const cancelEdit = () => setEditing(false);
  const saveEdit = () => {
    const next = { title: draftTitle||DEFAULT_MINDSET.title, items: draftItems.filter(Boolean) };
    setData(next); localStorage.setItem('custom_mindset', JSON.stringify(next)); setEditing(false);
  };

  const n = data.items.length;

  return (
    <div style={{
      background: C.surface, borderRadius: 4, overflow: 'hidden',
      height: '100%', display: 'flex', flexDirection: 'column',
      border: `1px solid ${C.border}`, borderLeft: '3px solid #5ABCCC',
    }}>
      {/* Header */}
      <div style={{display:'flex',alignItems:'center',gap:12,padding:'12px 16px',borderBottom:`1px solid ${C.border}`,flexShrink:0}}>
        <div style={{flex:1,minWidth:0}}>
          <div style={{fontSize:12,fontWeight:800,letterSpacing:'0.12em',textTransform:'uppercase',color:'#5ABCCC'}}>{data.title}</div>
          <div style={{fontSize:11,color:C.muted,marginTop:2}}>{n} principles</div>
        </div>
        {!editing
          ? <button onClick={startEdit} style={{background:'none',border:`1px solid ${C.border}`,color:C.text,fontSize:12,fontWeight:600,padding:'4px 14px',borderRadius:3,cursor:'pointer',fontFamily:'Barlow',flexShrink:0}}>Edit</button>
          : <button onClick={cancelEdit} style={{background:'none',border:`1px solid ${C.border}`,color:C.muted,fontSize:12,padding:'4px 14px',borderRadius:3,cursor:'pointer',fontFamily:'Barlow',flexShrink:0}}>✕</button>
        }
      </div>

      {/* Body */}
      {!editing ? (
        <div style={{flex:1,overflowY:'auto'}}>
          {data.items.map((item,i)=>(
            <div key={i} style={{display:'flex',alignItems:'center',gap:12,padding:'11px 16px',borderBottom:i<n-1?`1px solid ${C.border}`:'none'}}>
              <div style={{
                width:30,height:30,border:`1px solid ${C.border}`,borderRadius:3,
                display:'flex',alignItems:'center',justifyContent:'center',
                fontSize:11,fontWeight:700,color:C.muted,flexShrink:0,letterSpacing:'0.04em',
              }}>{String(i+1).padStart(2,'0')}</div>
              <span style={{fontSize:13,color:C.text,lineHeight:1.5}}>{item}</span>
            </div>
          ))}
        </div>
      ) : (
        <div style={{flex:1,overflowY:'auto',padding:16,display:'flex',flexDirection:'column',gap:10}}>
          <div>
            <div style={{fontSize:10,fontWeight:700,textTransform:'uppercase',letterSpacing:'0.08em',color:C.muted,marginBottom:6}}>Title</div>
            <input value={draftTitle} onChange={e=>setDraftTitle(e.target.value)}
              style={{background:C.surface2,border:`1px solid ${C.border}`,borderRadius:3,color:C.text,padding:'7px 10px',fontSize:13,outline:'none',width:'100%',fontFamily:'Barlow',boxSizing:'border-box'}} />
          </div>
          <div style={{display:'flex',flexDirection:'column',gap:6}}>
            {draftItems.map((item,i)=>(
              <div key={i} style={{display:'flex',gap:6,alignItems:'center'}}>
                <div style={{width:26,fontSize:11,fontWeight:700,color:C.muted,textAlign:'center',flexShrink:0}}>{String(i+1).padStart(2,'0')}</div>
                <input value={item} onChange={e=>{const next=[...draftItems];next[i]=e.target.value;setDraftItems(next);}}
                  style={{flex:1,background:C.surface2,border:`1px solid ${C.border}`,borderRadius:3,color:C.text,padding:'6px 10px',fontSize:12,outline:'none',fontFamily:'Barlow'}} />
                <button onClick={()=>setDraftItems(draftItems.filter((_,j)=>j!==i))} style={{background:'none',border:'none',color:C.muted,cursor:'pointer',fontSize:12,padding:'3px 5px'}}>✕</button>
              </div>
            ))}
            <button onClick={()=>setDraftItems([...draftItems,''])}
              style={{background:'none',border:`1px dashed ${C.border}`,borderRadius:3,color:C.accent,fontSize:12,fontWeight:600,padding:6,cursor:'pointer',fontFamily:'Barlow'}}>＋ Add item</button>
          </div>
          <div style={{display:'flex',gap:8,justifyContent:'flex-end',paddingTop:4,borderTop:`1px solid ${C.border}`}}>
            <button onClick={cancelEdit} style={{background:C.surface2,border:`1px solid ${C.border}`,color:C.text,padding:'6px 16px',borderRadius:3,fontSize:12,cursor:'pointer',fontFamily:'Barlow'}}>Cancel</button>
            <button onClick={saveEdit}   style={{background:C.accent,border:'none',color:C.surface,padding:'6px 16px',borderRadius:3,fontSize:12,fontWeight:700,cursor:'pointer',fontFamily:'Barlow'}}>Save</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── SETUP TABLE WIDGET ──────────────────────────────────────────────────────
function SetupWidget({trades}) {
  const C = getC();
  const [sort, setSort] = useState({col:'pnl',dir:-1});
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
  const th=(col,label)=>(
    <th onClick={()=>setSort(s=>s.col===col?{col,dir:-s.dir}:{col,dir:-1})}
      style={{background:C.surface2,color:C.muted,fontSize:9,fontWeight:700,textTransform:'uppercase',letterSpacing:'0.08em',padding:'8px 12px',textAlign:'left',cursor:'pointer',userSelect:'none',borderBottom:`1px solid ${C.border}`,whiteSpace:'nowrap'}}>
      {label}{sort.col===col?(sort.dir===-1?' ↓':' ↑'):''}
    </th>
  );
  if (!sorted.length) return (
    <Widget title="Performance by Setup">
      <div style={{padding:'20px 16px',color:'oklch(35% 0.008 250)',fontSize:12}}>No setup data yet — add setups via the journal panel on the Trade Log.</div>
    </Widget>
  );
  return (
    <Widget title="Performance by Setup">
      <table style={{width:'100%',borderCollapse:'collapse',fontSize:13}}>
        <thead><tr style={{position:'sticky',top:0,zIndex:1}}>{th('setup','Setup')}{th('count','Trades')}{th('winRate','Win Rate')}{th('pnl','Net P&L')}</tr></thead>
        <tbody>
          {sorted.map(r=>(
            <tr key={r.setup} style={{borderBottom:`1px solid ${C.border}`}}>
              <td style={{padding:'9px 12px',fontWeight:600,color:'#5ABCCC'}}>{r.setup}</td>
              <td style={{padding:'9px 12px',color:C.muted}}>{r.count}</td>
              <td style={{padding:'9px 12px',fontWeight:700,color:wrCol(r.winRate)}}>{r.winRate.toFixed(1)}%</td>
              <td style={{padding:'9px 12px',fontWeight:800,color:pnlCol(r.pnl)}}>{fmtSign(r.pnl)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Widget>
  );
}

// ── PNL CALENDAR WIDGET ─────────────────────────────────────────────────────
function CalendarWidget({trades}) {
  const C = getC();
  const today = new Date();
  const [viewDate, setViewDate] = useState(()=>{
    try{const s=JSON.parse(localStorage.getItem('cal_view_date'));if(s?.year&&s.month!==undefined)return s;}catch{}
    return{year:today.getFullYear(),month:today.getMonth()};
  });
  const [selectedDay, setSelectedDay] = useState(null);

  const {year,month} = viewDate;
  const firstDay = new Date(year,month,1).getDay();
  const daysInMonth = new Date(year,month+1,0).getDate();
  const monthName = new Date(year,month,1).toLocaleString('en-US',{month:'long',year:'numeric'});
  const monthPrefix = `${year}-${String(month+1).padStart(2,'0')}`;

  const byDate = useMemo(()=>{
    const m={};trades.forEach(t=>{m[t.date]=(m[t.date]||0)+t.pnl;});return m;
  },[trades]);
  const byDateTrades = useMemo(()=>{
    const m={};trades.forEach(t=>{(m[t.date]=m[t.date]||[]).push(t);});return m;
  },[trades]);
  const monthTrades = useMemo(()=>trades.filter(t=>t.date.startsWith(monthPrefix)),[trades,monthPrefix]);
  const ms = useMemo(()=>{
    if(!monthTrades.length) return null;
    const wins=monthTrades.filter(t=>t.pnl>BE).length, losses=monthTrades.filter(t=>t.pnl<-BE).length;
    const totalPnL=monthTrades.reduce((s,t)=>s+t.pnl,0);
    const decisive=wins+losses;
    return{totalPnL,wins,losses,winRate:decisive?wins/decisive*100:0,total:monthTrades.length};
  },[monthTrades]);

  const navMonth = dir => setViewDate(prev=>{
    let m=prev.month+dir,y=prev.year;
    if(m<0){m=11;y--;}if(m>11){m=0;y++;}
    const next={year:y,month:m};
    localStorage.setItem('cal_view_date',JSON.stringify(next));
    return next;
  });

  const cells=[];
  for(let i=0;i<firstDay;i++) cells.push(null);
  for(let d=1;d<=daysInMonth;d++){
    const key=`${monthPrefix}-${String(d).padStart(2,'0')}`;
    const dayTrades=byDateTrades[key]||[];
    cells.push({day:d,pnl:byDate[key]??null,key,count:dayTrades.length,dayTrades});
  }
  const numRows = Math.ceil(cells.length/7);
  const pCol = v=>v>BE?C.green:v<-BE?C.red:C.muted;
  const DAYS=['S','M','T','W','T','F','S'];

  return (
    <Widget title="PnL Calendar" bodyStyle={{display:'flex',flexDirection:'column',padding:0,overflow:'hidden'}}>
      {/* Nav + mini stats */}
      <div style={{padding:'8px 12px',borderBottom:`1px solid ${C.border}`,flexShrink:0}}>
        <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:ms?6:0}}>
          <button onClick={()=>navMonth(-1)} style={{background:'none',border:`1px solid ${C.border}`,color:C.muted,width:24,height:24,borderRadius:2,cursor:'pointer',fontSize:13,display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>←</button>
          <span style={{fontSize:13,fontWeight:800,flex:1,textAlign:'center',color:C.text,letterSpacing:'-0.01em'}}>{monthName}</span>
          <button onClick={()=>navMonth(1)} style={{background:'none',border:`1px solid ${C.border}`,color:C.muted,width:24,height:24,borderRadius:2,cursor:'pointer',fontSize:13,display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>→</button>
        </div>
        {ms&&(
          <div style={{display:'flex',gap:12,fontSize:11,color:C.muted}}>
            <span>Net P&L: <strong style={{color:pCol(ms.totalPnL)}}>{fmtSign(ms.totalPnL)}</strong></span>
            <span>Win Rate: <strong style={{color:ms.winRate>=40?C.green:ms.winRate>=33?'#5ABCCC':C.red}}>{ms.winRate.toFixed(0)}%</strong></span>
            <span>{ms.total} trades</span>
          </div>
        )}
      </div>
      {/* Day-of-week headers */}
      <div style={{display:'grid',gridTemplateColumns:'repeat(7,1fr)',gap:1,background:C.border,flexShrink:0}}>
        {DAYS.map((d,i)=>(
          <div key={i} style={{background:C.surface2,textAlign:'center',padding:'6px 0',fontSize:11,fontWeight:700,textTransform:'uppercase',letterSpacing:'0.06em',color:C.muted}}>{d}</div>
        ))}
      </div>
      {/* Grid — fills all remaining space, rows proportional */}
      <div style={{flex:1,display:'grid',gridTemplateColumns:'repeat(7,1fr)',gridTemplateRows:`repeat(${numRows},1fr)`,gap:1,background:C.border,overflow:'hidden'}}>
        {cells.map((cell,i)=>{
          if(!cell) return <div key={`e-${i}`} style={{background:C.bg}}/>;
          const isWin=cell.pnl!==null&&cell.pnl>BE, isLoss=cell.pnl!==null&&cell.pnl<-BE, hasTrades=cell.count>0;
          const isSelected=selectedDay?.key===cell.key;
          return (
            <div key={cell.key}
              onClick={hasTrades?()=>setSelectedDay(isSelected?null:cell):undefined}
              style={{background:isSelected?C.surface2:C.surface,padding:'8px 10px',overflow:'hidden',
                borderTop:isWin?`2px solid ${C.green}`:isLoss?`2px solid ${C.red}`:'2px solid transparent',
                cursor:hasTrades?'pointer':'default',transition:'background 0.1s'}}
              onMouseEnter={hasTrades?e=>{e.currentTarget.style.background=C.surface2;}:undefined}
              onMouseLeave={hasTrades?e=>{e.currentTarget.style.background=isSelected?C.surface2:C.surface;}:undefined}>
              <div style={{fontSize:13,fontWeight:700,color:isWin?C.green:isLoss?C.red:C.muted}}>{cell.day}</div>
              {cell.pnl!==null&&<div style={{fontSize:14,fontWeight:800,color:isWin?C.green:isLoss?C.red:C.muted,marginTop:3,letterSpacing:'-0.01em'}}>{fmtSign(cell.pnl)}</div>}
              {hasTrades&&<div style={{fontSize:11,color:C.dim,marginTop:2}}>{cell.count} trade{cell.count!==1?'s':''}</div>}
            </div>
          );
        })}
      </div>
      {selectedDay && window.CalendarDayModal && (
        <window.CalendarDayModal
          dateKey={selectedDay.key}
          dayTrades={selectedDay.dayTrades}
          onClose={()=>setSelectedDay(null)}
        />
      )}
    </Widget>
  );
}

// ── DAILY P&L WIDGET ────────────────────────────────────────────────────────
function DailyPnlWidget({trades}) {
  const C = getC();
  const canvasRef = useRef(null);
  const chartRef  = useRef(null);

  const daily = useMemo(()=>{
    const m={};
    trades.forEach(t=>{ m[t.date]=(m[t.date]||0)+t.pnl; });
    return Object.entries(m).sort(([a],[b])=>a.localeCompare(b)).map(([date,pnl])=>({date,pnl}));
  },[trades]);

  useEffect(()=>{
    if (!canvasRef.current || !daily.length) return;
    if (chartRef.current) { chartRef.current.destroy(); chartRef.current=null; }
    const labels = daily.map(d=>{ const[y,m,dd]=d.date.split('-'); return `${m}/${dd}/${y.slice(2)}`; });
    const data   = daily.map(d=>d.pnl);
    const colors = data.map(v=>v>=0?'rgb(93,184,120)':'rgb(224,100,80)');
    chartRef.current = new Chart(canvasRef.current, {
      type:'bar',
      data:{ labels, datasets:[{ data, backgroundColor:colors, borderRadius:2, barPercentage:0.7 }] },
      options:{
        responsive:true, maintainAspectRatio:false,
        plugins:{ legend:{display:false}, tooltip:{ callbacks:{ label:ctx=>fmtFull(ctx.raw) } } },
        scales:{
          x:{ grid:{color:C.border}, ticks:{color:C.dim,font:{size:10,family:'Barlow'},maxRotation:45,maxTicksLimit:12} },
          y:{ grid:{color:C.border}, ticks:{color:C.dim,font:{size:10,family:'Barlow'},callback:v=>fmt$(v)} },
        },
      },
    });
    return ()=>{ chartRef.current?.destroy(); chartRef.current=null; };
  },[daily]);

  return (
    <Widget title="Net daily P&L" bodyStyle={{display:'flex',flexDirection:'column'}}>
      <div style={{flex:1,minHeight:0,padding:'10px 12px'}}>
        <canvas ref={canvasRef} />
      </div>
    </Widget>
  );
}

// ── TRADE TIME PERFORMANCE WIDGET ───────────────────────────────────────────
function TimePerformanceWidget({trades}) {
  const C = getC();
  const canvasRef = useRef(null);
  const chartRef  = useRef(null);

  const points = useMemo(()=>
    trades.filter(t=>t.openTime).map(t=>{
      const[h,m,s]=(t.openTime||'').split(':').map(Number);
      return { x:h*60+(m||0)+(s||0)/60, y:t.pnl, pnl:t.pnl, time:t.openTime };
    })
  ,[trades]);

  useEffect(()=>{
    if (!canvasRef.current || !points.length) return;
    if (chartRef.current) { chartRef.current.destroy(); chartRef.current=null; }
    chartRef.current = new Chart(canvasRef.current, {
      type:'scatter',
      data:{ datasets:[{
        data:points,
        backgroundColor:points.map(d=>d.pnl>=0?'rgba(93,184,120,0.75)':'rgba(224,100,80,0.75)'),
        pointRadius:5, pointHoverRadius:7,
      }] },
      options:{
        responsive:true, maintainAspectRatio:false,
        plugins:{ legend:{display:false}, tooltip:{ callbacks:{
          label:ctx=>{ const d=ctx.raw; return `${d.time}  →  ${fmtFull(d.pnl)}`; }
        } } },
        scales:{
          x:{
            grid:{color:C.border},
            ticks:{ color:C.dim, font:{size:10,family:'Barlow'},
              callback:v=>{ const h=Math.floor(v/60),m=v%60; return `${h}:${String(m).padStart(2,'0')}`; },
              maxTicksLimit:10,
            },
          },
          y:{ grid:{color:C.border}, ticks:{color:C.dim,font:{size:10,family:'Barlow'},callback:v=>fmt$(v)} },
        },
      },
    });
    return ()=>{ chartRef.current?.destroy(); chartRef.current=null; };
  },[points]);

  return (
    <Widget title="Trade time performance" bodyStyle={{display:'flex',flexDirection:'column'}}>
      <div style={{flex:1,minHeight:0,padding:'10px 12px'}}>
        <canvas ref={canvasRef} />
      </div>
    </Widget>
  );
}

// ── HOME TAB — GridStack modular layout ─────────────────────────────────────
// Default widget positions (12-column grid, cellHeight=55px)
const DEFAULT_LAYOUT = [
  { id:'w-stats',    x:0, y:0,  w:12, h:9  },
  { id:'w-equity',   x:0, y:9,  w:8,  h:7  },
  { id:'w-calendar', x:8, y:9,  w:4,  h:14 },
  { id:'w-daily',    x:0, y:16, w:4,  h:7  },
  { id:'w-timepref', x:4, y:16, w:4,  h:7  },
  { id:'w-symbol',   x:0, y:23, w:12, h:7  },
  { id:'w-growth',   x:0, y:30, w:6,  h:6  },
  { id:'w-mindset',  x:6, y:30, w:6,  h:6  },
  { id:'w-setup',    x:0, y:36, w:12, h:5  },
];

function HomeTab({trades, tweaks}) {
  const C = getC();
  const startBal = useMemo(()=>parseFloat(localStorage.getItem('start_bal'))||null,[]);
  const gridRef  = useRef(null);
  const gsRef    = useRef(null);

  // Initialize GridStack once on mount
  useEffect(()=>{
    if (!window.GridStack || !gridRef.current || gsRef.current) return;

    gsRef.current = GridStack.init({
      column: 12,
      cellHeight: 55,
      handle: '.gs-drag-handle',
      float: false,
      animate: true,
      margin: 12,
      resizable: { handles: 'se,sw' },
    }, gridRef.current);

    // Restore saved layout, appending any new widgets not yet in the saved state
    const saved = (() => { try { return JSON.parse(localStorage.getItem('home_grid_layout')||'null'); } catch { return null; } })();
    if (saved?.length) {
      const savedIds = new Set(saved.map(s => s.id));
      const missing = DEFAULT_LAYOUT.filter(d => !savedIds.has(d.id));
      if (missing.length) {
        // Find the bottom of the current saved layout
        const maxY = saved.reduce((m, s) => Math.max(m, (s.y||0)+(s.h||1)), 0);
        let offsetY = maxY;
        missing.forEach(w => { saved.push({...w, y: offsetY}); offsetY += w.h; });
      }
      gsRef.current.load(saved);
    }

    // Persist layout changes
    gsRef.current.on('change', ()=>{
      const items = gsRef.current.save(false);
      localStorage.setItem('home_grid_layout', JSON.stringify(items));
    });

    return ()=>{
      gsRef.current?.destroy(false);
      gsRef.current = null;
    };
  }, []);

  const resetLayout = () => {
    localStorage.removeItem('home_grid_layout');
    location.reload();
  };

  return (
    <div style={{flex:1,overflowY:'auto',position:'relative'}}>
      {/* Reset layout button */}
      <button onClick={resetLayout}
        title="Reset widget layout"
        style={{position:'fixed',bottom:20,right:20,zIndex:100,background:C.surface2,border:`1px solid ${C.border}`,borderRadius:20,color:C.muted,fontSize:11,fontWeight:600,padding:'5px 12px',cursor:'pointer',fontFamily:'Barlow',boxShadow:'0 2px 8px rgba(0,0,0,0.4)'}}>
        ↺ Reset layout
      </button>

      <div className="grid-stack" ref={gridRef}>

        <div className="grid-stack-item" gs-id="w-stats" gs-x="0" gs-y="0" gs-w="12" gs-h="9">
          <div className="grid-stack-item-content" style={{overflow:'hidden'}}>
            <StatsWidget trades={trades} />
          </div>
        </div>

        <div className="grid-stack-item" gs-id="w-equity" gs-x="0" gs-y="9" gs-w="8" gs-h="7">
          <div className="grid-stack-item-content" style={{overflow:'hidden'}}>
            <EquityWidget trades={trades} startBal={startBal} />
          </div>
        </div>

        <div className="grid-stack-item" gs-id="w-calendar" gs-x="8" gs-y="9" gs-w="4" gs-h="14">
          <div className="grid-stack-item-content" style={{overflow:'hidden'}}>
            <CalendarWidget trades={trades} />
          </div>
        </div>

        <div className="grid-stack-item" gs-id="w-daily" gs-x="0" gs-y="16" gs-w="4" gs-h="7">
          <div className="grid-stack-item-content" style={{overflow:'hidden'}}>
            <DailyPnlWidget trades={trades} />
          </div>
        </div>

        <div className="grid-stack-item" gs-id="w-timepref" gs-x="4" gs-y="16" gs-w="4" gs-h="7">
          <div className="grid-stack-item-content" style={{overflow:'hidden'}}>
            <TimePerformanceWidget trades={trades} />
          </div>
        </div>

        <div className="grid-stack-item" gs-id="w-symbol" gs-x="0" gs-y="23" gs-w="12" gs-h="7">
          <div className="grid-stack-item-content" style={{overflow:'hidden'}}>
            <SymbolWidget trades={trades} />
          </div>
        </div>

        <div className="grid-stack-item" gs-id="w-growth" gs-x="0" gs-y="30" gs-w="6" gs-h="6">
          <div className="grid-stack-item-content" style={{overflow:'hidden'}}>
            <GrowthWidget trades={trades} />
          </div>
        </div>

        <div className="grid-stack-item" gs-id="w-mindset" gs-x="6" gs-y="30" gs-w="6" gs-h="6">
          <div className="grid-stack-item-content" style={{overflow:'hidden'}}>
            <MindsetWidget />
          </div>
        </div>

        <div className="grid-stack-item" gs-id="w-setup" gs-x="0" gs-y="36" gs-w="12" gs-h="5">
          <div className="grid-stack-item-content" style={{overflow:'hidden'}}>
            <SetupWidget trades={trades} />
          </div>
        </div>

      </div>
    </div>
  );
}

Object.assign(window, { HomeTab });
