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
const num = (m: RegExpMatchArray | null) => m ? parseFloat(m[1]) : null;
export function parseEbur128(stderr: string): Metrics {
  const integratedLUFS = num(stderr.match(/Integrated loudness:\s*([+-]?[0-9]+\.?[0-9]*)\s*LUFS/i));
  const loudnessRangeLU = num(stderr.match(/Loudness range:\s*([+-]?[0-9]+\.?[0-9]*)\s*LU/i));
  const truePeakDBTP = num(stderr.match(/True peak:\s*([+-]?[0-9]+\.?[0-9]*)\s*dBFS/i));
  const samplePeakDBFS = num(stderr.match(/Sample peak:\s*([+-]?[0-9]+\.?[0-9]*)\s*dBFS/i));
  const thresholdLUFS = num(stderr.match(/Threshold:\s*([+-]?[0-9]+\.?[0-9]*)\s*LUFS/i));
  const momentaryMaxLUFS = num(stderr.match(/Momentary loudness max:\s*([+-]?[0-9]+\.?[0-9]*)\s*LUFS/i));
  const shortTermMaxLUFS = num(stderr.match(/Short-term loudness max:\s*([+-]?[0-9]+\.?[0-9]*)\s*LUFS/i));
  return { integratedLUFS, loudnessRangeLU, shortTermMaxLUFS, momentaryMaxLUFS, truePeakDBTP, samplePeakDBFS, thresholdLUFS, raw: stderr };
}
export type LufsPoint = { t: number, M?: number, S?: number };
export function parseEbur128Timeline(stderr: string): LufsPoint[] {
  const out: LufsPoint[] = [];
  const re = /t:\s*([0-9]+\.?[0-9]*)\s*M:\s*([+-]?[0-9]+\.?[0-9]*)\s*S:\s*([+-]?[0-9]+\.?[0-9]*)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(stderr)) !== null) {
    out.push({ t: parseFloat(m[1]), M: parseFloat(m[2]), S: parseFloat(m[3]) });
  }
  return out;
}
