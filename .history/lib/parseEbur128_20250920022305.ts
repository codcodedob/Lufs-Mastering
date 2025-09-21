export type Metrics = {
  integratedLUFS: number | null;
  loudnessRangeLU: number | null;
  shortTermMaxLUFS?: number | null;
  momentaryMaxLUFS?: number | null;
  truePeakDBTP?: number | null;
  samplePeakDBFS?: number | null;
  thresholdLUFS?: number | null;
  raw?: string;
};

const num = (m: RegExpMatchArray | null) => (m ? parseFloat(m[1]) : null);

/** Return the LAST numeric match (ffmpeg can print two “Summary” blocks). */
function lastNum(text: string, re: RegExp): number | null {
  let m: RegExpExecArray | null;
  let val: number | null = null;
  const r = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
  while ((m = r.exec(text)) !== null) val = parseFloat(m[1]);
  return val;
}

/** Accepts both verbose ("Integrated loudness:") and compact ("I:") formats. */
export function parseEbur128(stderrAndStdout: string): Metrics {
  const t = stderrAndStdout;

  const integratedLUFS =
    lastNum(t, /Integrated loudness:\s*([+-]?\d+\.?\d*)\s*LUFS/gi) ??
    lastNum(t, /^\s*I:\s*([+-]?\d+\.?\d*)/gim);

  const loudnessRangeLU =
    lastNum(t, /Loudness range:\s*([+-]?\d+\.?\d*)\s*LU/gi) ??
    lastNum(t, /^\s*LRA:\s*([+-]?\d+\.?\d*)/gim);

  const thresholdLUFS =
    lastNum(t, /Threshold:\s*([+-]?\d+\.?\d*)\s*LUFS/gi) ??
    lastNum(t, /^\s*I threshold:\s*([+-]?\d+\.?\d*)/gim);

  const momentaryMaxLUFS =
    lastNum(t, /Momentary loudness max:\s*([+-]?\d+\.?\d*)\s*LUFS/gi) ??
    lastNum(t, /^\s*Momentary max:\s*([+-]?\d+\.?\d*)/gim);

  const shortTermMaxLUFS =
    lastNum(t, /Short-term loudness max:\s*([+-]?\d+\.?\d*)\s*LUFS/gi) ??
    lastNum(t, /^\s*Short-term max:\s*([+-]?\d+\.?\d*)/gim);

  // True/sample peak: some builds only print “Peak: -0.0 dBFS” inside the True peak section.
  const truePeakDBTP =
    lastNum(t, /True peak:\s*([+-]?\d+\.?\d*)\s*dBTP/gi) ?? null;

  const samplePeakDBFS =
    lastNum(t, /Sample peak:\s*([+-]?\d+\.?\d*)\s*dBFS/gi) ??
    lastNum(t, /True peak:[\s\S]*?Peak:\s*([+-]?\d+\.?\d*)\s*dBFS/gi);

  return {
    integratedLUFS: integratedLUFS ?? null,
    loudnessRangeLU: loudnessRangeLU ?? null,
    shortTermMaxLUFS: shortTermMaxLUFS ?? null,
    momentaryMaxLUFS: momentaryMaxLUFS ?? null,
    truePeakDBTP: truePeakDBTP ?? null,
    samplePeakDBFS: samplePeakDBFS ?? null,
    thresholdLUFS: thresholdLUFS ?? null,
    raw: t
  };
}

export type LufsPoint = { t: number; M?: number; S?: number };

/** Requires ffmpeg ebur128 with framelog=verbose (we also enable -loglevel info in the route). */
export function parseEbur128Timeline(stderrAndStdout: string): LufsPoint[] {
  const out: LufsPoint[] = [];
  const re = /t:\s*([0-9]+\.?[0-9]*)\s*M:\s*([+-]?\d+\.?\d*)\s*S:\s*([+-]?\d+\.?\d*)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(stderrAndStdout)) !== null) {
    out.push({ t: parseFloat(m[1]), M: parseFloat(m[2]), S: parseFloat(m[3]) });
  }
  return out;
}
