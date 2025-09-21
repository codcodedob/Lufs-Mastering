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

  let momentaryMaxLUFS =
    lastNum(t, /Momentary loudness max:\s*([+-]?\d+\.?\d*)\s*LUFS/gi) ??
    lastNum(t, /^\s*Momentary max:\s*([+-]?\d+\.?\d*)/gim);

  let shortTermMaxLUFS =
    lastNum(t, /Short-term loudness max:\s*([+-]?\d+\.?\d*)\s*LUFS/gi) ??
    lastNum(t, /^\s*Short-term max:\s*([+-]?\d+\.?\d*)/gim);

  // Peaks: try explicit dBTP / dBFS first
  let truePeakDBTP =
    lastNum(t, /True peak:\s*([+-]?\d+\.?\d*)\s*dBTP/gi) ?? null;

  let samplePeakDBFS =
    lastNum(t, /Sample peak:\s*([+-]?\d+\.?\d*)\s*dBFS/gi) ?? null;

  // If ffmpeg prints the nested style under "True peak:" (common on macOS),
  // e.g. "True peak:\n  Peak: -0.0 dBFS", capture it and set BOTH fields.
  const nestedTP = /True peak:[\s\S]*?Peak:\s*([+-]?\d+\.?\d*)\s*dBFS/gi;
  const nestedVal = lastNum(t, nestedTP);
  if (nestedVal != null) {
    samplePeakDBFS ??= nestedVal;
    truePeakDBTP ??= nestedVal; // use it for display as TP when dBTP is missing
  }

  return {
    integratedLUFS: integratedLUFS ?? null,
    loudnessRangeLU: loudnessRangeLU ?? null,
    shortTermMaxLUFS: shortTermMaxLUFS ?? null,
    momentaryMaxLUFS: momentaryMaxLUFS ?? null,
    truePeakDBTP,
    samplePeakDBFS,
    thresholdLUFS: thresholdLUFS ?? null,
    raw: t
  };
}
