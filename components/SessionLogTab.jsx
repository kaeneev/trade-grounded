// ── Session Log Tab ─────────────────────────────────────────────────────────

const SESSION_CHECKS = [
  'Closed after clean >1R W or max 2 trades',
  'Did not exceed $600 daily max loss',
  'Closed broker at or before 10:30 PM',
  'No rules were broken',
];

function SessionLogTab({ autoOpen, onAutoOpenDone }) {
  const { useState, useEffect, useMemo } = React;
  const C = window.C;

  const readLogs = () => {
    try { return JSON.parse(localStorage.getItem('session_logs') || '[]').sort((a,b)=>b.date.localeCompare(a.date)); }
    catch { return []; }
  };
  const readPresession = () => {
    try { return JSON.parse(localStorage.getItem('presession_logs') || '[]').sort((a,b)=>b.date.localeCompare(a.date)); }
    catch { return []; }
  };

  const [logs, setLogs] = useState(readLogs);
  const [psLogs, setPsLogs] = useState(readPresession);
  const [editDate, setEditDate] = useState('');
  const [editResult, setEditResult] = useState('yes');
  const [editChecks, setEditChecks] = useState([false,false,false,false]);
  const [showForm, setShowForm] = useState(false);
  const [expandPs, setExpandPs] = useState(null); // date string of expanded presession card

  // Re-read from localStorage when server data loads
  useEffect(() => {
    const onSync = () => { setLogs(readLogs()); setPsLogs(readPresession()); };
    window.addEventListener('dashboard:synced', onSync);
    return () => window.removeEventListener('dashboard:synced', onSync);
  }, []);

  // Re-read presession logs when one is saved
  useEffect(() => {
    const onPs = () => setPsLogs(readPresession());
    window.addEventListener('presession:saved', onPs);
    return () => window.removeEventListener('presession:saved', onPs);
  }, []);

  // Auto-open at 10:29 PM SGT — triggered by parent App timer
  useEffect(()=>{
    if (!autoOpen) return;
    // Pre-fill today's date in SGT
    const sgt = new Date(Date.now() + 8 * 60 * 60 * 1000);
    const todayISO = sgt.toISOString().slice(0,10);
    setEditDate(todayISO);
    setEditResult('yes');
    setEditChecks([false,false,false,false]);
    setShowForm(true);
    if (onAutoOpenDone) onAutoOpenDone();
  },[autoOpen]);

  const saveLogs = (next) => {
    const sorted = [...next].sort((a,b)=>b.date.localeCompare(a.date));
    setLogs(sorted);
    localStorage.setItem('session_logs', JSON.stringify(sorted));
  };

  const submitEntry = () => {
    if (!editDate) return;
    const next = logs.filter(l => l.date !== editDate);
    next.push({ date: editDate, ts: new Date().toISOString(), result: editResult, checks: editChecks });
    saveLogs(next);
    setShowForm(false);
    setEditDate('');
    setEditChecks([false,false,false,false]);
  };

  const removeLog = (date) => {
    saveLogs(logs.filter(l => l.date !== date));
  };

  const removePsLog = (date) => {
    const next = psLogs.filter(l => l.date !== date);
    setPsLogs(next);
    localStorage.setItem('presession_logs', JSON.stringify(next));
  };

  // Stats
  const total   = logs.length;
  const yesLogs = logs.filter(l => l.result === 'yes');
  const compPct = total ? Math.round(yesLogs.length / total * 100) : 0;

  let streak = 0;
  for (const l of logs) { if (l.result === 'yes') streak++; else break; }
  let longest = 0, cur = 0;
  [...logs].reverse().forEach(l => { if (l.result==='yes'){cur++;longest=Math.max(longest,cur);}else cur=0; });

  const checkTotals = [0,0,0,0], checkYes = [0,0,0,0];
  logs.forEach(l => {
    if (!l.checks) return;
    l.checks.forEach((v,i) => { checkTotals[i]++; if(v) checkYes[i]++; });
  });

  const sectionStyle = { background:C.surface, border:`1px solid ${C.border}`, borderRadius:3, overflow:'hidden' };

  const BigStat = ({label, value, color}) => (
    <div style={{ padding:'20px 0' }}>
      <div style={{ fontSize:10, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.1em', color:C.muted, marginBottom:6 }}>{label}</div>
      <div style={{ fontSize:52, fontWeight:900, letterSpacing:'-0.03em', lineHeight:1, color: color || C.text }}>{value}</div>
    </div>
  );

  const resultBadge = (result) => {
    if (result === 'yes') return <span style={{ fontSize:11, fontWeight:700, padding:'2px 9px', borderRadius:20, background:'rgba(93,184,120,0.12)', color:'rgb(93,184,120)' }}>Good</span>;
    if (result === 'no')  return <span style={{ fontSize:11, fontWeight:700, padding:'2px 9px', borderRadius:20, background:'rgba(224,100,80,0.12)', color:'rgb(224,100,80)' }}>Broke rules</span>;
    return <span style={{ fontSize:11, fontWeight:700, padding:'2px 9px', borderRadius:20, background:C.surface2, color:C.muted }}>Skipped</span>;
  };

  return (
    <div style={{ flex:1, overflowY:'auto', padding:'24px 32px 40px' }}>

      {/* Hero stats */}
      <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:0, borderBottom:`1px solid ${C.border}`, marginBottom:32 }}>
        <BigStat label="Current Streak" value={`${streak}🔥`} color={streak>=3?'rgb(93,184,120)':streak===0?'rgb(224,100,80)':C.text} />
        <div style={{width:1,background:C.border,margin:'20px 32px'}} />
        <BigStat label="Longest Streak" value={longest} color={C.accent} />
        <div style={{width:1,background:C.border,margin:'20px 32px'}} />
        <BigStat label="Rule Compliance" value={`${compPct}%`} color={compPct>=80?'rgb(93,184,120)':compPct<50?'rgb(224,100,80)':C.text} />
        <div style={{width:1,background:C.border,margin:'20px 32px'}} />
        <BigStat label="Sessions Logged" value={total} color={C.muted} />
      </div>

      {total > 0 && (
        <div style={{ display:'grid', gridTemplateColumns:'340px 1fr', gap:24, marginBottom:24 }}>
          {/* Per-rule compliance */}
          <div style={sectionStyle}>
            <div style={{ fontSize:10, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.1em', color:C.muted, padding:'12px 16px', borderBottom:`1px solid ${C.border}` }}>Per-Rule Compliance</div>
            <div>
              {SESSION_CHECKS.map((label, i) => {
                const pct = checkTotals[i] ? Math.round(checkYes[i] / checkTotals[i] * 100) : 0;
                const color = pct>=80?'rgb(93,184,120)':pct<50?'rgb(224,100,80)':'rgb(140,150,170)';
                return (
                  <div key={i} style={{ display:'grid', gridTemplateColumns:'1fr 100px 40px', alignItems:'center', gap:12, padding:'12px 16px', borderBottom:`1px solid ${C.border}` }}>
                    <span style={{ fontSize:12, color:C.muted, lineHeight:1.4 }}>{label}</span>
                    <div style={{ height:4, background:C.surface2, borderRadius:2, overflow:'hidden' }}>
                      <div style={{ width:`${pct}%`, height:'100%', background:color, borderRadius:2, transition:'width 0.4s' }} />
                    </div>
                    <span style={{ fontSize:12, fontWeight:700, textAlign:'right', color }}>{pct}%</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Session history */}
          <div style={sectionStyle}>
            <div style={{ fontSize:10, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.1em', color:C.muted, padding:'12px 16px', borderBottom:`1px solid ${C.border}` }}>Session History</div>
            <div style={{ overflowY:'auto', maxHeight:300 }}>
              <table style={{ width:'100%', borderCollapse:'collapse', fontSize:13 }}>
                <thead>
                  <tr>
                    {['Date','Result','R1','R2','R3','R4',''].map((h,i) => (
                      <th key={i} style={{ background:C.surface2, color:C.muted, fontSize:10, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.08em', padding:'8px 12px', textAlign: i>1&&i<6?'center':'left', borderBottom:`1px solid ${C.border}`, whiteSpace:'nowrap' }}
                        title={i>=2&&i<=5?SESSION_CHECKS[i-2]:undefined}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {logs.map(l => {
                    const d = new Date(l.date + 'T12:00:00');
                    const dateStr = d.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'});
                    return (
                      <tr key={l.date} style={{ borderBottom:`1px solid ${C.border}` }}>
                        <td style={{ padding:'9px 12px', color:C.muted, fontSize:12, whiteSpace:'nowrap' }}>{dateStr}</td>
                        <td style={{ padding:'9px 12px' }}>{resultBadge(l.result)}</td>
                        {(l.checks||[false,false,false,false]).map((v,i) => (
                          <td key={i} style={{ padding:'9px 12px', textAlign:'center', fontSize:13 }}>
                            {v ? <span style={{color:'rgb(93,184,120)'}}>✓</span> : <span style={{color:C.border}}>·</span>}
                          </td>
                        ))}
                        <td style={{ padding:'9px 12px' }}>
                          <button onClick={()=>removeLog(l.date)} style={{ background:'none', border:'none', color:C.border, cursor:'pointer', fontSize:11, padding:'2px 4px', borderRadius:3 }}>✕</button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Pre-session checklist section */}
      <div style={{...sectionStyle, marginBottom:24}}>
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'12px 16px',borderBottom:`1px solid ${C.border}`}}>
          <span style={{fontSize:10,fontWeight:700,textTransform:'uppercase',letterSpacing:'0.1em',color:C.muted}}>Pre-session checklist</span>
          <button
            onClick={()=>window.dispatchEvent(new CustomEvent('dashboard:openPresession'))}
            style={{background:C.accent,border:'none',color:C.surface,padding:'5px 14px',borderRadius:3,fontSize:11,fontWeight:700,cursor:'pointer',fontFamily:'Barlow'}}>
            + Run today's checklist
          </button>
        </div>
        {psLogs.length === 0
          ? <div style={{padding:'20px 16px',color:C.muted,fontSize:12}}>No pre-open gate entries yet. The gate opens automatically at 9:30 PM SGT.</div>
          : psLogs.slice(0,10).map(ps => {
              const d = new Date(ps.date+'T12:00:00');
              const dateStr = d.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'});
              const isOpen = expandPs === ps.date;
              const isGateFormat = !!ps.outcome;
              const cleared = ps.outcome === 'cleared';

              // legacy checklist-format entries
              const psDone = ps.done ?? Object.values(ps.checks||{}).filter(Boolean).length;
              const psTotal = ps.total ?? Object.keys(ps.checks||{}).length;
              const allDone = psDone === psTotal;

              const GATE_LABELS = { q1:'State — drained?', q2:'State — fill the night?', tells:'Tells — chase urge', prep:'Prep specs', frame:'Frame bound' };

              return (
                <div key={ps.date} style={{borderBottom:`1px solid ${C.border}`}}>
                  <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'10px 16px'}}>
                    <div onClick={()=>setExpandPs(isOpen ? null : ps.date)}
                      style={{display:'flex',alignItems:'center',gap:12,cursor:'pointer',flex:1}}>
                      <span style={{fontSize:12,color:C.muted}}>{dateStr}</span>
                      {isGateFormat ? (
                        <span style={{fontSize:11,fontWeight:700,padding:'2px 8px',borderRadius:10,
                          background: cleared?'rgba(93,184,120,0.12)':'rgba(224,100,80,0.10)',
                          color: cleared?'rgb(93,184,120)':'rgb(224,100,80)'}}>
                          {cleared ? '✓ Cleared' : '✕ Stood down'}
                        </span>
                      ) : (
                        <span style={{fontSize:11,fontWeight:700,padding:'2px 8px',borderRadius:10,
                          background: allDone?'rgba(93,184,120,0.12)':'rgba(224,100,80,0.10)',
                          color: allDone?'rgb(93,184,120)':'rgb(224,100,80)'}}>
                          {psDone}/{psTotal} complete
                        </span>
                      )}
                      {ps.score > 0 && (() => {
                        const sc = ['','Terrible','Poor','Neutral','Good','Excellent'][ps.score];
                        const col = ['','rgb(224,100,80)','rgb(220,130,60)','rgb(160,150,80)','rgb(100,180,120)','rgb(93,184,120)'][ps.score];
                        return <span style={{fontSize:11,fontWeight:700,padding:'2px 8px',borderRadius:10,background:'rgba(255,255,255,0.05)',color:col}}>{ps.score}/5 · {sc}</span>;
                      })()}
                    </div>
                    <div style={{display:'flex',alignItems:'center',gap:8}}>
                      <span onClick={()=>setExpandPs(isOpen ? null : ps.date)} style={{fontSize:11,color:C.muted,cursor:'pointer'}}>{isOpen?'▲':'▼'}</span>
                      <button onClick={()=>removePsLog(ps.date)} style={{background:'none',border:'none',color:C.border,cursor:'pointer',fontSize:13,padding:'2px 4px',borderRadius:3,lineHeight:1}} title="Delete">✕</button>
                    </div>
                  </div>
                  {isOpen && (
                    <div style={{padding:'0 16px 14px',display:'flex',flexDirection:'column',gap:6}}>
                      {ps.notes && (
                        <div style={{fontSize:11,color:C.muted,fontStyle:'italic',padding:'6px 10px',background:C.surface2,borderRadius:3,marginBottom:4,lineHeight:1.5}}>
                          "{ps.notes}"
                        </div>
                      )}
                      {isGateFormat ? (
                        <>
                          {!cleared && (
                            <div style={{fontSize:11,color:'rgb(224,100,80)',fontFamily:'monospace',padding:'6px 10px',background:'rgba(224,100,80,0.08)',borderRadius:3,marginBottom:4}}>
                              Red gate — stood down at: {Object.entries(GATE_LABELS).find(([k])=>ps[k]==='red')?.[1] || '—'}
                            </div>
                          )}
                          {Object.entries(GATE_LABELS).map(([key,label])=>{
                            const v = ps[key];
                            if (v === undefined) return null;
                            const ok = v === 'ok';
                            return (
                              <div key={key} style={{display:'flex',gap:8,alignItems:'center',fontSize:11,color:ok?C.text:C.muted}}>
                                <span style={{color:ok?'rgb(93,184,120)':'rgb(224,100,80)',fontSize:12}}>{ok?'✓':'✕'}</span>
                                <span>{label}</span>
                              </div>
                            );
                          })}
                          {ps.specs && (ps.specs.t || ps.specs.dir || ps.specs.risk) && (
                            <div style={{fontSize:11,color:C.muted,padding:'6px 10px',background:C.surface2,borderRadius:3,marginTop:4,lineHeight:1.6,fontFamily:'monospace'}}>
                              {ps.specs.t && <div>Setup: {ps.specs.t}</div>}
                              {ps.specs.dir && <div>Direction: {ps.specs.dir}</div>}
                              {ps.specs.risk && <div>Risk: {ps.specs.risk}</div>}
                            </div>
                          )}
                        </>
                      ) : (
                        Object.entries(ps.checks||{}).map(([id,val])=>{
                          const item = (window.PS_ITEMS||[]).find(i=>i.id===id);
                          return (
                            <div key={id} style={{display:'flex',gap:8,alignItems:'center',fontSize:11,color:val?C.text:C.muted}}>
                              <span style={{color:val?'rgb(93,184,120)':C.border,fontSize:12}}>{val?'✓':'·'}</span>
                              <span>{item?.title||id}</span>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              );
            })
        }
      </div>

      {/* Log session form */}
      <div style={sectionStyle}>
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'12px 16px', borderBottom:`1px solid ${C.border}` }}>
          <span style={{ fontSize:10, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.1em', color:C.muted }}>Log a Session</span>
          <button onClick={()=>setShowForm(v=>!v)}
            style={{ background:showForm?C.surface2:'transparent', border:`1px solid ${C.border}`, color:showForm?C.text:C.muted, padding:'4px 14px', borderRadius:3, fontSize:11, fontWeight:600, cursor:'pointer', fontFamily:'Barlow' }}>
            {showForm ? 'Cancel' : '+ Add Entry'}
          </button>
        </div>
        {showForm && (
          <div style={{ padding:'16px' }}>
            <div style={{ display:'flex', gap:16, marginBottom:16, flexWrap:'wrap' }}>
              <div>
                <div style={{ fontSize:10, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.08em', color:C.muted, marginBottom:6 }}>Date</div>
                <input type="date" value={editDate} onChange={e=>setEditDate(e.target.value)}
                  style={{ background:C.surface2, border:`1px solid ${C.border}`, borderRadius:3, color:C.text, padding:'8px 12px', fontSize:13, outline:'none', fontFamily:'Barlow' }} />
              </div>
              <div>
                <div style={{ fontSize:10, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.08em', color:C.muted, marginBottom:6 }}>Result</div>
                <div style={{ display:'flex', gap:8 }}>
                  {['yes','no','skipped'].map(r => (
                    <button key={r} onClick={()=>setEditResult(r)}
                      style={{ background:editResult===r?C.surface2:'transparent', border:`1px solid ${editResult===r?C.accent:C.border}`, color:editResult===r?C.text:C.muted, padding:'6px 14px', borderRadius:3, fontSize:12, fontWeight:editResult===r?700:400, cursor:'pointer', fontFamily:'Barlow', textTransform:'capitalize' }}>
                      {r === 'yes' ? '✅ Good' : r === 'no' ? '❌ Broke rules' : '— Skipped'}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div style={{ marginBottom:16 }}>
              <div style={{ fontSize:10, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.08em', color:C.muted, marginBottom:8 }}>Rules followed</div>
              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8 }}>
                {SESSION_CHECKS.map((label,i) => (
                  <label key={i} style={{ display:'flex', alignItems:'flex-start', gap:8, fontSize:12, color:C.text, cursor:'pointer', lineHeight:1.4 }}>
                    <input type="checkbox" checked={editChecks[i]} onChange={e=>{ const c=[...editChecks]; c[i]=e.target.checked; setEditChecks(c); }} style={{ marginTop:2, accentColor:'rgb(93,184,120)' }} />
                    {label}
                  </label>
                ))}
              </div>
            </div>
            <button onClick={submitEntry} disabled={!editDate}
              style={{ background:editDate?C.accent:C.surface2, border:'none', color:editDate?C.surface:C.dim, padding:'8px 20px', borderRadius:3, fontSize:13, fontWeight:700, cursor:editDate?'pointer':'default', fontFamily:'Barlow' }}>
              Save Session
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

Object.assign(window, { SessionLogTab, SESSION_CHECKS });
