import type { Lab } from '../state/schema'
import { chemicals as db, indicators } from '../../model/chemistry'

/** Deterministic SVG thumbnail used for console cards and reports when no WebGL capture is available. */
export function svgThumbnail(lab: Lab, width = 240, height = 150): string {
  const items = lab.items.filter((v) => v.key !== 'label').slice(0, 8)
  const cols = Math.min(4, Math.max(1, items.length))
  const cellW = (width - 16) / cols
  const cellH = Math.min(62, (height - 30) / Math.max(1, Math.ceil(items.length / cols)))
  const shapes = items
    .map((v, i) => {
      const x = 8 + (i % cols) * cellW + cellW / 2
      const y = 26 + Math.floor(i / cols) * cellH
      const liquid = v.vol > 0
      const color = liquid ? '#9ed6ff' : v.mix && Object.keys(v.mix).length ? '#e3d7c3' : '#e6edf6'
      const label = (v.name || v.key).slice(0, 6)
      return [
        `<g>`,
        `<rect x="${(x - 18).toFixed(1)}" y="${(y - 2).toFixed(1)}" width="36" height="34" rx="6" fill="${color}" stroke="#b9cbe3"/>`,
        liquid ? `<rect x="${(x - 14).toFixed(1)}" y="${(y + 14).toFixed(1)}" width="28" height="16" rx="3" fill="#5aa6ee" opacity="0.75"/>` : '',
        `<text x="${x.toFixed(1)}" y="${(y + 46).toFixed(1)}" font-size="9" text-anchor="middle" fill="#34506f">${escapeXml(label)}</text>`,
        `</g>`,
      ].join('')
    })
    .join('')
  const contents = lab.items
    .flatMap((v) => Object.keys(v.mix).slice(0, 12))
    .slice(0, 12)
    .map((id) => db[id]?.formula || indicators[id] || id)
    .join(' ')
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
    `<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f9ff"/><stop offset="1" stop-color="#dbe9f8"/></linearGradient></defs>` +
    `<rect width="100%" height="100%" rx="10" fill="url(#bg)"/>` +
    `<text x="10" y="16" font-size="11" font-family="sans-serif" fill="#23466e">${escapeXml(lab.name.slice(0, 22))}</text>` +
    shapes +
    `<text x="10" y="${height - 8}" font-size="8" font-family="sans-serif" fill="#6e87a3">${escapeXml(contents)}</text>` +
    `</svg>`
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
}

export function escapeXml(text: string) {
  return text.replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!)
}
