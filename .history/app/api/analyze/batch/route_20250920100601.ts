import { NextResponse } from 'next/server';
import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ffmpegPath from 'ffmpeg-static';
import { execa } from 'execa';
import { parseEbur128, parseEbur128Timeline } from '../../../../lib/parseEbur128';

export const runtime = 'nodejs';

const MAX_FILES = Number(process.env.NEXT_PUBLIC_MAX_FILES || 10);
const MAX_FILE_MB = Number(process.env.NEXT_PUBLIC_MAX_FILE_MB || 50);
const MAX_TOTAL_MB = Number(process.env.NEXT_PUBLIC_MAX_TOTAL_MB || 200);

// --- helpers ---
function parseDurationSeconds(log: string): number | null {
  const m = log.match(/Duration:\s*(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/);
  if (!m) return null;
  const h = parseFloat(m[1]), min = parseFloat(m[2]), s = parseFloat(m[3]);
  return h * 3600 + min * 60 + s;
}

async function analyzeWindow(bin: string, filePath: string, ss: number, t: number): Promise<number | null> {
  const args = [
    '-hide_banner','-nostats',
    '-ss', String(ss),
    '-t', String(t),
    '-i', filePath,
    '-filter_complex','ebur128=peak=true',
    '-f','null','-'
  ];
  return new Promise((resolve) => {
    const { spawn } = require('node:child_process');
    const child = spawn(bin, args);
    let log = '';
    child.stderr.on('data', (d: any) => log += String(d));
    child.on('close', () => {
      const m1 = log.match(/Integrated loudness:\s*([+-]?\d+\.?\d*)\s*LUFS/i);
      const m2 = log.match(/^\s*I:\s*([+-]?\d+\.?\d*)/im);
      const val = m1 ? parseFloat(m1[1]) : (m2 ? parseFloat(m2[1]) : null);
      resolve(val);
    });
  });
}

export async function POST(req: Request) {
  const debug = new URL(req.url).searchParams.has('debug');

  const form = await req.formData();
  const files = form.getAll('audio').filter(Boolean) as File[];
  if (!files.length) return new NextResponse('No files', { status: 400 });
  if (files.length > MAX_FILES) return new NextResponse('Too many files', { status: 400 });

  let total = 0;
  for (const f of files) {
    const mb = f.size / (1024*1024);
    if (mb > MAX_FILE_MB) return new NextResponse(`File too large: ${f.name}`, { status: 400 });
    total += mb;
  }
  if (total > MAX_TOTAL_MB) return new NextResponse('Total upload too large', { status: 400 });

  const results = [];
  const bin = ffmpegPath as string;

  for (const f of files) {
    const name = f.name;
    const sizeMB = f.size / (1024*1024);
    try {
      const bytes = Buffer.from(await f.arrayBuffer());
      const tmp = join(tmpdir(), `up-${Date.now()}-${Math.random().toString(36).slice(2)}`);
      await writeFile(tmp, bytes);

      const args = ['-hide_banner','-nostats','-i', tmp, '-filter_complex','ebur128=peak=true:framelog=verbose','-f','null','-'];
      const { stderr: log } = await execa(bin, args, { all: false });

      const metrics = parseEbur128(log || '');
      let timeline = parseEbur128Timeline(log || '');

      // fallback timeline if none emitted
      if (!timeline.length) {
        const dur = parseDurationSeconds(log || '') ?? 0;
        if (dur > 0) {
          const step = 3.0; // short-term
          const points: { t:number; S:number }[] = [];
          for (let t0 = 0; t0 < dur; t0 += step) {
            const S = await analyzeWindow(bin, tmp, t0, Math.min(step, dur - t0));
            if (S != null && isFinite(S)) points.push({ t: +(t0.toFixed(2)), S });
          }
          timeline = points;
          if (points.length) {
            const sMax = Math.max(...points.map(p => p.S));
            if (metrics.shortTermMaxLUFS == null) (metrics as any).shortTermMaxLUFS = sMax;
          }
          // approximate momentary
          const mWin = 0.4, mStep = 0.8;
          let mMax: number | null = null;
          for (let t0 = 0; t0 < dur; t0 += mStep) {
            const M = await analyzeWindow(bin, tmp, t0, Math.min(mWin, dur - t0));
            if (M != null && isFinite(M)) mMax = (mMax==null)? M : Math.max(mMax, M);
          }
          if (mMax != null && metrics.momentaryMaxLUFS == null) (metrics as any).momentaryMaxLUFS = mMax;
        }
      }

      // true peak fallback
      if ((metrics.truePeakDBTP == null) && (metrics.samplePeakDBFS != null)) {
        (metrics as any).truePeakDBTP = metrics.samplePeakDBFS;
      }

      results.push({
        name, sizeMB, metrics, timeline,
        ...(debug ? { ffmpegPath: bin, logTail: log.slice(-400) } : {})
      });
    } catch (e:any) {
      results.push({ name, sizeMB, error: e?.message || 'Analyze failed' });
    }
  }

  return NextResponse.json(results);
}
