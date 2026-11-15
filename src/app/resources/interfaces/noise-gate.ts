export interface DetectedNoise {
  /** Loudest noise heard, in dBFS before the input gain; null for pure digital silence. */
  noiseDb: number | null;
  thresholdDb: number;
}
