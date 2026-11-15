import { Service } from '@angular/core';

import { MasterLoop } from '@resources/interfaces/track';

/** Frame maths for the master loop and the audio clock. */
@Service()
export class LoopTiming {
  /* --- PUBLIC METHODS --- */

  /**
   * Position (in frames) within the master loop at a given context frame.
   * Uses a positive modulo so frames before the anchor still map into [0, length).
   */
  public getLoopOffsetFrames(frame: number, masterLoop: MasterLoop): number {
    const elapsedFrames = frame - masterLoop.anchorFrame;
    return (
      ((elapsedFrames % masterLoop.lengthFrames) + masterLoop.lengthFrames) %
      masterLoop.lengthFrames
    );
  }

  /** The first loop boundary at or after `frame`. */
  public getNextLoopBoundaryFrame(frame: number, masterLoop: MasterLoop): number {
    const offsetFrames = this.getLoopOffsetFrames(frame, masterLoop);
    return offsetFrames === 0 ? frame : frame + masterLoop.lengthFrames - offsetFrames;
  }

  public toFrames(seconds: number, sampleRate: number): number {
    return Math.round(seconds * sampleRate);
  }

  /** Rounds up so a scheduled start is never earlier than requested. */
  public toFramesCeil(seconds: number, sampleRate: number): number {
    return Math.ceil(seconds * sampleRate);
  }
}
