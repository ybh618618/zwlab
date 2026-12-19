import { useState } from 'react'

export type HoseDrag = {
  id: number
  pointer: number
  x: number
  y: number
  startX: number
  startY: number
  target: number
}

export type HoseEndDrag = HoseDrag & { end: 0 | 1 }

export type TubeExtensionState = {
  id: number
  end: 0 | 1
  session: number
  aim?: number
  amount: number
  stopper: boolean
}

/** Tube / hose / extension drag state machine shared by the desk gestures. */
export function useTubeGestures() {
  const [hose, setHose] = useState<HoseDrag>()
  const [hoseEnd, previewHoseEnd] = useState<HoseEndDrag>()
  const [tubeExtension, setTubeExtension] = useState<TubeExtensionState>()
  return { hose, setHose, hoseEnd, previewHoseEnd, tubeExtension, setTubeExtension }
}
