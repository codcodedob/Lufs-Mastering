'use client';
// Platform targets (practical working values)
const serviceTargets: Record<string, { target: number; note: string }> = {
  'Spotify (Normal)': { target: -14, note: '≈ -14 LUFS, peaks ≤ -1 dBTP' },
  'Spotify (Loud)':   { target: -11, note: 'User “Loud” setting' },
  'Apple Music':      { target: -16, note: 'Sound Check ≈ -16 LUFS, TP ≤ -1 dBTP' },
  'YouTube':          { target: -14, note: '≈ -14 LUFS, TP ≤ -1 dBTP' },
  'Tidal':            { target: -14, note: '≈ -14 LUFS (Normal), varies' },
  'Amazon Music':     { target: -14, note: '≈ -14 LUFS, TP ≤ -1 dBTP' },
  'Broadcast TV (EBU R128)': { target: -23, note: 'Program -23 LUFS, TP ≤ -1 dBTP' },
};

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

type TimelinePoint = { t: number; M?: number; S?: number };
type FileResult = { name: string; sizeMB: number; metrics?: Metrics; timeline?: TimelinePoint[]; error?: string };

const MAX_FILES = Number(process.env.NEXT_PUBLIC_MAX_FILES || 10);
const MAX_FILE_MB = Number(process.env.NEXT_PUBLIC_MAX_FILE_MB || 50);
const MAX_TOTAL_MB = Number(process.env.NEXT_PUBLIC_MAX_TOTAL_MB || 200);
const [mode, setMode] = useState<'genre' | 'service'>('genre');
const [service, setService] = useState<string>('Spotify (Normal)');

