'use client';
import { useEffect, useRef, useState } from 'react';

type Metrics = {
  integratedLUFS: number | null;
  loudnessRangeLU: number | null;
  shortTermMaxLUFS?: number | null;
  momentaryMaxLUFS?: number | null;
  truePeakDBTP?: number | null;
  samplePeakDBFS?: number | null;
  thresholdLUFS?: number | null;
  raw?: string;
};
type TimelinePoint = { t: number, M?: number, S?: number };
type FileResult = { name: string; sizeMB: number; metrics?: Metrics; timeline?: TimelinePoint[]; error?: string };

const MAX_FILES = Number(process.env.NEXT_PUBLIC_MAX_FILES || 10);
const MAX_FILE_MB = Number(process.env.NEXT_PUBLIC_MAX_FILE_MB || 50);
const MAX_TOTAL_MB = Number(process.env.NEXT_PUBLIC_MAX_TOTAL_MB || 200);

const genreTargets: Record<string, { target: number, note: string }> = {
  "Streaming (-14 LUFS)": { target: -14, note: "Match platform normalization; preserve dynamics" },
  "Pop / Hip-Hop (-9.5 LUFS)": { target: -9.5, note: "Aggressive but avoid pumping/clipping" },
  "EDM Club (-9 LUFS)": { target: -9, note: "Tight limiting; watch for transient loss" },
  "Acoustic / Classical (-16 LUFS)": { target: -16, note: "Natural dynamics; gentle limiting" }
};

const serviceTargets: Record<string, { target: number; note: string }> = {
  'Spotify (Normal)': { target: -14, note: '≈ -14 LUFS, peaks ≤ -1 dBTP' },
  'Spotify (Loud)':   { target: -11, note: 'User “Loud” setting' },
  'Apple Music':      { target: -16, note: 'Sound Check ≈ -16 LUFS, TP ≤ -1 dBTP' },
  'YouTube':          { target: -14, note: '≈ -14 LUFS, TP ≤ -1 dBTP' },
  'Tidal':            { target: -14, note: '≈ -14 LUFS (Normal), varies' },
  'Amazon Music':     { target: -14, note: '≈ -14 LUFS, TP ≤ -1 dBTP' },
  'Broadcast TV (EBU R128)': { target: -23, note: 'Program -23 LUFS, TP ≤ -1 dBTP' },
};

// --- Normalization Preview helper ---
type PreviewRow = { service: string; target: number; gainDB: number; tpRisk?: string };
function buildNormalizationPreview(integrated: number | null | undefined, tp: number | null | undefined): PreviewRow[] {
  if (integrated == null || !isFinite(integrated)) return [];
  const rows: PreviewRow[] = [];
  for (const [svc, spec] of Object.entries(serviceTargets)) {
    const gainDB = spec.target - integrated; // + up / - down
    let tpRisk: string | undefined;
    if (tp != null && isFinite(tp) && gainDB > 0) {
      const projectedTP = tp + gainDB;
      if (projectedTP > -1.0) tpRisk = `TP ≈ ${projectedTP.toFixed(2)} dBTP (> -1 dBTP)`;
    }
    rows.push({ service: svc, target: spec.target, gainDB, tpRisk });
  }
  rows.sort((a, b) => Math.abs(b.gainDB) - Math.abs(a.gainDB));
  return rows;
}

