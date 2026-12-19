import type { Lab } from '../state/schema'
import { svgThumbnail } from '../console/thumbnail'
import { chemicals as db } from '../../model/chemistry'
import { round } from '../../model/chemistry'

function drawFallback(lab: Lab, width: number, height: number): string {
  if (typeof document === 'undefined') return svgThumbnail(lab, width, height)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) return svgThumbnail(lab, width, height)
    const grad = ctx.createLinearGradient(0, 0, 0, height)
    grad.addColorStop(0, '#f4f9ff')
    grad.addColorStop(1, '#d7e8f8')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, width, height)
    ctx.fillStyle = '#23466e'
    ctx.font = 'bold 24px sans-serif'
    ctx.fillText(lab.name.slice(0, 30), 24, 42)
    const items = lab.items.filter((v) => v.key !== 'label').slice(0, 12)
    items.forEach((v, i) => {
      const cols = Math.min(4, Math.max(1, items.length))
      const cw = (width - 48) / cols
      const x = 24 + (i % cols) * cw + cw / 2
      const y = 90 + Math.floor(i / cols) * 130
      ctx.fillStyle = v.vol > 0 ? 'rgba(130,197,255,.65)' : '#eef3fa'
      ctx.strokeStyle = '#9ab6d6'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.roundRect(x - 28, y, 56, 70, 10)
      ctx.fill()
      ctx.stroke()
      if (v.vol > 0) {
        ctx.fillStyle = '#4b9dea'
        ctx.fillRect(x - 24, y + 28, 48, 38)
        ctx.fillStyle = '#fff'
        ctx.font = '14px sans-serif'
        ctx.fillText(round(v.vol) + 'mL', x - 20, y + 52)
      }
      ctx.fillStyle = '#23466e'
      ctx.font = '14px sans-serif'
      ctx.fillText(v.name.slice(0, 8), x - 28, y + 90)
      const formula = Object.keys(v.mix)[0]
      if (formula) ctx.fillText(db[formula]?.formula || formula, x - 20, y + 108)
    })
    return canvas.toDataURL('image/png')
  } catch {
    return svgThumbnail(lab, width, height)
  }
}

/** Capture a high-DPI bench screenshot. Uses the WebGL canvas when available, otherwise draws a 2D snapshot. */
export async function captureDeskPng(lab: Lab, scale = 2): Promise<{ dataUrl: string; width: number; height: number }> {
  try {
    if (typeof document !== 'undefined') {
      const canvas = document.querySelector('canvas.bench3D') as HTMLCanvasElement | null
      if (canvas && canvas.width > 0 && canvas.height > 0) {
        try {
          const dataUrl = canvas.toDataURL('image/png')
          if (dataUrl.startsWith('data:image/png') && dataUrl.length > 2000) {
            const out = document.createElement('canvas')
            out.width = canvas.width * scale
            out.height = canvas.height * scale
            const ctx = out.getContext('2d')
            if (ctx) {
              ctx.drawImage(canvas, 0, 0, out.width, out.height)
              const zoomed = out.toDataURL('image/png')
              if (zoomed.length > 2000) return { dataUrl: zoomed, width: out.width, height: out.height }
            }
            return { dataUrl, width: canvas.width, height: canvas.height }
          }
        } catch {
          /* fall through to 2D */
        }
      }
    }
  } catch {
    /* ignore */
  }
  const width = 960 * scale,
    height = 600 * scale
  return { dataUrl: drawFallback(lab, width, height), width, height }
}

export async function captureThumbnail(lab: Lab): Promise<string> {
  const shot = await captureDeskPng(lab, 1)
  return shot.dataUrl.length > 400 ? shot.dataUrl : svgThumbnail(lab)
}

export function downloadDataUrl(name: string, dataUrl: string) {
  if (typeof document === 'undefined') return false
  const a = document.createElement('a')
  a.href = dataUrl
  a.download = name
  a.click()
  return true
}
