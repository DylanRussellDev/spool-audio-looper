import { Service } from '@angular/core';

import { CLIP_THRESHOLD, METER_FLOOR_DB } from '@resources/constants/meter-level';

/** Converts input peaks into what the level meters show. */
@Service()
export class MeterLevel {
  /* --- PUBLIC METHODS --- */

  public isClipping(peak: number): boolean {
    return peak >= CLIP_THRESHOLD;
  }

  /** Maps a linear peak (0..1) to a 0..1 meter position on a -60 dBFS..0 dBFS scale. */
  public toMeterLevel(peak: number): number {
    if (peak <= 0) {
      return 0;
    }
    const decibels = 20 * Math.log10(peak);
    return Math.min(1, Math.max(0, (decibels - METER_FLOOR_DB) / -METER_FLOOR_DB));
  }
}