export default function Page() {
  const [files, setFiles] = useState<File[]>([]);
  const [results, setResults] = useState<FileResult[]>([]);
  const [genre, setGenre] = useState<string>('Streaming (-14 LUFS)');
  const [mode, setMode] = useState<'genre' | 'service'>('genre');
  const [service, setService] = useState<string>('Spotify (Normal)');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);

  function pick(e: React.ChangeEvent<HTMLInputElement>) {
    if (!e.target.files) return;
    setFiles(Array.from(e.target.files));
  }
  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setFiles(Array.from(e.dataTransfer.files || []));
  }
  function validate(list: File[]) {
    let total = 0;
    if (list.length > MAX_FILES) return `Too many files (max ${MAX_FILES})`;
    for (const f of list) {
      const mb = f.size / (1024 * 1024);
      total += mb;
      if (mb > MAX_FILE_MB) return `${f.name} exceeds per-file limit (${MAX_FILE_MB} MB)`;
    }
    if (total > MAX_TOTAL_MB) return `Total upload size exceeds ${MAX_TOTAL_MB} MB`;
    return null;
  }

  async function analyze() {
    setError(null);
    const v = validate(files);
    if (v) { setError(v); return; }
    setBusy(true);
    try {
      const form = new FormData();
      files.forEach(f => form.append('audio', f));
      const res = await fetch('/api/analyze/batch', { method: 'POST', body: form });
      if (!res.ok) throw new Error(await res.text());
      const data: FileResult[] = await res.json();
      setResults(data);
      setSelectedIndex(0);
      drawTimeline(data[0]?.timeline || []);
    } catch (e:any) {
      setError(e.message || 'Batch analyze failed');
    } finally {
      setBusy(false);
    }
  }

  // --- NEW: DPR-scaled timeline drawing with robust sanitization ---
  function drawTimeline(points: TimelinePoint[]) {
    const c = canvasRef.current;
    if (!c) return;

    // device pixel ratio scaling so the line is crisp and visible
    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) ? window.devicePixelRatio : 1;
    const cssW = c.clientWidth || 600;
    const cssH = 200;
    c.width = Math.floor(cssW * dpr);
    c.height = Math.floor(cssH * dpr);
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); // draw in CSS pixels
    ctx.clearRect(0, 0, cssW, cssH);

    // axes
    ctx.strokeStyle = '#234';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(40, 10);
    ctx.lineTo(40, cssH - 20);
    ctx.lineTo(cssW - 10, cssH - 20);
    ctx.stroke();

    // y map
    const y = (val: number) => {
      const min = -30, max = 0;
      const v = Math.max(min, Math.min(max, val));
      return cssH - 20 - ((v - min) / (max - min)) * (cssH - 30);
    };

    // target line (uses current preset)
    const target = (mode === 'genre' ? genreTargets[genre].target : serviceTargets[service].target);
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = '#933';
    ctx.beginPath();
    ctx.moveTo(40, y(target));
    ctx.lineTo(cssW - 10, y(target));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#bcd';
    ctx.font = '12px system-ui, -apple-system, sans-serif';
    ctx.fillText(`Target ${target} LUFS`, Math.max(45, cssW - 160), y(target) - 6);

    // sanitize timeline: prefer S, fallback M; drop NaNs
    const clean = (points || [])
      .map((p, i) => {
        const val = (typeof p.S === 'number' && isFinite(p.S)) ? p.S
                 : (typeof p.M === 'number' && isFinite(p.M)) ? p.M
                 : undefined;
        const t = (typeof p.t === 'number' && isFinite(p.t)) ? p.t : i; // fallback to index
        return (val === undefined) ? null : { t, v: val };
      })
      .filter(Boolean) as { t: number; v: number }[];

    if (!clean.length) {
      ctx.fillStyle = '#8aa';
      ctx.fillText('No per-section LUFS available for this file.', 50, 28);
      return;
    }

    // x mapping (even spacing if maxT == 0)
    const maxT = Math.max(...clean.map(p => p.t));
    const n = clean.length;
    const xFor = (idx: number, t: number) => {
      if (maxT > 0) return 40 + (t / maxT) * (cssW - 50);
      return 40 + (n > 1 ? (idx / (n - 1)) * (cssW - 50) : 0);
    };

    // draw line
    ctx.strokeStyle = '#6ea8ff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    clean.forEach((p, i) => {
      const x = xFor(i, p.t);
      const yy = y(p.v);
      if (i === 0) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
    });
    ctx.stroke();

    // points
    ctx.fillStyle = '#9fc2ff';
    clean.forEach((p, i) => {
      const x = xFor(i, p.t);
      const yy = y(p.v);
      ctx.beginPath();
      ctx.arc(x, yy, 2.2, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  useEffect(() => {
    drawTimeline(results[selectedIndex]?.timeline || []);
  }, [results, selectedIndex, mode, genre, service]);

  function exportCSV() {
    const header = 'Name,SizeMB,IntegratedLUFS,LRA,ShortTermMax,MomentaryMax,TruePeak(dBTP),SamplePeak(dBFS)\n';
    const rows = results.map(r => [
      r.name,
      r.sizeMB.toFixed(2),
      safe(r.metrics?.integratedLUFS),
      safe(r.metrics?.loudnessRangeLU),
      safe(r.metrics?.shortTermMaxLUFS),
      safe(r.metrics?.momentaryMaxLUFS),
      safe(r.metrics?.truePeakDBTP ?? r.metrics?.samplePeakDBFS),
      safe(r.metrics?.samplePeakDBFS)
    ].join(','));
    const csv = header + rows.join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'lufs_batch.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  }
  function safe(n: any) { return (n === null || n === undefined || Number.isNaN(n)) ? '' : Number(n).toFixed(2); }
  function fmt(n: any) { return (n === null || n === undefined || Number.isNaN(n)) ? '—' : Number(n).toFixed(2); }

  const current = results[selectedIndex];

  return (
    <main>
      <h1 style={{ fontSize: 30, marginBottom: 8 }}>🔊 LUFS Mastering – Pro Plus</h1>

      {/* Preset Mode Switcher + Help */}
      <div style={{ marginBottom: 12, display:'flex', gap:12, alignItems:'center', flexWrap:'wrap' }}>
        <div style={{ display:'flex', gap:8, alignItems:'center' }}>
          <label style={{ opacity:.85, fontSize:12 }}>Preset type:</label>
          <select value={mode} onChange={e=>setMode(e.target.value as 'genre'|'service')}
                  style={{ padding:8, borderRadius:8, background:'#0e1530', color:'#e6ecff', border:'1px solid #1c2b6b' }}>
            <option value="genre">Genre targets</option>
            <option value="service">Streaming services</option>
          </select>
        </div>

        {mode === 'genre' ? (
          <>
            <select value={genre} onChange={e=>setGenre(e.target.value)}
                    style={{ padding:8, borderRadius:8, background:'#0e1530', color:'#e6ecff', border:'1px solid #1c2b6b' }}>
              {Object.keys(genreTargets).map(g => <option key={g} value={g}>{g}</option>)}
            </select>
            <span style={{ fontSize:12, opacity:.85 }}>{genreTargets[genre].note}</span>
          </>
        ) : (
          <>
            <select value={service} onChange={e=>setService(e.target.value)}
                    style={{ padding:8, borderRadius:8, background:'#0e1530', color:'#e6ecff', border:'1px solid #1c2b6b' }}>
              {Object.keys(serviceTargets).map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            <span style={{ fontSize:12, opacity:.85 }}>{serviceTargets[service].note}</span>
          </>
        )}

        <button onClick={()=>setHelpOpen(true)}
                style={{ marginLeft:'auto', padding:'8px 10px', borderRadius:8, background:'#0e1530', color:'#e6ecff', border:'1px solid #1c2b6b' }}>
          ℹ️ Help
        </button>
      </div>

      {/* Upload */}
      <div onDragOver={(e)=>e.preventDefault()} onDrop={onDrop}
           style={{ border:'2px dashed #1c2b6b', borderRadius:12, padding:20, marginBottom:12, background:'#0e1530' }}>
        <div style={{ marginBottom:8 }}>Drag & drop audio files here (batch), or choose files:</div>
        <input type="file" accept="audio/*" multiple onChange={pick} />
      </div>

      <div style={{ fontSize:12, opacity:.8, marginBottom:10 }}>
        Limits: max {MAX_FILES} files, {MAX_FILE_MB} MB each, total {MAX_TOTAL_MB} MB.
      </div>

      <button onClick={analyze} disabled={!files.length || busy}
        style={{ padding:'10px 16px', borderRadius:8, background:'#2d5bff', color:'white', border:'none', opacity:(!files.length||busy)?0.7:1 }}>
        {busy ? 'Analyzing…' : 'Analyze Batch'}
      </button>
      <button onClick={exportCSV} disabled={!results.length}
        style={{ marginLeft:10, padding:'10px 16px', borderRadius:8, background:'#0e1530', color:'#e6ecff', border:'1px solid #1c2b6b' }}>
        Export CSV
      </button>

      {error && <div style={{ background:'#3b1a1a', color:'#ffbaba', padding:12, borderRadius:8, marginTop:12 }}>{error}</div>}

      {results.length > 0 && (
        <div style={{ marginTop:20, display:'grid', gridTemplateColumns:'2fr 1fr', gap:16 }}>
          <div style={{ background:'#0e1530', border:'1px solid #1c2b6b', borderRadius:12, padding:12 }}>
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:8 }}>
              <div style={{ fontWeight:700 }}>Per-Section LUFS</div>
              <select value={String(selectedIndex)} onChange={e=>setSelectedIndex(Number(e.target.value))}>
                {results.map((r,i)=>(<option value={i} key={i}>{r.name}</option>))}
              </select>
            </div>
            <canvas ref={canvasRef} style={{ width:'100%', display:'block' }} />
          </div>
          <div style={{ background:'#0e1530', border:'1px solid #1c2b6b', borderRadius:12, padding:12 }}>
            <div style={{ fontWeight:700, marginBottom:6 }}>Mastering Suggestions</div>
            {renderSuggestions(current, mode, genre, service)}
          </div>
        </div>
      )}

      {results.length > 0 && current?.metrics && (
        <div style={{ marginTop: 16, background:'#0e1530', border:'1px solid #1c2b6b', borderRadius:12, padding:12 }}>
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'baseline', marginBottom:8 }}>
            <div style={{ fontWeight:700 }}>Normalization Preview (by Service)</div>
            <div style={{ fontSize:12, opacity:.8 }}>
              Integrated: {fmt(current.metrics?.integratedLUFS)} LUFS ·
              TP: {fmt((current.metrics?.truePeakDBTP ?? current.metrics?.samplePeakDBFS))} dBTP
            </div>
          </div>
          <table style={{ width:'100%', borderCollapse:'collapse', fontSize:14 }}>
            <thead>
              <tr>
                <th style={{ textAlign:'left', padding:'6px 4px', borderBottom:'1px solid #1c2b6b' }}>Service</th>
                <th style={{ textAlign:'left', padding:'6px 4px', borderBottom:'1px solid #1c2b6b' }}>Target (LUFS)</th>
                <th style={{ textAlign:'left', padding:'6px 4px', borderBottom:'1px solid #1c2b6b' }}>Predicted Gain</th>
                <th style={{ textAlign:'left', padding:'6px 4px', borderBottom:'1px solid #1c2b6b' }}>Note</th>
              </tr>
            </thead>
            <tbody>
              {buildNormalizationPreview(
                current.metrics?.integratedLUFS,
                (current.metrics?.truePeakDBTP ?? current.metrics?.samplePeakDBFS)
              ).map((row, i) => {
                const sign = row.gainDB > 0 ? '+' : '';
                const strong = Math.abs(row.gainDB) >= 1.0;
                return (
                  <tr key={i} style={{ borderBottom:'1px solid #1c2b6b' }}>
                    <td style={{ padding:'6px 4px' }}>{row.service}</td>
                    <td style={{ padding:'6px 4px' }}>{row.target.toFixed(1)}</td>
                    <td style={{ padding:'6px 4px', fontWeight: strong ? 700 : 400 }}>
                      {sign}{row.gainDB.toFixed(1)} dB {row.gainDB > 0 ? '↑ up' : (row.gainDB < 0 ? '↓ down' : '')}
                    </td>
                    <td style={{ padding:'6px 4px', color: row.tpRisk ? '#ffbaba' : '#9fb3ff' }}>
                      {row.tpRisk ?? 'OK'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div style={{ fontSize:12, opacity:.75, marginTop:8 }}>
            Tip: If a service shows <em>+X dB up</em>, consider TP ≤ –1.0 dBTP and limiter oversampling to avoid inter-sample clipping.
          </div>
        </div>
      )}

      {results.length > 0 && (
        <div style={{ marginTop:20 }}>
          <table style={{ width:'100%', borderCollapse:'collapse' }}>
            <thead style={{ background:'#0e1530' }}>
              <tr>
                {['Name','Size (MB)','Integrated LUFS','LRA','Short-term Max','Momentary Max','True Peak','Sample Peak'].map(h=>(
                  <th key={h} style={{ textAlign:'left', padding:'8px 6px', borderBottom:'1px solid #1c2b6b' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {results.map((r,i)=>(
                <tr key={i} style={{ borderBottom:'1px solid #1c2b6b' }}>
                  <td style={{ padding:'6px' }}>{r.name}</td>
                  <td style={{ padding:'6px' }}>{r.sizeMB.toFixed(2)}</td>
                  <td style={{ padding:'6px' }}>{fmt(r.metrics?.integratedLUFS)}</td>
                  <td style={{ padding:'6px' }}>{fmt(r.metrics?.loudnessRangeLU)}</td>
                  <td style={{ padding:'6px' }}>{fmt(r.metrics?.shortTermMaxLUFS)}</td>
                  <td style={{ padding:'6px' }}>{fmt(r.metrics?.momentaryMaxLUFS)}</td>
                  <td style={{ padding:'6px' }}>{fmt(r.metrics?.truePeakDBTP ?? r.metrics?.samplePeakDBFS)}</td>
                  <td style={{ padding:'6px' }}>{fmt(r.metrics?.samplePeakDBFS)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {helpOpen && <HelpModal onClose={()=>setHelpOpen(false)} />}

    </main>
  );
}

function fmt(n:any){ return (n===null||n===undefined) ? '—' : Number(n).toFixed(2); }

function renderSuggestions(r: any, mode: 'genre'|'service', genre: string, service: string) {
  if (!r?.metrics) return <div style={{opacity:.8}}>Analyze a file to see suggestions.</div>;

  const target = (mode === 'genre'
    ? genreTargets[genre].target
    : serviceTargets[service].target);

  const I = r.metrics.integratedLUFS ?? null;
  const tp = (r.metrics.truePeakDBTP ?? r.metrics.samplePeakDBFS) ?? null;
  const lra = r.metrics.loudnessRangeLU ?? null;

  const tips: string[] = [];
  if (I !== null) {
    const diff = I - target;
    const dir = diff > 0 ? 'above' : 'below';
    tips.push(`Integrated loudness is ${Math.abs(diff).toFixed(1)} LU ${dir} the target (${target} LUFS).`);
    if (diff < -0.5) tips.push(`Raise limiter input or add gentle bus compression to approach ${target} LUFS.`);
    if (diff >  0.5) tips.push(`Reduce limiter input/drive or ease compression to avoid unnecessary down-normalization.`);
  } else {
    tips.push('Integrated LUFS not detected — try WAV/AIFF if MP3 parsing is odd.');
  }

  if (tp !== null && tp > -1.0) tips.push(`True Peak ${tp.toFixed(2)} dBTP > -1.0 dBTP — lower the limiter ceiling.`);
  if (lra !== null) {
    if (lra < 3) tips.push('LRA < 3 LU → may be over-compressed; ease bus compression.');
    if (lra > 12) tips.push('LRA > 12 LU → very dynamic; check quiet parts on small speakers.');
  }

  tips.push(`Preset: ${mode === 'genre' ? genre : service}`);
  return <ul style={{ marginLeft:16 }}>{tips.map((t,i)=><li key={i} style={{ margin:'6px 0' }}>{t}</li>)}</ul>;
}

// --- Simple Help Modal ---
function HelpModal({ onClose }: { onClose: ()=>void }) {
  return (
    <div style={{
      position:'fixed', inset:0, background:'rgba(0,0,0,0.5)',
      display:'flex', alignItems:'center', justifyContent:'center', zIndex:1000
    }}>
      <div style={{ width:'min(760px, 92vw)', background:'#0e1530', color:'#e6ecff', border:'1px solid #1c2b6b', borderRadius:12, padding:16 }}>
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:8 }}>
          <div style={{ fontWeight:800, fontSize:18 }}>Mix/Mastering Helper</div>
          <button onClick={onClose} style={{ background:'transparent', color:'#e6ecff', border:'1px solid #1c2b6b', borderRadius:8, padding:'6px 10px' }}>Close</button>
        </div>
        <div style={{ lineHeight:1.5, fontSize:14 }}>
          <p><b>True Peak (dBTP) vs Sample Peak (dBFS)</b><br/>
          Sample Peak measures the highest PCM sample. True Peak estimates the reconstructed waveform between samples (what your DAC plays).
          Aim for <b>TP ≤ –1.0 dBTP</b> with limiter oversampling. If you see <b>0.00</b> for either, you hit full-scale — lower your limiter ceiling and re-export.</p>

          <p><b>Blue line vs Red target</b><br/>
          Blue below red = quieter than target (platforms will turn it up). Blue above red = louder than target (platforms will turn it down).
          Match your preset target for predictable playback.</p>

          <p><b>CSV export</b><br/>
          CSV is a spreadsheet (Comma-Separated Values). Open it in Excel/Numbers/Google Sheets to sort/filter files by Integrated LUFS, LRA, peaks, etc.</p>

          <p><b>Service presets</b><br/>
          Services use universal targets (not per-genre). Genre presets reflect mastering aesthetics.
          Use the Normalization Preview to see how each platform will adjust your track.</p>
        </div>
      </div>
    </div>
  );
}
