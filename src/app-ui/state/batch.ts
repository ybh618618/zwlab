import type { Cue } from '../../model/audio/mixer'

export type IncidentBatch = { explosions: Map<number, any>; gases: Set<string> }
export const batchState: { audio?: Cue[]; incidents?: IncidentBatch } = {}