const genreTargets: Record<string, { target: number, note: string }> = {
  'Streaming (-14 LUFS)': { target: -14, note: 'Match platform normalization; preserve dynamics' },
  'Pop / Hip-Hop (-9.5 LUFS)': { target: -9.5, note: 'Aggressive but avoid pumping/clipping' },
  'EDM Club (-9 LUFS)': { target: -9, note: 'Tight limiting; watch for transient loss' },
  'Acoustic / Classical (-16 LUFS)': { target: -16, note: 'Natural dynamics; gentle limiting' },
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
      files.forEach(f => form.append('audio', f)); // field name must be "audio"
      const res = await fetch('/api/analyze/batch', { method: 'POST', body: form });
      if (!res.ok) throw new Error(await res.text());
      const data: FileResult[] = await res.json();
      setResults(data);
      setSelectedIndex(0);
      drawTimeline(data[0]?.timeline || []);
    } catch (e: any) {
      setError(e.message || 'Batch analyze failed');
    } finally {
      setBusy(false);
    }
  }

  function drawTimeline(points: TimelinePoint[]) {
    const c = canvasRef.current;
    if (!c) return;
    const w = c.width = c.clientWidth || 600;
    const h = c.height = 200;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, w, h);

    // axes
    ctx.strokeStyle = '#234';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(40, 10);
    ctx.lineTo(40, h - 20);
    ctx.lineTo(w - 10, h - 20);
    ctx.stroke();

    // y helper: map LUFS [-30..0] into canvas
    const y = (val: number) => {
      const min = -30, max = 0;
      const clamped = Math.max(min, Math.min(max, val));
      return h - 20 - ((clamped - min) / (max - min)) * (h - 30);
    };

    // target line
    const target = genreTargets[genre].target;
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = '#933';
    ctx.beginPath();
    ctx.moveTo(40, y(target));
    ctx.lineTo(w - 10, y(target));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#bcd';
    ctx.font = '12px system-ui, -apple-system, sans-serif';
    ctx.fillText(`Target ${target} LUFS`, Math.max(45, w - 160), y(target) - 6);

    if (!points || !points.length) {
      // no data message
      ctx.fillStyle = '#8aa';
      ctx.fillText('No per-section LUFS available for this file.', 50, 28);
      return;
    }

    // compute x mapping (handle degenerate maxT)
    const times = points.map(p => Number.isFinite(p.t) ? p.t : 0);
    const maxT = Math.max(...times);
    const n = points.length;

    const xFor = (i: number, t: number) => {
      if (maxT > 0) {
        return 40 + (t / maxT) * (w - 50);
      }
      // fallback: even spacing if maxT == 0 (or all zeros)
      return 40 + (n > 1 ? (i / (n - 1)) * (w - 50) : 0);
    };

    // draw LUFS line (prefer S; fallback to M)
    ctx.strokeStyle = '#6ea8ff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    let moved = false;
    points.forEach((p, i) => {
      const val = (typeof p.S === 'number' ? p.S : (typeof p.M === 'number' ? p.M : undefined));
      if (typeof val !== 'number' || !isFinite(val)) return;
      const x = xFor(i, times[i]);
      const yy = y(val);
      if (!moved) { ctx.moveTo(x, yy); moved = true; }
      else ctx.lineTo(x, yy);
    });
    if (moved) ctx.stroke();

    // draw small dots for each valid point
    ctx.fillStyle = '#9fc2ff';
    points.forEach((p, i) => {
      const val = (typeof p.S === 'number' ? p.S : (typeof p.M === 'number' ? p.M : undefined));
      if (typeof val !== 'number' || !isFinite(val)) return;
      const x = xFor(i, times[i]);
      const yy = y(val);
      ctx.beginPath();
      ctx.arc(x, yy, 2.2, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  useEffect(() => {
    drawTimeline(results[selectedIndex]?.timeline || []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [genre, selectedIndex, results]);

  function exportCSV() {
    const header = 'Name,SizeMB,IntegratedLUFS,LRA,ShortTermMax,MomentaryMax,TruePeak(dBTP),SamplePeak(dBFS)\n';
    const rows = results.map(r => [
      r.name,
      r.sizeMB.toFixed(2),
      safe(r.metrics?.integratedLUFS),
      safe(r.metrics?.loudnessRangeLU),
      safe(r.metrics?.shortTermMaxLUFS),
      safe(r.metrics?.momentaryMaxLUFS),
      // prefer True Peak, fallback to Sample Peak
      safe(r.metrics?.truePeakDBTP ?? r.metrics?.samplePeakDBFS),
      safe(r.metrics?.samplePeakDBFS),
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

  return (
    <main>
      <h1 style={{ fontSize: 30, marginBottom: 8 }}>🔊 LUFS Mastering – Pro Plus</h1>
      <div style={{ marginBottom: 12, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <select
          value={genre}
          onChange={(e) => setGenre(e.target.value)}
          style={{ padding: 8, borderRadius: 8, background: '#0e1530', color: '#e6ecff', border: '1px solid #1c2b6b' }}
        >
          {Object.keys(genreTargets).map(g => <option key={g} value={g}>{g}</option>)}
        </select>
        <span style={{ fontSize: 12, opacity: .85 }}>{genreTargets[genre].note}</span>
      </div>

      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={onDrop}
        style={{ border: '2px dashed #1c2b6b', borderRadius: 12, padding: 20, marginBottom: 12, background: '#0e1530' }}
      >
        <div style={{ marginBottom: 8 }}>Drag & drop audio files here (batch), or choose files:</div>
        <input type="file" accept="audio/*" multiple onChange={pick} />
      </div>

      <div style={{ fontSize: 12, opacity: .8, marginBottom: 10 }}>
        Limits: max {MAX_FILES} files, {MAX_FILE_MB} MB each, total {MAX_TOTAL_MB} MB.
      </div>

      <button
        onClick={analyze}
        disabled={!files.length || busy}
        style={{ padding: '10px 16px', borderRadius: 8, background: '#2d5bff', color: 'white', border: 'none', opacity: (!files.length || busy) ? 0.7 : 1 }}
      >
        {busy ? 'Analyzing…' : 'Analyze Batch'}
      </button>
      <button
        onClick={exportCSV}
        disabled={!results.length}
        style={{ marginLeft: 10, padding: '10px 16px', borderRadius: 8, background: '#0e1530', color: '#e6ecff', border: '1px solid #1c2b6b' }}
      >
        Export CSV
      </button>

      {error && <div style={{ background: '#3b1a1a', color: '#ffbaba', padding: 12, borderRadius: 8, marginTop: 12 }}>{error}</div>}

      {results.length > 0 && (
        <div style={{ marginTop: 20, display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 16 }}>
          <div style={{ background: '#0e1530', border: '1px solid #1c2b6b', borderRadius: 12, padding: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <div style={{ fontWeight: 700 }}>Per-Section LUFS</div>
              <select value={String(selectedIndex)} onChange={e => setSelectedIndex(Number(e.target.value))}>
                {results.map((r, i) => (<option value={i} key={i}>{r.name}</option>))}
              </select>
            </div>
            <canvas ref={canvasRef} style={{ width: '100%', display: 'block' }} />
          </div>
          <div style={{ background: '#0e1530', border: '1px solid #1c2b6b', borderRadius: 12, padding: 12 }}>
            <div style={{ fontWeight: 700, marginBottom: 6 }}>Mastering Suggestions</div>
            {renderSuggestions(results[selectedIndex], genreTargets[genre].target)}
          </div>
        </div>
      )}

      {results.length > 0 && (
        <div style={{ marginTop: 20 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead style={{ background: '#0e1530' }}>
              <tr>
                {['Name', 'Size (MB)', 'Integrated LUFS', 'LRA', 'Short-term Max', 'Momentary Max', 'True Peak', 'Sample Peak'].map(h => (
                  <th key={h} style={{ textAlign: 'left', padding: '8px 6px', borderBottom: '1px solid #1c2b6b' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {results.map((r, i) => (
                <tr key={i} style={{ borderBottom: '1px solid #1c2b6b' }}>
                  <td style={{ padding: '6px' }}>{r.name}</td>
                  <td style={{ padding: '6px' }}>{r.sizeMB.toFixed(2)}</td>
                  <td style={{ padding: '6px' }}>{fmt(r.metrics?.integratedLUFS)}</td>
                  <td style={{ padding: '6px' }}>{fmt(r.metrics?.loudnessRangeLU)}</td>
                  <td style={{ padding: '6px' }}>{fmt(r.metrics?.shortTermMaxLUFS)}</td>
                  <td style={{ padding: '6px' }}>{fmt(r.metrics?.momentaryMaxLUFS)}</td>
                  {/* True Peak with fallback to Sample Peak */}
                  <td style={{ padding: '6px' }}>{fmt(r.metrics?.truePeakDBTP ?? r.metrics?.samplePeakDBFS)}</td>
                  <td style={{ padding: '6px' }}>{fmt(r.metrics?.samplePeakDBFS)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}

function renderSuggestions(r: any, target: number) {
  if (!r?.metrics) return <div style={{ opacity: .8 }}>Analyze a file to see suggestions.</div>;
  const I = r.metrics.integratedLUFS ?? null;
  const tp = (r.metrics.truePeakDBTP ?? r.metrics.samplePeakDBFS) ?? null;
  const lra = r.metrics.loudnessRangeLU ?? null;

  const tips: string[] = [];
  if (I !== null) {
    const diff = I - target;
    if (diff < -0.5) tips.push(`Track is quieter than target by ${Math.abs(diff).toFixed(1)} LU. Raise limiter input or use gentle wide EQ.`);
    else if (diff > 0.5) tips.push(`Track is louder than target by ${diff.toFixed(1)} LU. Reduce limiter input or ease compression.`);
    else tips.push(`Integrated LUFS is close to target — nice.`);
  }
  if (tp !== null && tp > -1.0) tips.push(`True Peak ${tp.toFixed(2)} dBTP > -1.0 dBTP. Lower limiter ceiling.`);
  if (lra !== null) {
    if (lra < 3) tips.push(`LRA < 3 LU → possibly over-compressed.`);
    if (lra > 12) tips.push(`LRA > 12 LU → very dynamic; ensure quiet parts translate.`);
  }
  return <ul style={{ marginLeft: 16 }}>{tips.map((t, i) => <li key={i} style={{ margin: '6px 0' }}>{t}</li>)}</ul>;
}
