// /app/api/analyze/batch/route.ts
import { NextResponse } from 'next/server';
import { writeFile, unlink, access, chmod } from 'node:fs/promises';
import { constants as fsConst } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import ffmpegPath from 'ffmpeg-static';
import { parseEbur128, parseEbur128Timeline } from '../../../../lib/parseEbur128';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Resolve ffmpeg path reliably (avoid .next vendor chunk bundling issues)
async function resolveFfmpegPath() {
  const fromPkg = (ffmpegPath as unknown as string) || '';
  const fromNodeModules = join(process.cwd(), 'node_modules', 'ffmpeg-static', 'ffmpeg');
  const candidates = [fromPkg, fromNodeModules].filter(Boolean);
  for (const p of candidates) {
    try {
      await access(p, fsConst.F_OK);
      try { await chmod(p, 0o755); } catch {}
      return p;
    } catch {}
  }
  throw new Error(`ffmpeg binary not found. Tried: ${candidates.join(', ')}`);
}

// Run ffmpeg; capture BOTH stdout and stderr (different builds split logs between them)
function runFFmpeg(bin: string, args: string[]): Promise<{ code: number; log: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args);
    let stderr = '';
    let stdout = '';
    child.stderr.on('data', (d) => (stderr += String(d)));
    child.stdout.on('data', (d) => (stdout += String(d)));
    child.on('error', reject);
    child.on('close', (code) => resolve({ code: code ?? 0, log: stdout + '\n' + stderr }));
  });
}

const MAX_FILES = Number(process.env.NEXT_PUBLIC_MAX_FILES || 10);
const MAX_FILE_MB = Number(process.env.NEXT_PUBLIC_MAX_FILE_MB || 50);
const MAX_TOTAL_MB = Number(process.env.NEXT_PUBLIC_MAX_TOTAL_MB || 200);

export async function POST(req: Request) {
  const url = new URL(req.url);
  const debug = url.searchParams.get('debug') === '1';

  const form = await req.formData();
  const files = form.getAll('audio').filter(Boolean) as File[];
  if (!files.length) return new NextResponse('No files', { status: 400 });
  if (files.length > MAX_FILES) return new NextResponse('Too many files', { status: 400 });

  let total = 0;
  for (const f of files) {
    const mb = f.size / (1024 * 1024);
    if (mb > MAX_FILE_MB) return new NextResponse(`File too large: ${f.name}`, { status: 400 });
    total += mb;
  }
  if (total > MAX_TOTAL_MB) return new NextResponse('Total upload too large', { status: 400 });

  const results: any[] = [];
  let bin = '';
  try {
    bin = await resolveFfmpegPath();
  } catch (e: any) {
    return NextResponse.json([{ name: '(all files)', sizeMB: 0, error: e?.message }], { status: 500 });
  }

  for (const f of files) {
    const name = f.name;
    const sizeMB = +(f.size / (1024 * 1024)).toFixed(2);
    let tmp = '';
    try {
      // Save uploaded file to a temp path
      const bytes = Buffer.from(await f.arrayBuffer());
      tmp = join(tmpdir(), `up-${Date.now()}-${Math.random().toString(36).slice(2)}.bin`);
      await writeFile(tmp, bytes);

      // Make ffmpeg emit per-frame logs:
      const args = [
        '-hide_banner',
        '-loglevel', 'info',
        '-i', tmp,
        '-filter_complex', 'ebur128=peak=true:framelog=verbose',
        '-f', 'null', '-'
      ];

      const { code, log } = await runFFmpeg(bin, args);

      if (code !== 0) {
        results.push({
          name, sizeMB,
          error: `ffmpeg exited with code ${code}`,
          ffmpegPath: bin,
          logTail: debug ? log.slice(-800) : undefined
        });
      } else {
        const metrics = parseEbur128(log || '');
        const timeline = parseEbur128Timeline(log || '');

        // Fallback: derive maxima from timeline if ffmpeg didn't print them
        if (timeline.length) {
          const sVals = timeline.map(p => p.S ?? Number.NEGATIVE_INFINITY);
          const mVals = timeline.map(p => p.M ?? Number.NEGATIVE_INFINITY);
          const shortTermMaxLUFS = sVals.reduce((a,b)=>Math.max(a,b), Number.NEGATIVE_INFINITY);
          const momentaryMaxLUFS = mVals.reduce((a,b)=>Math.max(a,b), Number.NEGATIVE_INFINITY);
          if (isFinite(shortTermMaxLUFS) && (metrics.shortTermMaxLUFS == null))
            (metrics as any).shortTermMaxLUFS = shortTermMaxLUFS;
          if (isFinite(momentaryMaxLUFS) && (metrics.momentaryMaxLUFS == null))
            (metrics as any).momentaryMaxLUFS = momentaryMaxLUFS;
        }

        // Fallback: map sample peak → true-peak if True Peak line wasn't parsed
        if ((metrics.truePeakDBTP == null) && (metrics.samplePeakDBFS != null)) {
          (metrics as any).truePeakDBTP = metrics.samplePeakDBFS; // reuse sample for display
        }

        results.push({
          name, sizeMB, metrics, timeline,
          ...(debug ? { ffmpegPath: bin, logTail: log.slice(-400) } : {})
        });
      }
    } catch (e: any) {
      results.push({ name, sizeMB, error: e?.message || 'Analyze failed', ffmpegPath: bin });
    } finally {
      if (tmp) try { await unlink(tmp); } catch {}
    }
  }

  return NextResponse.json(results);
}
