// ── HomeTab — modular draggable widgets (GridStack) ──────────────────────────
// Depends on: window.C, window.BE_THRESHOLD, Chart.js, GridStack loaded globally

const { useState, useEffect, useRef, useMemo, useCallback } = React;
const BE = 50;
const getC = () => window.C;

// ── Helpers ────────────────────────────────────────────────────────────────────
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

// ── STATISTICS WIDGET ──────────────────────────────────────────────────────────
function StatsWidget({trades}) {
  const C = getC();
  const [filter, setFilter] = useState('all');
  const [monthFilter, setMonthFilter] = useState('');
  const [layout, setLayout] = useState(()=>{
    const v = localStorage.getItem('stats_layout');
    return ['2x6','6x2','3x4','4x3'].includes(v) ? v : '2x6';
  });

  const months = useMemo(()=>[...new Set(trades.map(t=>t.date.slice(0,7)))].sort().reverse(),[trades]);
  const filtered = useMemo(()=>{
    if (filter==='ytd') { const yr=new Date().getFullYear()+''; return trades.filter(t=>t.date.startsWith(yr)); }
    if (filter==='month'&&monthFilter) return trades.filter(t=>t.date.startsWith(monthFilter));
    return trades;
  },[trades,filter,monthFilter]);
  const s = useMemo(()=>fullStats(filtered)||{},[filtered]);

  const cycleLayout = () => {
    const order=['2x6','3x4','4x3','6x2'], next=order[(order.indexOf(layout)+1)%4];
    setLayout(next); localStorage.setItem('stats_layout',next);
  };
  const layoutConfig = { '2x6':{cols:6,fontSize:15}, '6x2':{cols:2,fontSize:22}, '3x4':{cols:4,fontSize:18}, '4x3':{cols:3,fontSize:20} };
  const {cols, fontSize:secFontSize} = layoutConfig[layout];

  const HERO = [
    {label:'Net P&L',       value:fmtFull(s.totalPnL||0),          color:pnlCol(s.totalPnL||0)},
    {label:'Win Rate',      value:fmtPct(s.winRate),                color:wrCol(s.winRate||0)},
    {label:'Profit Factor', value:s.profitFactor??'—',              color:(s.profitFactor??0)>=1?C.green:C.red},
    {label:'Win/Loss Ratio',value:s.winLossRatio!=null?s.winLossRatio+'R':'—', color:(s.winLossRatio??0)>=1?C.green:C.red},
  ];
  const SEC = [
    {label:'TOTAL TRADES',  value:s.total||0,                          color:C.text},
    {label:'WINS',          value:s.wins||0,                           color:C.green},
    {label:'LOSSES',        value:s.losses||0,                         color:C.red},
    {label:'AVG WIN',       value:fmtFull(s.avgWin||0),               color:C.green},
    {label:'AVG LOSS',      value:fmtFull(Math.abs(s.avgLoss||0)),    color:C.red},
    {label:'AVG P&L',       value:fmtFull(s.avgPnL||0),              color:pnlCol(s.avgPnL||0)},
    {label:'LARGEST WIN',   value:fmtFull(s.largestWin||0),           color:C.green},
    {label:'LARGEST LOSS',  value:fmtFull(Math.abs(s.largestLoss||0)),color:C.red},
    {label:'EXPECTANCY',    value:fmtFull(s.expectancy||0),           color:pnlCol(s.expectancy||0)},
    {label:'MAX DRAWDOWN',  value:fmtFull(Math.abs(s.maxDD||0)),      color:C.red},
    {label:'LONG %',        value:fmtPct(s.longPct),                  color:C.text},
    {label:'SHORT %',       value:fmtPct(s.shortPct),                 color:C.text},
  ];

  return (
    <div style={{background:C.surface,border:`1px solid ${C.border}`,borderRadius:3,
      height:'100%',display:'flex',flexDirection:'column',overflow:'hidden'}}>
      {/* Header with drag handle + controls */}
      <div style={{display:'flex',alignItems:'center',height:38,
        background:C.surface2,borderBottom:`1px solid ${C.border}`,flexShrink:0}}>
        <div className="gs-drag-handle" style={{display:'flex',alignItems:'center',
          height:'100%',padding:'0 14px',cursor:'grab',minWidth:100}}>
          <span style={{fontSize:10,fontWeight:700,textTransform:'uppercase',
            letterSpacing:'0.1em',color:'#5ABCCC'}}>Statistics</span>
        </div>
        <div style={{display:'flex',gap:3,alignItems:'center',padding:'0 10px'}}>
          <Pill label="All"   active={filter==='all'}   onClick={()=>setFilter('all')} />
          <Pill label="YTD"   active={filter==='ytd'}   onClick={()=>setFilter('ytd')} />
          <Pill label="Month" active={filter==='month'} onClick={()=>setFilter('month')} />
          {filter==='month' && (
            <select value={monthFilter} onChange={e=>setMonthFilter(e.target.value)}
              style={{background:C.surface2,border:`1px solid ${C.border}`,borderRadius:20,color:C.text,fontSize:11,padding:'2px 8px',outline:'none',fontFamily:'Barlow'}}>
              {months.map(m=><option key={m} value={m}>{new Date(m+'-01').toLocaleString('en-US',{month:'short',year:'numeric'})}</option>)}
            </select>
          )}
          <button onClick={cycleLayout} style={{background:'none',border:`1px solid ${C.border}`,borderRadius:20,
            color:'#5ABCCC',fontSize:11,fontWeight:700,padding:'2px 10px',cursor:'pointer',fontFamily:'Barlow'}}>
            {layout}
          </button>
        </div>
      </div>

      <div style={{flex:1,overflowY:'auto',minHeight:0}}>
        {/* Hero 4 */}
        <div style={{display:'grid',gridTemplateColumns:'repeat(4,1fr)',borderBottom:`1px solid ${C.border}`}}>
          {HERO.map((item,i)=>(
            <div key={item.label} style={{padding:'18px 24px',borderRight:i<3?`1px solid ${C.border}`:'none'}}>
              <div style={{fontSize:10,fontWeight:700,textTransform:'uppercase',letterSpacing:'0.1em',color:C.muted,marginBottom:8}}>{item.label}</div>
              <div style={{fontSize:40,fontWeight:900,lineHeight:1,letterSpacing:'-0.03em',color:item.color,whiteSpace:'nowrap'}}>{item.value}</div>
            </div>
          ))}
        </div>
        {/* Secondary 12 */}
        <div style={{display:'grid',gridTemplateColumns:`repeat(${cols},1fr)`,gap:1,background:C.border}}>
          {SEC.map(item=>(
            <div key={item.label} style={{background:C.surface,padding:'14px',textAlign:'center'}}>
              <div style={{fontSize:9,fontWeight:700,textTransform:'uppercase',letterSpacing:'0.07em',color:C.muted,marginBottom:7,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{item.label}</div>
              <div style={{fontSize:secFontSize,fontWeight:800,letterSpacing:'-0.01em',color:item.color}}>{item.value}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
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

  const sorted = useMemo(()=>[...trades].sort((a,b)=>a.date.localeCompare(b.date)),[trades]);
  const allEquity = useMemo(()=>{ let cum=startBal||0; return sorted.map(t=>{cum+=t.pnl;return{date:t.date,val:parseFloat(cum.toFixed(2))};});},[sorted,startBal]);
  const availMonths = useMemo(()=>[...new Set(allEquity.map(e=>e.date.slice(0,7)))].sort().reverse(),[allEquity]);

  const filterEquity = useCallback((r)=>{
    if (/^\d{4}-\d{2}$/.test(r)) return allEquity.filter(e=>e.date.startsWith(r));
    const today=new Date(), cutoff=new Date();
    if(r==='7D')cutoff.setDate(today.getDate()-7);
    else if(r==='14D')cutoff.setDate(today.getDate()-14);
    else if(r==='YTD'){cutoff.setMonth(0);cutoff.setDate(1);}
    else return allEquity;
    const f=allEquity.filter(e=>e.date>=cutoff.toISOString().slice(0,10));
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

  const [statDisplay, setStatDisplay] = useState({value:'—',label:'Current balance',color:'#5ABCCC'});

  useEffect(()=>{
    if (!canvasRef.current||!allEquity.length) return;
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
    canvasRef.current.addEventListener('mousemove',onMove);
    canvasRef.current.addEventListener('mouseleave',onLeave);
    return ()=>{canvasRef.current?.removeEventListener('mousemove',onMove);canvasRef.current?.removeEventListener('mouseleave',onLeave);};
  },[allEquity,range,mode]);

  const RANGES=['7D','14D','MTD','YTD','MAX'];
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
          const active=range===r;
          return <button key={r} onClick={()=>{setRange(r);setMonthLabel('MTD');setShowMonthDrop(false);}}
            style={{flex:1,background:active?C.surface2:'transparent',border:'none',color:active?C.text:C.muted,fontSize:12,fontWeight:active?700:400,padding:'4px 8px',borderRadius:20,cursor:'pointer',fontFamily:'Barlow'}}>{r}</button>;
        })}
      </div>
    </Widget>
  );
}

// ── PERFORMANCE BY SYMBOL ──────────────────────────────────────────────────────
function SymbolWidget({trades}) {
  const C = getC();
  const [sort, setSort] = useState({col:'pnl',dir:-1});
  const data   = useMemo(()=>bySymbol(trades),[trades]);
  const sorted = useMemo(()=>[...data].sort((a,b)=>{
    const av=a[sort.col],bv=b[sort.col];
    return typeof av==='string'?sort.dir*av.localeCompare(bv):sort.dir*(av-bv);
  }),[data,sort]);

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
    <Widget title="Performance by Symbol" headerRight={headerRight}>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(160px,1fr))',gap:1,background:C.border}}>
        {sorted.map(r=>{
          const winPct=r.count?r.wins/r.count:0, lossPct=r.count?r.losses/r.count:0, bePct=1-winPct-lossPct;
          return (
            <div key={r.symbol} style={{background:C.surface,padding:'14px 16px',display:'flex',flexDirection:'column',gap:10}}>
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

  return (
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
            <tr key={r.slot} style={{borderBottom:`1px solid ${C.border}`}}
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
  );
}

// ── MINI P&L CALENDAR ──────────────────────────────────────────────────────────
function MiniCalendarWidget({trades}) {
  const C = getC();
  const [viewDate, setViewDate] = useState(()=>new Date());
  const year=viewDate.getFullYear(), month=viewDate.getMonth();

  const dailyPnl = useMemo(()=>{
    const m={};
    trades.forEach(t=>{ m[t.date]=(m[t.date]||0)+t.pnl; });
    return m;
  },[trades]);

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
      style={{background:'none',border:'none',color:C.muted,cursor:'pointer',fontSize:16,padding:'0 6px',lineHeight:1}}>
      {dir<0?'‹':'›'}
    </button>
  );

  return (
    <Widget title="P&L Calendar" headerRight={
      <div style={{display:'flex',alignItems:'center',gap:2}}>
        {navBtn(-1)}
        <span style={{fontSize:11,color:C.text,fontWeight:600,minWidth:110,textAlign:'center'}}>{monthLabel}</span>
        {navBtn(1)}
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
              const pnl=dailyPnl[date];
              const hasTrades=pnl!==undefined;
              const isToday=date===today;
              const positive=pnl>BE, negative=pnl<-BE;
              const bg=hasTrades?(positive?'rgba(93,184,120,0.13)':negative?'rgba(224,100,80,0.13)':'rgba(90,95,115,0.10)'):C.bg;
              const col=hasTrades?(positive?C.green:negative?C.red:C.muted):C.dim;
              return (
                <div key={date} style={{background:bg,padding:'6px 8px',
                  outline:isToday?`1px solid ${C.muted}`:'none',outlineOffset:-1,
                  display:'flex',flexDirection:'column',gap:3,overflow:'hidden'}}>
                  <span style={{fontSize:11,fontWeight:700,color:isToday?'#5ABCCC':C.muted}}>{parseInt(date.slice(-2))}</span>
                  {hasTrades&&<span style={{fontSize:12,fontWeight:800,color:col,letterSpacing:'-0.01em'}}>{fmtSign(pnl)}</span>}
                </div>
              );
            })}
          </div>
        );
      })()}
    </Widget>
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
  const totalPnL    = useMemo(()=>trades.reduce((s,t)=>s+t.pnl,0),[trades]);
  const netDeposits = useMemo(()=>flows.reduce((s,f)=>s+(f.type==='deposit'?f.amount:-f.amount),0),[flows]);
  const currentBal  = startBal!=null?startBal+totalPnL+netDeposits:null;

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
        {[['Starting',fmtFull(startBal),C.muted],['Total P&L',fmtSign(totalPnL),pnlCol(totalPnL)],['Current',fmtFull(currentBal),currentBal>=startBal?C.green:C.red]].map(([label,val,col])=>(
          <div key={label} style={{flex:1,padding:'12px 14px',borderRight:label!=='Current'?`1px solid ${C.border}`:'none'}}>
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
      <div style={{padding:'20px 16px',color:C.muted,fontSize:12}}>No setup data — add setups via the journal panel in Trade Log.</div>
    </Widget>
  );
  return (
    <Widget title="Performance by Setup">
      <table style={{width:'100%',borderCollapse:'collapse',fontSize:13}}>
        <thead><tr style={{position:'sticky',top:0,zIndex:1}}>{th('setup','Setup')}{th('count','Trades')}{th('winRate','Win Rate')}{th('pnl','Net P&L')}</tr></thead>
        <tbody>
          {sorted.map(r=>(
            <tr key={r.setup} style={{borderBottom:`1px solid ${C.border}`}}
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

function HomeTab({trades, tweaks}) {
  const containerRef = useRef(null);
  const [mounts, setMounts] = useState(null);
  const startBal = useMemo(()=>parseFloat(localStorage.getItem('start_bal'))||null, []);
  const C = getC();

  useEffect(()=>{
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
  }, []);

  const resetLayout = () => {
    localStorage.removeItem('home_gs_layout');
    window.location.reload();
  };

  return (
    <div style={{flex:1,overflowY:'auto',overflowX:'hidden',position:'relative',background:C.bg}}>
      {/* Reset layout button */}
      <div style={{position:'sticky',top:0,zIndex:200,pointerEvents:'none',height:0,display:'flex',justifyContent:'flex-end'}}>
        <button onClick={resetLayout}
          style={{pointerEvents:'all',position:'relative',top:6,right:6,
            background:C.surface2,border:`1px solid ${C.border}`,borderRadius:20,
            color:C.muted,fontSize:10,fontWeight:600,padding:'3px 10px',
            cursor:'pointer',fontFamily:'Barlow'}}>
          ↺ Reset layout
        </button>
      </div>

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
