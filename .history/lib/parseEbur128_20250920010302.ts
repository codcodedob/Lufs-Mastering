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

/** Accepts BOTH verbose ("Integrated loudness:") and short ("I:") formats */
export function parseEbur128(stderr: string): Metrics {
  const integratedLUFS =
    num(stderr.match(/Integrated loudness:\s*([+-]?\d+\.?\d*)\s*LUFS/i)) ??
    num(stderr.match(/^I:\s*([+-]?\d+\.?\d*)/im));

  const loudnessRangeLU =
    num(stderr.match(/Loudness range:\s*([+-]?\d+\.?\d*)\s*LU/i)) ??
    num(stderr.match(/^LRA:\s*([+-]?\d+\.?\d*)/im));

  // Some ffmpeg builds label true peak as dBTP; a few print dBFS. Capture either.
  const truePeakDBTP =
    num(stderr.match(/True peak:\s*([+-]?\d+\.?\d*)\s*dBTP?/i));

  const samplePeakDBFS =
    num(stderr.match(/Sample peak:\s*([+-]?\d+\.?\d*)\s*dBFS/i));

  const thresholdLUFS =
    num(stderr.match(/Threshold:\s*([+-]?\d+\.?\d*)\s*LUFS/i)) ??
    num(stderr.match(/^I threshold:\s*([+-]?\d+\.?\d*)/im));

  const momentaryMaxLUFS =
    num(stderr.match(/Momentary loudness max:\s*([+-]?\d+\.?\d*)\s*LUFS/i)) ??
    num(stderr.match(/^Momentary max:\s*([+-]?\d+\.?\d*)/im));

  const shortTermMaxLUFS =
    num(stderr.match(/Short-term loudness max:\s*([+-]?\d+\.?\d*)\s*LUFS/i)) ??
    num(stderr.match(/^Short-term max:\s*([+-]?\d+\.?\d*)/im));

  return {
    integratedLUFS,
    loudnessRangeLU,
    shortTermMaxLUFS,
    momentaryMaxLUFS,
    truePeakDBTP,
    samplePeakDBFS,
    thresholdLUFS,
    raw: stderr
  };
}

export type LufsPoint = { t: number; M?: number; S?: number };

/** Requires ffmpeg ebur128 with framelog=verbose */
export function parseEbur128Timeline(stderr: string): LufsPoint[] {
  const out: LufsPoint[] = [];
  const re = /t:\s*([0-9]+\.?[0-9]*)\s*M:\s*([+-]?\d+\.?\d*)\s*S:\s*([+-]?\d+\.?\d*)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(stderr)) !== null) {
    out.push({ t: parseFloat(m[1]), M: parseFloat(m[2]), S: parseFloat(m[3]) });
  }
  return out;
}
