import { NextResponse } from 'next/server';
import { writeFile, unlink, access, chmod } from 'node:fs/promises';
import { constants as fsConst } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import _ffmpeg from 'ffmpeg-static';
import { parseEbur128, parseEbur128Timeline } from '../../../../lib/parseEbur128';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Resolve a real ffmpeg path (avoid .next/vendor-chunks)
async function resolveFfmpegPath() {
  // 1) from ffmpeg-static
  const fromPkg = (_ffmpeg as unknown as string) || '';
  // 2) Node modules fallback
  const fromNodeModules = join(process.cwd(), 'node_modules', 'ffmpeg-static', 'ffmpeg');
  // Choose the first that exists
  const candidates = [fromPkg, fromNodeModules].filter(Boolean);

  for (const p of candidates) {
    try {
      await access(p, fsConst.F_OK);
      // Ensure executable (macOS sometimes needs this)
      try { await chmod(p, 0o755); } catch {}
      return p;
    } catch {}
  }
  throw new Error(`ffmpeg binary not found. Tried: ${candidates.join(', ')}`);
}

function runFFmpeg(bin: string, args: string[]): Promise<{ code: number; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args);
    let stderr = '';
    child.stderr.on('data', (d) => (stderr += String(d)));
    child.on('error', reject);
    child.on('close', (code) => resolve({ code: code ?? 0, stderr }));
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
      // Save to tmp
      const bytes = Buffer.from(await f.arrayBuffer());
      tmp = join(tmpdir(), `up-${Date.now()}-${Math.random().toString(36).slice(2)}.bin`);
      await writeFile(tmp, bytes);

      // Per-frame log + peaks for timeline/metrics
      const args = [
        '-hide_banner', '-nostats',
        '-i', tmp,
        '-filter_complex', 'ebur128=peak=true:framelog=verbose',
        '-f', 'null', '-'
      ];

      const { code, stderr } = await runFFmpeg(bin, args);

      if (code !== 0) {
        results.push({ name, sizeMB, error: `ffmpeg exited with code ${code}`, ffmpegPath: bin, stderrTail: debug ? stderr.slice(-800) : undefined });
      } else {
        const metrics = parseEbur128(stderr || '');
        const timeline = parseEbur128Timeline(stderr || '');
        results.push({
          name, sizeMB, metrics, timeline,
          ...(debug ? { ffmpegPath: bin, stderrTail: stderr.slice(-300) } : {})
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
