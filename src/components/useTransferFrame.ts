import { useEffect, useState } from 'react'
import { transferFrame, type TransferMotion } from '../model/transferView'

export function useReducedMotion() {
  const [systemReduced, setReduced] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const change = () => setReduced(query.matches)
    query.addEventListener('change', change)
    return () => query.removeEventListener('change', change)
  }, [])
  return systemReduced
}

export function useTransferFrame(motion: TransferMotion | null, reduced: boolean) {
  const [clock, setClock] = useState<{ serial: number; fraction: number }>()
  useEffect(() => {
    if (!motion || reduced) return
    let handle: number
    const tick = (now: number) => {
      const fraction = Math.min(1, Math.max(0, (now - motion.started) / motion.duration))
      setClock({ serial: motion.serial, fraction })
      if (fraction < 1) handle = requestAnimationFrame(tick)
    }
    handle = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(handle)
  }, [motion, reduced])
  if (!motion || reduced) return
  const t = clock?.serial === motion.serial ? clock.fraction : 0
  if (t < 1) return transferFrame(motion.mode, t)
}
