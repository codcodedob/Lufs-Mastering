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

export default function Page() {
  const [files, setFiles] = useState<File[]>([]);
  const [results, setResults] = useState<FileResult[]>([]);
  const [genre, setGenre] = useState<string>('Streaming (-14 LUFS)');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);

  function pick(e: React.ChangeEvent<HTMLInputElement>) {
    if (!e.target.files) return;
    const list = Array.from(e.target.files);
    setFiles(list);
  }
  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    const list = Array.from(e.dataTransfer.files || []);
    setFiles(list);
  }

  function validate(list: File[]) {
    let total = 0;
    if (list.length > MAX_FILES) return `Too many files (max ${MAX_FILES})`;
    for (const f of list) {
      const mb = f.size / (1024*1024);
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

  function drawTimeline(points: TimelinePoint[]) {
    const c = canvasRef.current;
    if (!c) return;
    const w = c.width = c.clientWidth;
    const h = c.height = 180;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0,0,w,h);
    if (!points.length) {
      ctx.fillStyle = '#8aa';
      ctx.fillText('No per-section LUFS available for this file.', 10, 20);
      return;
    }
    // Map time to x
    const maxT = Math.max(...points.map(p=>p.t));
    const y = (val:number)=>{
      const min=-30, max=0;
      return h-20 - ((val-min)/(max-min))*(h-30);
    };
    // Axes
    ctx.strokeStyle = '#234'; ctx.beginPath();
    ctx.moveTo(40,10); ctx.lineTo(40,h-20); ctx.lineTo(w-10,h-20); ctx.stroke();
    // Short-term / momentary line
    ctx.strokeStyle = '#6ea8ff'; ctx.beginPath();
    points.forEach((p,i)=>{
      const x = 40 + (p.t/maxT)*(w-50);
      const val = (p.S ?? p.M ?? -20);
      if (i===0) ctx.moveTo(x, y(val)); else ctx.lineTo(x, y(val));
    }); ctx.stroke();
    // Target
    const target = genreTargets[genre].target;
    ctx.setLineDash([6,6]); ctx.strokeStyle = '#933';
    ctx.beginPath(); ctx.moveTo(40,y(target)); ctx.lineTo(w-10,y(target)); ctx.stroke();
    ctx.setLineDash([]); ctx.fillStyle = '#bcd';
    ctx.fillText(`Target ${target} LUFS`, w-160, y(target)-6);
  }

  useEffect(()=>{ drawTimeline(results[selectedIndex]?.timeline || []); }, [genre, selectedIndex]);

  function exportCSV() {
    const header = 'Name,SizeMB,IntegratedLUFS,LRA,ShortTermMax,MomentaryMax,TruePeak(dBTP),SamplePeak(dBFS)\n';
    const rows = results.map(r=>[
      r.name, r.sizeMB.toFixed(2),
      safe(r.metrics?.integratedLUFS),
      safe(r.metrics?.loudnessRangeLU),
      safe(r.metrics?.shortTermMaxLUFS),
      safe(r.metrics?.momentaryMaxLUFS),
      safe(r.metrics?.truePeakDBTP),
      safe(r.metrics?.samplePeakDBFS)
    ].join(','));
    const csv = header + rows.join('\n');
    const blob = new Blob([csv], { type:'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'lufs_batch.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  }
  function safe(n:any){ return (n===null||n===undefined) ? '' : Number(n).toFixed(2); }

  return (
    <main>
      <h1 style={{ fontSize: 30, marginBottom: 8 }}>🔊 LUFS Mastering – Pro Plus</h1>
      <div style={{ marginBottom: 12, display:'flex', gap:12, alignItems:'center', flexWrap:'wrap' }}>
        <select value={genre} onChange={e=>setGenre(e.target.value)} style={{ padding:8, borderRadius:8, background:'#0e1530', color:'#e6ecff', border:'1px solid #1c2b6b' }}>
          {Object.keys(genreTargets).map(g => <option key={g} value={g}>{g}</option>)}
        </select>
        <span style={{ fontSize:12, opacity:.85 }}>{genreTargets[genre].note}</span>
      </div>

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
      <button onClick={exportCSV} disabled={!results.length} style={{ marginLeft:10, padding:'10px 16px', borderRadius:8, background:'#0e1530', color:'#e6ecff', border:'1px solid #1c2b6b' }}>
        Export CSV
      </button>

      {error && <div style={{ background:'#3b1a1a', color:'#ffbaba', padding:12, borderRadius:8, marginTop:12 }}>{error}</div>}

      {results.length > 0 && (
        <div style={{ marginTop:20, display:'grid', gridTemplateColumns:'2fr 1fr', gap:16 }}>
          <div style={{ background:'#0e1530', border:'1px solid #1c2b6b', borderRadius:12, padding:12 }}>
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:8 }}>
              <div style={{ fontWeight:700 }}>Per‑Section LUFS</div>
              <select value={String(selectedIndex)} onChange={e=>setSelectedIndex(Number(e.target.value))}>
                {results.map((r,i)=>(<option value={i} key={i}>{r.name}</option>))}
              </select>
            </div>
            <canvas ref={canvasRef} style={{ width:'100%', display:'block' }} />
          </div>
          <div style={{ background:'#0e1530', border:'1px solid #1c2b6b', borderRadius:12, padding:12 }}>
            <div style={{ fontWeight:700, marginBottom:6 }}>Mastering Suggestions</div>
            {renderSuggestions(results[selectedIndex], genreTargets[genre].target)}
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
                  <td style={{ padding:'6px' }}>{fmt(r.metrics?.truePeakDBTP)}</td>
                  <td style={{ padding:'6px' }}>{fmt(r.metrics?.samplePeakDBFS)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}

function fmt(n:any){ return (n===null||n===undefined) ? '—' : Number(n).toFixed(2); }

function renderSuggestions(r: any, target: number) {
  if (!r?.metrics) return <div style={{opacity:.8}}>Analyze a file to see suggestions.</div>;
  const I = r.metrics.integratedLUFS ?? null;
  const tp = r.metrics.truePeakDBTP ?? null;
  const tips: string[] = [];
  if (I !== null) {
    const diff = (I - target);
    if (diff < -0.5) tips.push(`Track is quieter than target by ${Math.abs(diff).toFixed(1)} LU. Raise limiter input or use gentle wide EQ.`);
    if (diff > 0.5) tips.push(`Track is louder than target by ${diff.toFixed(1)} LU. Reduce limiter input or ease compression.`);
    if (Math.abs(diff) <= 0.5) tips.push(`Integrated LUFS is close to target — nice.`);
  }
  if (tp !== null && tp > -1.0) tips.push(`True Peak ${tp.toFixed(2)} dBTP > -1.0 dBTP. Lower limiter ceiling.`);
  const lra = r.metrics.loudnessRangeLU ?? null;
  if (lra !== null) {
    if (lra < 3) tips.push(`LRA < 3 LU → possibly over‑compressed.`);
    if (lra > 12) tips.push(`LRA > 12 LU → very dynamic; ensure quiet parts translate.`);
  }
  return <ul style={{ marginLeft:16 }}>{tips.map((t,i)=><li key={i} style={{ margin:'6px 0' }}>{t}</li>)}</ul>;
}
