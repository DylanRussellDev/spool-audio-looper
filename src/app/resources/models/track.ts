/**
 * 'armed' is a short-lived extra state: the take is waiting for the next loop boundary
 * before it starts recording.
 */
export type TrackState = 'empty' | 'armed' | 'recording' | 'playing' | 'overdubbing' | 'stopped';

export type FootswitchAction = 'tap' | 'double-tap' | 'hold';

/**
 * 'master': the first take, ended by a tap; its length becomes the master length.
 * 'cycle': a take of exactly one master length, started at a loop boundary.
 */
export type TrackTakeKind = 'master' | 'cycle';
