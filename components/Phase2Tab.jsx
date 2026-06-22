// Phase 2 Tracker — Chapter 2 clean-rep gate
// Trades come from ibkr_trades; Phase 2 stores tags + notes keyed by IBKR trade ID.
const Phase2Tab = () => {
  const C = window.C;
  const TODAY = new Date().toISOString().slice(0, 10);
  const KEY = 'phase2_tracker_v1';


  // Migrate old db format (trades array) → new format (tags map)
  const EMPTY_DB = { gateTarget: 20, pfGate: 1.5, sessions: {}, tags: {} };

  const SEED_TAGS = {
    '2026-06-15-INTC  260618C00130000-20260615094300': {
      tag: 'clean',
      note: '130 reclaim. ATH was the written TP — stalled short. Partial into the wick, rest cut at BE. Held for the target, didn\'t chase it.',
    },
    '2026-06-15-AMD   260618C00555000-20260615100352': {
      tag: 'clean',
      note: '2nd attempt after missing 1st OR entry. Waited for PA above 554, rejected immediately + 5m structure break. Cut. No re-entry.',
    },
  };

  const load = () => {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      // migrate old format that had a trades array
      if (parsed.trades && !parsed.tags) {
        parsed.tags = {};
        delete parsed.trades;
      }
      if (!parsed.tags) parsed.tags = {};
      return parsed;
    } catch { return null; }
  };

  const readIbkr = () => {
    try { return JSON.parse(localStorage.getItem('ibkr_trades') || '[]'); } catch { return []; }
  };

  const readJournals = () => {
    try { return JSON.parse(localStorage.getItem('trade_journals') || '{}'); } catch { return {}; }
  };

  const [db, setDb] = React.useState(() => {
    const existing = load() || JSON.parse(JSON.stringify(EMPTY_DB));
    // seed June 15 tags if missing
    let changed = false;
    Object.entries(SEED_TAGS).forEach(([id, tag]) => {
      if (!existing.tags[id]) { existing.tags[id] = tag; changed = true; }
    });
    if (changed) try { localStorage.setItem(KEY, JSON.stringify(existing)); } catch {}
    return existing;
  });

  const [ibkr, setIbkr] = React.useState(readIbkr);
  const [journals, setJournals] = React.useState(readJournals);
  const [expandNote, setExpandNote] = React.useState(null); // trade id with open note editor
  const [noteText, setNoteText] = React.useState('');

  // Re-read ibkr trades when they change (import)
  React.useEffect(() => {
    const onSync = () => { setIbkr(readIbkr()); setJournals(readJournals()); };
    window.addEventListener('dashboard:synced', onSync);
    window.addEventListener('storage', onSync);
    return () => { window.removeEventListener('dashboard:synced', onSync); window.removeEventListener('storage', onSync); };
  }, []);

  const save = (next) => {
    localStorage.setItem(KEY, JSON.stringify(next));
    setDb(next);
  };

  const setTag = (ibkrId, tag) => {
    const prev = db.tags[ibkrId] || {};
    const next = { ...db, tags: { ...db.tags, [ibkrId]: { ...prev, tag } } };
    save(next);
  };

  const saveNote = (ibkrId) => {
    const prev = db.tags[ibkrId] || {};
    const next = { ...db, tags: { ...db.tags, [ibkrId]: { ...prev, note: noteText } } };
    save(next);
    setExpandNote(null);
  };

  const openNote = (id, existing) => {
    setNoteText(existing || '');
    setExpandNote(id);
  };

  // ── Derived stats ──────────────────────────────────────────────────────────
  const taggedTrades = ibkr
    .filter(t => db.tags[t.id])
    .map(t => ({ ...t, ...db.tags[t.id] }));

  const clean = taggedTrades.filter(t => t.tag === 'clean');
  const reps = clean.length;

  const outcome = (pnl) => { if (Math.abs(pnl) < 25) return 'scratch'; return pnl > 0 ? 'win' : 'loss'; };
  const dec = clean.filter(t => outcome(t.pnl) !== 'scratch');
  const wins = dec.filter(t => t.pnl > 0);
  const losses = dec.filter(t => t.pnl < 0);
  const gw = wins.reduce((a, b) => a + b.pnl, 0);
  const gl = Math.abs(losses.reduce((a, b) => a + b.pnl, 0));
  const pf = gl > 0 ? gw / gl : (gw > 0 ? Infinity : 0);
  const wr = dec.length ? wins.length / dec.length * 100 : null;
  const aw = wins.length ? gw / wins.length : 0;
  const al = losses.length ? gl / losses.length : 0;
  const rr = al > 0 ? aw / al : 0;

  const todayTrades = ibkr.filter(t => t.date === TODAY);
  const todayTagged = todayTrades.filter(t => db.tags[t.id]);
  const todayClean = todayTagged.filter(t => db.tags[t.id]?.tag === 'clean');
  const todayPnl = todayClean.reduce((a, b) => a + b.pnl, 0);

  // ── Styles ────────────────────────────────────────────────────────────────
  const green = 'rgb(93,184,120)';
  const red = 'rgb(224,100,80)';
  const cyan = '#5ABCCC';
  const caution = '#E0A33E';
  const border = C.line || C.border || '#283640';
  const panel = { background: C.panel || C.card || C.surface || '#161F25', border: `1px solid ${border}`, borderRadius: 14, padding: 20, marginTop: 16 };
  const mono = { fontFamily: "'JetBrains Mono','SF Mono',ui-monospace,Menlo,monospace", fontVariantNumeric: 'tabular-nums' };
  const lbl = { ...mono, fontSize: 10.5, letterSpacing: '0.14em', textTransform: 'uppercase', color: C.muted, marginBottom: 6, display: 'block' };
  const statBox = { background: C.bg2 || C.surface2 || '#1C272E', border: `1px solid ${border}`, borderRadius: 10, padding: '13px 14px', flex: 1, minWidth: 0 };

  const pillStyle = (type) => {
    const map = { locked: { bg: 'rgba(224,163,62,.12)', color: caution }, open: { bg: 'rgba(93,184,120,.12)', color: green }, done: { bg: 'rgba(224,100,80,.12)', color: red }, gate: { bg: 'rgba(63,182,139,.12)', color: green }, building: { bg: 'rgba(224,163,62,.12)', color: caution } };
    const s = map[type] || map.locked;
    return { display: 'inline-flex', alignItems: 'center', gap: 7, ...mono, fontSize: 11, letterSpacing: '0.1em', textTransform: 'uppercase', padding: '5px 11px', borderRadius: 20, background: s.bg, color: s.color };
  };
  const dot = (color) => ({ width: 7, height: 7, borderRadius: '50%', background: color, flexShrink: 0 });

  const tagBtn = (label, active, color, onClick) => (
    <button onClick={onClick} style={{
      ...mono, fontSize: 10, letterSpacing: '0.08em', textTransform: 'uppercase',
      padding: '3px 9px', borderRadius: 5, cursor: 'pointer', border: `1px solid ${active ? color : border}`,
      background: active ? `${color}22` : 'transparent', color: active ? color : C.muted, transition: '0.15s',
    }}>{label}</button>
  );

  const fmt = (n) => (n < 0 ? '-$' : '$') + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 });

  // sorted ibkr trades: most recent first, only show tagged + today's untagged
  const displayTrades = [...ibkr]
    .sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : a.openTime < b.openTime ? -1 : 1)
    .filter(t => db.tags[t.id] || t.date === TODAY);

  return (
    <div style={{ padding: '20px 18px 80px', overflowY: 'auto', height: '100%' }}>
      <div style={{ maxWidth: 860, margin: '0 auto' }}>

        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <div style={{ ...mono, fontSize: 11, letterSpacing: '0.18em', textTransform: 'uppercase', color: C.muted, marginBottom: 2 }}>Chapter 2 · clean slate</div>
            <div style={{ fontSize: 24, fontWeight: 700, letterSpacing: '-0.01em' }}>Chapter 2 | Vanity Tracker</div>
            <div style={{ color: C.muted, fontSize: 13.5, marginTop: 2 }}>20 clean reps at PF ≥ 1.5 → Phase 3. Tag trades from your IBKR log below.</div>
          </div>
        </div>

        {/* Gate */}
        <div style={panel}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 14 }}>
            <div>
              <span style={lbl}>Clean reps banked</span>
              <span style={{ ...mono, fontSize: 34, fontWeight: 600 }}>{reps}<small style={{ fontSize: 16, color: C.muted, fontWeight: 400 }}> / 20</small></span>
            </div>
            <div style={{ textAlign: 'right' }}>
              <span style={lbl}>Gate status</span>
              <span style={pillStyle(reps >= 20 ? 'gate' : 'building')}>
                <span style={dot(reps >= 20 ? green : caution)} />
                {reps >= 20 ? 'Reached' : 'Building'}
              </span>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(20, 1fr)', gap: 5 }}>
            {Array.from({ length: 20 }).map((_, i) => {
              const t = clean[i];
              const filled = t && outcome(t.pnl) !== 'scratch';
              const scratch = t && outcome(t.pnl) === 'scratch';
              return (
                <div key={i} title={t ? `${t.symbol} ${fmt(t.pnl)}` : ''} style={{
                  aspectRatio: '1/1.7', borderRadius: 4, border: `1px solid ${filled ? green : border}`,
                  background: filled ? `linear-gradient(180deg,${green},#2C8A68)` : scratch ? '#23323A' : '#10191E',
                  boxShadow: filled ? `0 0 0 1px rgba(63,182,139,.2)` : 'none',
                }} />
              );
            })}
          </div>
          <div style={{ marginTop: 12, fontSize: 12.5, color: C.muted }}>
            {reps >= 20
              ? <><b style={{ color: C.text }}>Gate reached.</b> PF {dec.length ? pf.toFixed(2) : '—'} {pf >= 1.5 ? 'clears 1.5 ✓ — Phase 3 eligible.' : '— still under 1.5, bank cleaner reps first.'}</>
              : <><b style={{ color: C.text }}>{20 - reps} reps to the gate.</b> Running PF {dec.length ? pf.toFixed(2) : '—'}. Clean execution on scratch days still counts as a rep.</>
            }
          </div>
        </div>

        {/* Edge stats */}
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 16 }}>
          {[
            { v: dec.length ? (pf === Infinity ? '∞' : pf.toFixed(2)) : '—', color: dec.length ? (pf >= 1.5 ? green : red) : C.muted, k: 'Profit factor', t: 'gate ≥ 1.50' },
            { v: wr !== null ? wr.toFixed(0) + '%' : '—', color: C.text, k: 'Win rate', t: 'decisive only' },
            { v: rr ? rr.toFixed(2) + 'x' : '—', color: C.text, k: 'R:R realised', t: '1.75 now → 2.50 P3', arc: rr },
            { v: wins.length ? fmt(aw) : '—', color: wins.length ? green : C.muted, k: 'Avg win', t: 'the Phase 3 lever' },
          ].map((s, i) => (
            <div key={i} style={statBox}>
              <div style={{ ...mono, fontSize: 22, fontWeight: 600, color: s.color }}>{s.v}</div>
              <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>{s.k}</div>
              <div style={{ ...mono, fontSize: 10.5, color: C.muted, marginTop: 5, opacity: 0.7 }}>{s.t}</div>
              {s.arc !== undefined && (
                <div style={{ height: 4, borderRadius: 3, background: '#10191E', marginTop: 8, overflow: 'hidden' }}>
                  <span style={{ display: 'block', height: '100%', width: Math.min(100, (s.arc / 2.5) * 100) + '%', background: cyan }} />
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Trade log — IBKR trades with Phase 2 tagging */}
        <div style={panel}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <span style={lbl}>Trade log</span>
            <span style={{ ...mono, fontSize: 10.5, color: C.muted }}>
              {taggedTrades.length} tagged · {clean.length} clean
            </span>
          </div>

          {displayTrades.length === 0 ? (
            <div style={{ color: C.muted, textAlign: 'center', padding: 20, fontSize: 13 }}>
              No trades yet. Import from IBKR in the Trade Log tab — today's trades will appear here for tagging.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {displayTrades.map(t => {
                const tag = db.tags[t.id];
                const note = tag?.note || '';
                const journal = journals[t.id] || {};
                const pnlColor = t.pnl > 25 ? green : t.pnl < -25 ? red : C.muted;
                const isExpanded = expandNote === t.id;

                return (
                  <div key={t.id} style={{ background: C.bg2 || C.surface2 || '#1C272E', border: `1px solid ${tag?.tag === 'clean' ? `${green}44` : tag?.tag === 'violation' ? `${red}44` : border}`, borderRadius: 10, padding: '12px 14px' }}>
                    {/* Top row */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <span style={{ ...mono, fontSize: 11, color: C.muted, flexShrink: 0 }}>{t.date.slice(5)}</span>
                      <span style={{ fontWeight: 700, fontSize: 13 }}>{t.symbol}</span>
                      <span style={{ color: C.muted, fontSize: 12 }}>{t.desc}</span>
                      <span style={{ color: C.muted, fontSize: 12 }}>{t.openTime?.slice(0, 5)}</span>
                      <span style={{ color: C.muted, fontSize: 12 }}>{t.qty} ct</span>
                      <span style={{ ...mono, fontWeight: 700, fontSize: 13, color: pnlColor, marginLeft: 'auto' }}>
                        {t.pnl >= 0 ? '+' : ''}{fmt(t.pnl)}
                      </span>
                    </div>

                    {/* Journal note from Trade Log (read-only) */}
                    {(journal.good || journal.takeaway) && (
                      <div style={{ marginTop: 8, padding: '7px 10px', background: 'rgba(90,188,204,0.05)', borderRadius: 6, borderLeft: `2px solid ${cyan}` }}>
                        {journal.good && <div style={{ fontSize: 11.5, color: C.muted, marginBottom: journal.takeaway ? 4 : 0 }}><b style={{ color: C.text }}>Good:</b> {journal.good}</div>}
                        {journal.takeaway && <div style={{ fontSize: 11.5, color: C.muted }}><b style={{ color: C.text }}>Takeaway:</b> {journal.takeaway}</div>}
                      </div>
                    )}

                    {/* Tag buttons + phase 2 note */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                      {tagBtn('Clean', tag?.tag === 'clean', green, () => setTag(t.id, tag?.tag === 'clean' ? null : 'clean'))}
                      {tagBtn('Violation', tag?.tag === 'violation', red, () => setTag(t.id, tag?.tag === 'violation' ? null : 'violation'))}
                      <button onClick={() => isExpanded ? setExpandNote(null) : openNote(t.id, note)} style={{
                        ...mono, fontSize: 10, letterSpacing: '0.08em', textTransform: 'uppercase',
                        padding: '3px 9px', borderRadius: 5, cursor: 'pointer',
                        border: `1px solid ${note ? cyan + '88' : border}`,
                        background: note ? `${cyan}11` : 'transparent',
                        color: note ? cyan : C.muted, transition: '0.15s',
                      }}>
                        {note ? 'Edit note' : '+ Note'}
                      </button>
                      {note && !isExpanded && (
                        <span style={{ fontSize: 11.5, color: C.muted, fontStyle: 'italic', marginLeft: 4 }}>{note}</span>
                      )}
                    </div>

                    {isExpanded && (
                      <div style={{ marginTop: 8 }}>
                        <textarea
                          value={noteText}
                          onChange={e => setNoteText(e.target.value)}
                          rows={2}
                          autoFocus
                          placeholder="Entry read, execution, why exit…"
                          style={{ width: '100%', background: '#10191E', border: `1px solid ${border}`, color: C.text, borderRadius: 6, padding: '8px 10px', ...mono, fontSize: 12, resize: 'vertical', outline: 'none', boxSizing: 'border-box' }}
                        />
                        <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                          <button onClick={() => saveNote(t.id)} style={{ background: green, color: '#06140E', border: 'none', borderRadius: 6, padding: '6px 14px', fontWeight: 600, fontSize: 12, cursor: 'pointer' }}>Save</button>
                          <button onClick={() => setExpandNote(null)} style={{ background: 'transparent', border: `1px solid ${border}`, color: C.muted, borderRadius: 6, padding: '6px 12px', fontSize: 12, cursor: 'pointer' }}>Cancel</button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <button onClick={() => { if (confirm('Reset all Phase 2 tags and notes? Your IBKR trades are not affected.')) save(JSON.parse(JSON.stringify(EMPTY_DB))); }} style={{ background: 'transparent', border: `1px solid ${border}`, color: C.muted, borderRadius: 9, padding: '8px 12px', fontSize: 12, cursor: 'pointer', marginTop: 14 }}>
            Reset tracker
          </button>
        </div>

        <div style={{ textAlign: 'center', color: C.muted, fontSize: 11.5, marginTop: 26, ...mono }}>
          Discipline is the edge · stop placement &amp; runner management = R:R → 2.5
        </div>
      </div>
    </div>
  );
};
