import type { ApparatusCategory } from '../../core-sim'

/**
 * High-contrast NB-style vector glassware & apparatus artwork.
 * Uses CSS custom properties (--nb-*) defined in panels.css so outlines, glass shading,
 * specular highlights, and graduation ticks stay razor-sharp on both light and dark surfaces.
 */

const DEFAULT_STROKE = 'var(--nb-ink, #1e4d7b)'
const GLASS_FILL = 'var(--nb-glass, #e1f1fc)'
const GLASS_DEEP = 'var(--nb-glass-deep, #b8dcf5)'
const SPECULAR = 'var(--nb-spec, #ffffff)'
const TICK = 'var(--nb-tick, #2b6294)'
const METAL = 'var(--nb-metal, #5c6e80)'
const METAL_LIGHT = 'var(--nb-metal-light, #a3b3c4)'
const METAL_DARK = 'var(--nb-metal-dark, #384654)'
const CERAMIC = 'var(--nb-ceramic, #f4efe6)'
const CERAMIC_EDGE = 'var(--nb-ceramic-edge, #968773)'
const RUBBER = 'var(--nb-rubber, #4f5966)'
const WOOD = 'var(--nb-wood, #c89d6c)'
const WOOD_DARK = 'var(--nb-wood-dark, #8a6239)'
const LIQUID = 'var(--nb-liquid, #7cc6f7)'
const AMBER = 'var(--nb-amber, #b66c27)'
const AMBER_DARK = 'var(--nb-amber-dark, #754112)'

function GradTicks({ x, y1, y2, count = 5, width = 8 }: { x: number; y1: number; y2: number; count?: number; width?: number }) {
  const step = count > 1 ? (y2 - y1) / (count - 1) : 0
  return (
    <g stroke={TICK} strokeWidth="1.2" strokeLinecap="round" opacity="0.88">
      {Array.from({ length: count }, (_, i) => {
        const y = y1 + i * step
        const w = i % 2 === 0 ? width : width * 0.62
        return <line key={i} x1={x} y1={y} x2={x + w} y2={y} />
      })}
    </g>
  )
}

function renderApparatusPaths(key: string, category: ApparatusCategory) {
  switch (key) {
    case 'beaker':
      return (
        <>
          <path d="M16 14 L14 14 Q14 16 17 18 V50 Q17 54 21 54 H43 Q47 54 47 50 V14 Z" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M18 35 Q32 37.5 46 35 V49.5 Q46 52.8 42.6 52.8 H21.4 Q18 52.8 18 49.5 Z" fill={LIQUID} opacity="0.52" />
          <ellipse cx="32" cy="14" rx="15" ry="2.6" fill={GLASS_DEEP} stroke={DEFAULT_STROKE} strokeWidth="1.6" />
          <path d="M16 14 L12 12.2 L17.5 16.5" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.5" strokeLinejoin="round" />
          <rect x="20.5" y="20" width="3" height="28" rx="1.5" fill={SPECULAR} opacity="0.82" />
          <GradTicks x={34} y1={24} y2={46} count={5} width={8} />
        </>
      )

    case 'tube':
      return (
        <>
          <path d="M25 10 H39 V46 A7 7 0 0 1 25 46 Z" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M26.2 31 Q32 33 37.8 31 V45.5 A5.8 5.8 0 0 1 26.2 45.5 Z" fill={LIQUID} opacity="0.55" />
          <ellipse cx="32" cy="10" rx="8.2" ry="2.4" fill={GLASS_DEEP} stroke={DEFAULT_STROKE} strokeWidth="1.6" />
          <rect x="27.6" y="15" width="2.5" height="28" rx="1.2" fill={SPECULAR} opacity="0.84" />
          <line x1="34" y1="22" x2="37.5" y2="22" stroke={TICK} strokeWidth="1.1" strokeLinecap="round" />
          <line x1="35" y1="27" x2="37.5" y2="27" stroke={TICK} strokeWidth="1.1" strokeLinecap="round" />
        </>
      )

    case 'sideTube':
      return (
        <>
          <path d="M35 20 H50 Q52 20 52 22 L51 24 H35" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M22 10 H36 V46 A7 7 0 0 1 22 46 Z" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.8" />
          <path d="M23.2 33 Q29 35 34.8 33 V45.5 A5.8 5.8 0 0 1 23.2 45.5 Z" fill={LIQUID} opacity="0.52" />
          <ellipse cx="29" cy="10" rx="8" ry="2.2" fill={GLASS_DEEP} stroke={DEFAULT_STROKE} strokeWidth="1.5" />
          <rect x="24.5" y="15" width="2.5" height="28" rx="1.2" fill={SPECULAR} opacity="0.84" />
        </>
      )

    case 'flask':
      return (
        <>
          <path d="M26 9 H38 V22 L50 48 Q51.5 53 46.5 53 H17.5 Q12.5 53 14 48 L26 22 Z" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M19.8 39 Q32 41 44.2 39 L48.8 48.2 Q50 51.6 46.2 51.6 H17.8 Q14 51.6 15.2 48.2 Z" fill={LIQUID} opacity="0.52" />
          <ellipse cx="32" cy="9" rx="7.2" ry="2.1" fill={GLASS_DEEP} stroke={DEFAULT_STROKE} strokeWidth="1.5" />
          <path d="M27.8 14 L26.5 23 L18.5 44" fill="none" stroke={SPECULAR} strokeWidth="2.6" strokeLinecap="round" opacity="0.82" />
          <GradTicks x={34} y1={31} y2={47} count={4} width={7} />
        </>
      )

    case 'round':
      return (
        <>
          <path d="M27 8 H37 V21 A16.5 16.5 0 1 1 27 21 Z" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M16.5 39 Q32 41.5 47.5 39 A15.5 15.5 0 0 1 16.5 39 Z" fill={LIQUID} opacity="0.5" />
          <ellipse cx="32" cy="8" rx="6.4" ry="2" fill={GLASS_DEEP} stroke={DEFAULT_STROKE} strokeWidth="1.5" />
          <path d="M21.5 28 A11.5 11.5 0 0 0 21 43" fill="none" stroke={SPECULAR} strokeWidth="2.8" strokeLinecap="round" opacity="0.85" />
        </>
      )

    case 'flat':
      return (
        <>
          <path d="M27 8 H37 V21 A16.5 16.5 0 0 0 16.5 41 Q18 52 24 53 H40 Q46 52 47.5 41 A16.5 16.5 0 0 0 37 21 V8 Z" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M16.8 40 Q32 42 47.2 40 L46 47.5 Q44.5 51.8 39.8 51.8 H24.2 Q19.5 51.8 18 47.5 Z" fill={LIQUID} opacity="0.5" />
          <ellipse cx="32" cy="8" rx="6.4" ry="2" fill={GLASS_DEEP} stroke={DEFAULT_STROKE} strokeWidth="1.5" />
          <path d="M21.5 28 A11 11 0 0 0 21.5 43" fill="none" stroke={SPECULAR} strokeWidth="2.7" strokeLinecap="round" opacity="0.84" />
        </>
      )

    case 'distill':
      return (
        <>
          <path d="M32 16 L54 29 L52.5 32 L32 20" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M22 8 H32 V22 A15.5 15.5 0 1 1 22 22 Z" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M12.5 40 Q27 42 41.5 40 A14.5 14.5 0 0 1 12.5 40 Z" fill={LIQUID} opacity="0.5" />
          <ellipse cx="27" cy="8" rx="6.2" ry="2" fill={GLASS_DEEP} stroke={DEFAULT_STROKE} strokeWidth="1.5" />
          <path d="M17.5 29 A10.5 10.5 0 0 0 17 42" fill="none" stroke={SPECULAR} strokeWidth="2.5" strokeLinecap="round" opacity="0.84" />
        </>
      )

    case 'twoNeck':
      return (
        <>
          <path d="M18 17 L24 26 M13 19 L19 15" stroke={DEFAULT_STROKE} strokeWidth="6" strokeLinecap="round" opacity="0.25" />
          <path d="M15 16 L22 12 L27 22 L20 26 Z" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M28 8 H38 V21 A16 16 0 1 1 28 21 Z" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M18.5 39 Q33 41 47.5 39 A15 15 0 0 1 18.5 39 Z" fill={LIQUID} opacity="0.5" />
          <ellipse cx="33" cy="8" rx="6" ry="2" fill={GLASS_DEEP} stroke={DEFAULT_STROKE} strokeWidth="1.5" />
          <path d="M22.5 29 A10.5 10.5 0 0 0 22 42" fill="none" stroke={SPECULAR} strokeWidth="2.4" strokeLinecap="round" opacity="0.82" />
        </>
      )

    case 'buret':
    case 'rubberBuret':
      return (
        <>
          <rect x="28" y="6" width="8" height="39" rx="1.2" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.7" />
          <rect x="29.2" y="18" width="5.6" height="26" fill={LIQUID} opacity="0.55" />
          <path d="M29 45 H35 L33.2 57 H30.8 Z" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.5" strokeLinejoin="round" />
          <ellipse cx="32" cy="6" rx="5.2" ry="1.8" fill={GLASS_DEEP} stroke={DEFAULT_STROKE} strokeWidth="1.4" />
          <GradTicks x={29} y1={11} y2={40} count={8} width={5} />
          {key === 'buret' ? (
            <g>
              <rect x="24" y="45.5" width="16" height="4.2" rx="1.6" fill="#2b84d2" stroke={DEFAULT_STROKE} strokeWidth="1.2" />
              <circle cx="32" cy="47.6" r="2.2" fill={SPECULAR} stroke={DEFAULT_STROKE} strokeWidth="1.1" />
            </g>
          ) : (
            <g>
              <rect x="28.6" y="44.5" width="6.8" height="7" rx="1.2" fill="#d97a54" stroke={DEFAULT_STROKE} strokeWidth="1.2" />
              <circle cx="32" cy="48" r="1.8" fill="#ffe8dc" opacity="0.85" />
            </g>
          )}
          <rect x="29.8" y="10" width="1.6" height="32" rx="0.8" fill={SPECULAR} opacity="0.82" />
        </>
      )

    case 'lamp':
      return (
        <>
          {/* Warm flame */}
          <path d="M32 6 Q39 14 35.5 21 Q32 23.5 28.5 21 Q25 14 32 6 Z" fill="#f59e0b" stroke="#b45309" strokeWidth="1.1" />
          <path d="M32 11.5 Q35.2 16 33.4 20 Q32 21.5 30.6 20 Q28.8 16 32 11.5 Z" fill="#fef08a" />
          {/* Wick & ceramic collar */}
          <rect x="30.8" y="20" width="2.4" height="5" fill="#444" />
          <rect x="26" y="23.5" width="12" height="5.5" rx="1.6" fill={CERAMIC} stroke={DEFAULT_STROKE} strokeWidth="1.5" />
          {/* Glass alcohol reservoir */}
          <path d="M23 29 H41 Q49 32 49 41 L47 50 Q46 54 41 54 H23 Q18 54 17 50 L15 41 Q15 32 23 29 Z" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M16.6 42 Q32 44 47.4 42 L46 49.5 Q45 52.6 40.5 52.6 H23.5 Q19 52.6 18 49.5 Z" fill="#93c5fd" opacity="0.58" />
          <line x1="32" y1="29" x2="32" y2="50" stroke={CERAMIC_EDGE} strokeWidth="1.8" strokeDasharray="3 2" opacity="0.55" />
          <path d="M20 34 Q18 41 20 48" fill="none" stroke={SPECULAR} strokeWidth="2.6" strokeLinecap="round" opacity="0.86" />
        </>
      )

    case 'burner':
      return (
        <>
          <path d="M32 4 Q37.5 11.5 35 17.5 Q32 20 29 17.5 Q26.5 11.5 32 4 Z" fill="#38bdf8" stroke="#0369a1" strokeWidth="1" />
          <path d="M32 9 Q34.5 13.5 33.2 17 Q32 18.2 30.8 17 Q29.5 13.5 32 9 Z" fill="#e0f2fe" />
          <rect x="28" y="18" width="8" height="29" rx="1.2" fill={METAL_LIGHT} stroke={DEFAULT_STROKE} strokeWidth="1.7" />
          <rect x="27" y="40" width="10" height="5" rx="1" fill={METAL} stroke={DEFAULT_STROKE} strokeWidth="1.2" />
          <rect x="17" y="47" width="30" height="7" rx="2.5" fill={METAL} stroke={DEFAULT_STROKE} strokeWidth="1.7" />
          <path d="M40 43 H52" stroke={METAL_DARK} strokeWidth="2.6" strokeLinecap="round" />
        </>
      )

    case 'hotplate':
      return (
        <>
          <rect x="10" y="25" width="44" height="5" rx="1.8" fill="#cbd5e1" stroke={DEFAULT_STROKE} strokeWidth="1.6" />
          <rect x="13" y="30" width="38" height="20" rx="3" fill={METAL_LIGHT} stroke={DEFAULT_STROKE} strokeWidth="1.8" />
          <rect x="16" y="50" width="6" height="4" rx="1" fill={METAL_DARK} />
          <rect x="42" y="50" width="6" height="4" rx="1" fill={METAL_DARK} />
          <circle cx="23" cy="40" r="4.5" fill={SPECULAR} stroke={DEFAULT_STROKE} strokeWidth="1.4" />
          <line x1="23" y1="40" x2="25.8" y2="37.5" stroke="#d94a38" strokeWidth="1.6" strokeLinecap="round" />
          <rect x="33" y="36" width="12" height="8" rx="1.5" fill="#1e293b" stroke={DEFAULT_STROKE} strokeWidth="1" />
          <text x="39" y="42.5" textAnchor="middle" fontSize="6" fontWeight="700" fill="#fb923c">85°</text>
          <path d="M22 18 Q24 14 22 10 M32 19 Q34 15 32 11 M42 18 Q44 14 42 10" fill="none" stroke="#f59e0b" strokeWidth="1.8" strokeLinecap="round" />
        </>
      )

    case 'bath':
      return (
        <>
          <path d="M12 24 H52 V46 Q52 52 46 52 H18 Q12 52 12 46 Z" fill={METAL_LIGHT} stroke={DEFAULT_STROKE} strokeWidth="1.8" />
          <ellipse cx="32" cy="24" rx="20" ry="4" fill={GLASS_DEEP} stroke={DEFAULT_STROKE} strokeWidth="1.6" />
          <ellipse cx="32" cy="24.5" rx="16.5" ry="2.8" fill={LIQUID} opacity="0.72" />
          <circle cx="23" cy="40" r="3.5" fill={SPECULAR} stroke={DEFAULT_STROKE} strokeWidth="1.2" />
          <rect x="33" y="37" width="11" height="6" rx="1.2" fill="#1e293b" />
          <path d="M25 17 Q27 13 25 9 M38 17 Q40 13 38 9" fill="none" stroke="#60a5fa" strokeWidth="1.7" strokeLinecap="round" opacity="0.8" />
        </>
      )

    case 'stand':
      return (
        <>
          {/* Heavy cast-iron base */}
          <path d="M10 49 L14 45 H50 L54 49 V53 H10 Z" fill={METAL} stroke={DEFAULT_STROKE} strokeWidth="1.6" strokeLinejoin="round" />
          {/* Vertical steel rod */}
          <rect x="19" y="7" width="4.4" height="39" rx="1.6" fill={METAL_LIGHT} stroke={DEFAULT_STROKE} strokeWidth="1.5" />
          {/* Bosshead & clamp arm */}
          <rect x="17" y="19" width="8.5" height="6" rx="1.4" fill={METAL_DARK} stroke={DEFAULT_STROKE} strokeWidth="1.2" />
          <rect x="25.5" y="20.6" width="17" height="2.8" rx="1" fill={METAL_LIGHT} stroke={DEFAULT_STROKE} strokeWidth="1.2" />
          <path d="M42.5 18.5 Q49 18.5 49 22 Q49 25.5 42.5 25.5" fill="none" stroke={DEFAULT_STROKE} strokeWidth="2.4" strokeLinecap="round" />
          {/* Lower iron ring */}
          <rect x="17" y="33" width="8.5" height="5" rx="1.2" fill={METAL_DARK} stroke={DEFAULT_STROKE} strokeWidth="1.2" />
          <line x1="25.5" y1="35.5" x2="31" y2="35.5" stroke={DEFAULT_STROKE} strokeWidth="2" />
          <ellipse cx="40.5" cy="35.5" rx="9.5" ry="2.6" fill="none" stroke={DEFAULT_STROKE} strokeWidth="2.2" />
        </>
      )

    case 'tripod':
      return (
        <>
          <line x1="18" y1="20" x2="10" y2="53" stroke={METAL_DARK} strokeWidth="3.2" strokeLinecap="round" />
          <line x1="46" y1="20" x2="54" y2="53" stroke={METAL_DARK} strokeWidth="3.2" strokeLinecap="round" />
          <line x1="32" y1="22" x2="32" y2="51" stroke={METAL} strokeWidth="2.6" strokeLinecap="round" opacity="0.85" />
          <ellipse cx="32" cy="19" rx="19" ry="5.5" fill="none" stroke={DEFAULT_STROKE} strokeWidth="3.4" />
          <ellipse cx="32" cy="19" rx="19" ry="5.5" fill="none" stroke={METAL_LIGHT} strokeWidth="1.2" />
        </>
      )

    case 'mesh':
      return (
        <>
          <rect x="9" y="15" width="46" height="34" rx="2" fill="#e2e8f0" stroke={DEFAULT_STROKE} strokeWidth="1.8" />
          <g stroke={METAL} strokeWidth="0.9" opacity="0.65">
            <line x1="15" y1="16" x2="15" y2="48" />
            <line x1="21" y1="16" x2="21" y2="48" />
            <line x1="27" y1="16" x2="27" y2="48" />
            <line x1="33" y1="16" x2="33" y2="48" />
            <line x1="39" y1="16" x2="39" y2="48" />
            <line x1="45" y1="16" x2="45" y2="48" />
            <line x1="51" y1="16" x2="51" y2="48" />
            <line x1="10" y1="22" x2="54" y2="22" />
            <line x1="10" y1="29" x2="54" y2="29" />
            <line x1="10" y1="36" x2="54" y2="36" />
            <line x1="10" y1="43" x2="54" y2="43" />
          </g>
          <circle cx="32" cy="32" r="11" fill={CERAMIC} stroke={CERAMIC_EDGE} strokeWidth="1.4" />
        </>
      )

    case 'ring':
      return (
        <>
          <rect x="8" y="28" width="8.5" height="8" rx="1.6" fill={METAL_DARK} stroke={DEFAULT_STROKE} strokeWidth="1.4" />
          <rect x="16.5" y="30.2" width="11" height="3.6" fill={METAL_LIGHT} stroke={DEFAULT_STROKE} strokeWidth="1.2" />
          <ellipse cx="42" cy="32" rx="15" ry="6.5" fill="none" stroke={DEFAULT_STROKE} strokeWidth="3.2" />
          <ellipse cx="42" cy="32" rx="15" ry="6.5" fill="none" stroke={METAL_LIGHT} strokeWidth="1.1" />
        </>
      )

    case 'buretClamp':
      return (
        <>
          <rect x="10" y="26" width="9" height="10" rx="1.8" fill={METAL_DARK} stroke={DEFAULT_STROKE} strokeWidth="1.4" />
          <circle cx="14.5" cy="24" r="2.2" fill={METAL_LIGHT} stroke={DEFAULT_STROKE} strokeWidth="1.2" />
          <rect x="19" y="29" width="15" height="4" rx="1.2" fill={METAL_LIGHT} stroke={DEFAULT_STROKE} strokeWidth="1.4" />
          <path d="M34 25 Q40 16 49 20 Q53 26 48 30 M34 37 Q40 46 49 42 Q53 36 48 32" fill="none" stroke={DEFAULT_STROKE} strokeWidth="2.8" strokeLinecap="round" />
          <circle cx="48" cy="31" r="2.4" fill="#d97a54" />
        </>
      )

    case 'cylinder':
      return (
        <>
          <path d="M23 9 H41 V49 H23 Z" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.8" strokeLinejoin="round" />
          <rect x="24.2" y="28" width="15.6" height="20" fill={LIQUID} opacity="0.52" />
          <ellipse cx="32" cy="9" rx="9" ry="2.2" fill={GLASS_DEEP} stroke={DEFAULT_STROKE} strokeWidth="1.5" />
          <path d="M16 53 L21 49 H43 L48 53 V55 H16 Z" fill={GLASS_DEEP} stroke={DEFAULT_STROKE} strokeWidth="1.6" strokeLinejoin="round" />
          <rect x="25.5" y="13" width="2.4" height="33" rx="1.2" fill={SPECULAR} opacity="0.82" />
          <GradTicks x={32} y1={16} y2={44} count={7} width={7} />
        </>
      )

    case 'vol':
      return (
        <>
          <path d="M28 7 H36 V29 Q47 33 47 43 Q47 52 38 53 H26 Q17 52 17 43 Q17 33 28 29 Z" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M18.6 42 Q32 44 45.4 42 Q45.4 51 37.5 51.8 H26.5 Q18.6 51 18.6 42 Z" fill={LIQUID} opacity="0.52" />
          <line x1="27" y1="20" x2="37" y2="20" stroke="#d94a38" strokeWidth="1.6" />
          <ellipse cx="32" cy="7" rx="4.8" ry="1.8" fill={GLASS_DEEP} stroke={DEFAULT_STROKE} strokeWidth="1.4" />
          <path d="M29.4 4 H34.6 L34 7 H30 Z" fill={GLASS_DEEP} stroke={DEFAULT_STROKE} strokeWidth="1.2" />
          <path d="M23 36 Q20 43 24 49" fill="none" stroke={SPECULAR} strokeWidth="2.4" strokeLinecap="round" opacity="0.84" />
        </>
      )

    case 'pipette':
      return (
        <>
          <path d="M30 6 H34 V22 Q39 25 39 31 Q39 37 34 40 V51 L32.6 57 H31.4 L30 51 V40 Q25 37 25 31 Q25 25 30 22 Z" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M26.5 31 Q32 32.5 37.5 31 Q37.5 36.2 33 39 V50 H31 V39 Q26.5 36.2 26.5 31 Z" fill={LIQUID} opacity="0.55" />
          <line x1="28.5" y1="15" x2="35.5" y2="15" stroke="#d94a38" strokeWidth="1.5" />
          <rect x="27.8" y="25" width="2" height="10" rx="1" fill={SPECULAR} opacity="0.82" />
        </>
      )

    case 'dropper':
      return (
        <>
          <path d="M26 15 Q26 6 32 6 Q38 6 38 15 V20 H26 Z" fill="#dc5a46" stroke="#8d2d20" strokeWidth="1.5" />
          <path d="M28.2 20 H35.8 V42 L33.2 55 H30.8 L28.2 42 Z" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M29.4 33 Q32 34.5 34.6 33 L32.6 52 H31.4 Z" fill={LIQUID} opacity="0.6" />
          <rect x="29.6" y="23" width="1.8" height="17" rx="0.9" fill={SPECULAR} opacity="0.84" />
        </>
      )

    case 'sep':
      return (
        <>
          <path d="M28 5 H36 V11 Q49 16 45 27 L34.5 40 H29.5 L19 27 Q15 16 28 11 Z" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M22.2 29 Q32 31 41.8 29 L34.2 39 H29.8 Z" fill="#a78bfa" opacity="0.52" />
          <path d="M19.5 22 Q32 24 44.5 22 L42.4 28.5 Q32 30.5 21.6 28.5 Z" fill={LIQUID} opacity="0.5" />
          <rect x="30" y="40" width="4" height="16" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.5" />
          <rect x="24" y="43.5" width="16" height="4" rx="1.4" fill="#2b84d2" stroke={DEFAULT_STROKE} strokeWidth="1.2" />
          <path d="M29 5 H35 L34.5 2.5 H29.5 Z" fill={GLASS_DEEP} stroke={DEFAULT_STROKE} strokeWidth="1.2" />
          <path d="M23 18 Q20 23 26 30" fill="none" stroke={SPECULAR} strokeWidth="2.3" strokeLinecap="round" opacity="0.85" />
        </>
      )

    case 'funnel':
      return (
        <>
          <path d="M12 14 H52 L35 37 V54 L31.2 56 V37 Z" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.8" strokeLinejoin="round" />
          <ellipse cx="32" cy="14" rx="20" ry="3.8" fill={GLASS_DEEP} stroke={DEFAULT_STROKE} strokeWidth="1.6" />
          <path d="M18 18 L30 33" fill="none" stroke={SPECULAR} strokeWidth="2.5" strokeLinecap="round" opacity="0.82" />
        </>
      )

    case 'long':
      return (
        <>
          <path d="M21 10 H43 L34 25 V55 H30 V25 Z" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.7" strokeLinejoin="round" />
          <ellipse cx="32" cy="10" rx="11" ry="2.6" fill={GLASS_DEEP} stroke={DEFAULT_STROKE} strokeWidth="1.5" />
          <path d="M25 14 L30 22" fill="none" stroke={SPECULAR} strokeWidth="2" strokeLinecap="round" opacity="0.84" />
        </>
      )

    case 'buchner':
      return (
        <>
          <path d="M14 14 H50 V28 Q50 34 40 36 L34.5 39 V54 L30 56 V39 L24 36 Q14 34 14 28 Z" fill={CERAMIC} stroke={DEFAULT_STROKE} strokeWidth="1.8" strokeLinejoin="round" />
          <ellipse cx="32" cy="14" rx="18" ry="3.4" fill="#e8e0d3" stroke={DEFAULT_STROKE} strokeWidth="1.5" />
          <g fill={METAL}>
            <circle cx="25" cy="24" r="1.2" />
            <circle cx="32" cy="24" r="1.2" />
            <circle cx="39" cy="24" r="1.2" />
            <circle cx="28.5" cy="28" r="1.2" />
            <circle cx="35.5" cy="28" r="1.2" />
          </g>
        </>
      )

    case 'balance':
      return (
        <>
          <rect x="11" y="21" width="42" height="5" rx="2" fill="#e2e8f0" stroke={DEFAULT_STROKE} strokeWidth="1.6" />
          <rect x="19" y="26" width="26" height="4" fill={METAL_LIGHT} stroke={DEFAULT_STROKE} strokeWidth="1.3" />
          <path d="M10 30 H54 L56 50 Q56 54 52 54 H12 Q8 54 8 50 Z" fill="#f1f5f9" stroke={DEFAULT_STROKE} strokeWidth="1.8" strokeLinejoin="round" />
          <rect x="15" y="36" width="24" height="11" rx="2" fill="#1e293b" stroke={DEFAULT_STROKE} strokeWidth="1" />
          <text x="27" y="44" textAnchor="middle" fontSize="6.8" fontWeight="700" fill="#4ade80" fontFamily="monospace">0.00 g</text>
          <circle cx="46" cy="41.5" r="3.4" fill="#1677c8" stroke={DEFAULT_STROKE} strokeWidth="1" />
        </>
      )

    case 'beam':
      return (
        <>
          <rect x="16" y="47" width="32" height="7" rx="2" fill={METAL} stroke={DEFAULT_STROKE} strokeWidth="1.6" />
          <rect x="29.5" y="19" width="5" height="29" fill={METAL_LIGHT} stroke={DEFAULT_STROKE} strokeWidth="1.5" />
          <line x1="10" y1="20" x2="54" y2="20" stroke={DEFAULT_STROKE} strokeWidth="3.2" strokeLinecap="round" />
          <line x1="14" y1="20" x2="14" y2="33" stroke={METAL} strokeWidth="1.4" />
          <line x1="50" y1="20" x2="50" y2="33" stroke={METAL} strokeWidth="1.4" />
          <path d="M7 33 H21 Q20 38 14 38 Q8 38 7 33 Z" fill={METAL_LIGHT} stroke={DEFAULT_STROKE} strokeWidth="1.5" />
          <path d="M43 33 H57 Q56 38 50 38 Q44 38 43 33 Z" fill={METAL_LIGHT} stroke={DEFAULT_STROKE} strokeWidth="1.5" />
          <path d="M32 10 L35 20 H29 Z" fill="#d94a38" stroke={DEFAULT_STROKE} strokeWidth="1" />
        </>
      )

    case 'jar':
      return (
        <>
          <rect x="15" y="8" width="34" height="4.2" rx="1.4" fill={GLASS_DEEP} stroke={DEFAULT_STROKE} strokeWidth="1.5" />
          <path d="M18 12.5 H46 V50 Q46 54 42 54 H22 Q18 54 18 50 Z" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.8" strokeLinejoin="round" />
          <ellipse cx="32" cy="34" rx="10" ry="14" fill="#99f6e4" opacity="0.34" />
          <rect x="21.5" y="17" width="3" height="32" rx="1.5" fill={SPECULAR} opacity="0.82" />
        </>
      )

    case 'water':
      return (
        <>
          <path d="M8 22 H56 V48 Q56 52 52 52 H12 Q8 52 8 48 Z" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.8" strokeLinejoin="round" />
          <rect x="9.5" y="30" width="45" height="20.5" fill={LIQUID} opacity="0.54" />
          <ellipse cx="32" cy="22" rx="24" ry="3.5" fill={GLASS_DEEP} stroke={DEFAULT_STROKE} strokeWidth="1.6" />
          <rect x="13" y="27" width="3" height="21" rx="1.5" fill={SPECULAR} opacity="0.78" />
        </>
      )

    case 'kipp':
      return (
        <>
          {/* Upper globe */}
          <circle cx="32" cy="14" r="9.5" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.7" />
          {/* Middle reaction bulb */}
          <ellipse cx="32" cy="31.5" rx="13" ry="9" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.7" />
          <ellipse cx="32" cy="34" rx="9" ry="3.5" fill="#94a3b8" opacity="0.55" />
          {/* Side gas valve */}
          <line x1="45" y1="31.5" x2="54" y2="31.5" stroke={DEFAULT_STROKE} strokeWidth="2.8" strokeLinecap="round" />
          <rect x="49" y="27.5" width="3" height="8" rx="1" fill="#2b84d2" stroke={DEFAULT_STROKE} strokeWidth="1" />
          {/* Lower base bulb */}
          <path d="M23 40 H41 Q47 45 43 52 Q40 55 32 55 Q24 55 21 52 Q17 45 23 40 Z" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.7" />
          <path d="M20.5 47 Q32 49 43.5 47 Q42 54 32 54 Q22 54 20.5 47 Z" fill={LIQUID} opacity="0.52" />
          {/* Long inner stem */}
          <line x1="32" y1="22" x2="32" y2="48" stroke={DEFAULT_STROKE} strokeWidth="2" opacity="0.65" />
        </>
      )

    case 'gasWash':
      return (
        <>
          <rect x="19" y="16" width="26" height="36" rx="6" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.8" />
          <rect x="20.5" y="34" width="23" height="16.5" rx="4" fill={LIQUID} opacity="0.52" />
          <rect x="24" y="11" width="16" height="6" rx="1.6" fill={RUBBER} stroke={DEFAULT_STROKE} strokeWidth="1.3" />
          <path d="M28 45 V7 H17" fill="none" stroke={DEFAULT_STROKE} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M36 24 V7 H47" fill="none" stroke={DEFAULT_STROKE} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="22" y="21" width="2.4" height="25" rx="1.2" fill={SPECULAR} opacity="0.82" />
        </>
      )

    case 'gasBag':
      return (
        <>
          <path d="M18 14 Q32 8 46 14 Q52 32 46 49 Q32 54 18 49 Q12 32 18 14 Z" fill="#f0fdfa" stroke={DEFAULT_STROKE} strokeWidth="1.8" />
          <ellipse cx="32" cy="31" rx="12" ry="15" fill="#99f6e4" opacity="0.45" />
          <path d="M26 12 V6 M38 12 V6" stroke={DEFAULT_STROKE} strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="26" cy="6" r="2" fill="#2b84d2" />
          <circle cx="38" cy="6" r="2" fill="#2b84d2" />
        </>
      )

    case 'condenser':
      return (
        <>
          <rect x="11" y="23" width="42" height="18" rx="6" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.7" />
          <line x1="5" y1="32" x2="59" y2="32" stroke={DEFAULT_STROKE} strokeWidth="4.2" strokeLinecap="round" opacity="0.32" />
          <line x1="5" y1="32" x2="59" y2="32" stroke={SPECULAR} strokeWidth="2" strokeLinecap="round" />
          <path d="M19 41 V50 M45 23 V14" stroke={DEFAULT_STROKE} strokeWidth="2.8" strokeLinecap="round" />
          <path d="M19 48 V52 M45 16 V12" stroke="#0ea5e9" strokeWidth="1.8" strokeLinecap="round" />
          <rect x="14" y="26" width="35" height="3" rx="1.5" fill={SPECULAR} opacity="0.72" />
        </>
      )

    case 'ammeter':
    case 'voltmeter': {
      const symbol = key === 'ammeter' ? 'A' : 'V'
      const accent = key === 'ammeter' ? '#2563eb' : '#d94a38'
      return (
        <>
          <rect x="9" y="13" width="46" height="40" rx="5" fill="#f8fafc" stroke={DEFAULT_STROKE} strokeWidth="1.8" />
          <path d="M16 32 A16 16 0 0 1 48 32 Z" fill={SPECULAR} stroke={DEFAULT_STROKE} strokeWidth="1.3" />
          <line x1="32" y1="32" x2="41" y2="21" stroke={accent} strokeWidth="2" strokeLinecap="round" />
          <text x="32" y="42" textAnchor="middle" fontSize="11" fontWeight="800" fill={accent}>{symbol}</text>
          <circle cx="19" cy="48" r="3.2" fill="#1e293b" />
          <circle cx="45" cy="48" r="3.2" fill={accent} />
        </>
      )
    }

    case 'saltBridge':
      return (
        <>
          <path d="M14 50 V22 Q14 10 32 10 Q50 10 50 22 V50" fill="none" stroke={DEFAULT_STROKE} strokeWidth="8.5" strokeLinecap="round" />
          <path d="M14 50 V22 Q14 10 32 10 Q50 10 50 22 V50" fill="none" stroke={GLASS_FILL} strokeWidth="5.2" strokeLinecap="round" />
          <path d="M14 48 V22 Q14 10 32 10 Q50 10 50 22 V48" fill="none" stroke="#99f6e4" strokeWidth="2.8" strokeLinecap="round" opacity="0.65" />
          <rect x="10.5" y="45" width="7" height="5" rx="1.5" fill="#f8fafc" stroke={DEFAULT_STROKE} strokeWidth="1.1" />
          <rect x="46.5" y="45" width="7" height="5" rx="1.5" fill="#f8fafc" stroke={DEFAULT_STROKE} strokeWidth="1.1" />
        </>
      )

    case 'electro':
      return (
        <>
          <rect x="12" y="10" width="40" height="22" rx="4" fill="#e2e8f0" stroke={DEFAULT_STROKE} strokeWidth="1.8" />
          <rect x="18" y="16" width="28" height="10" rx="2" fill="#1e293b" />
          <text x="32" y="23.5" textAnchor="middle" fontSize="6.5" fontWeight="700" fill="#fbbf24" fontFamily="monospace">6.0 V</text>
          <path d="M21 32 V50" stroke="#d94a38" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M43 32 V50" stroke="#1e293b" strokeWidth="3.2" strokeLinecap="round" />
          <rect x="19" y="44" width="4" height="10" rx="1" fill="#f59e0b" />
          <rect x="41" y="44" width="4" height="10" rx="1" fill="#64748b" />
        </>
      )

    case 'rod':
      return (
        <>
          <line x1="16" y1="50" x2="48" y2="10" stroke={DEFAULT_STROKE} strokeWidth="6.4" strokeLinecap="round" />
          <line x1="16" y1="50" x2="48" y2="10" stroke={GLASS_FILL} strokeWidth="3.8" strokeLinecap="round" />
          <line x1="19" y1="44" x2="44" y2="13" stroke={SPECULAR} strokeWidth="1.4" strokeLinecap="round" opacity="0.9" />
        </>
      )

    case 'thermo':
      return (
        <>
          <rect x="28" y="6" width="8" height="39" rx="4" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.7" />
          <circle cx="32" cy="48" r="7.5" fill="#e11d48" stroke={DEFAULT_STROKE} strokeWidth="1.7" />
          <rect x="30.5" y="19" width="3" height="27" rx="1.5" fill="#e11d48" />
          <GradTicks x={32} y1={11} y2={37} count={6} width={3.6} />
          <rect x="29.4" y="10" width="1.4" height="28" rx="0.7" fill={SPECULAR} opacity="0.82" />
        </>
      )

    case 'meter':
      return (
        <>
          <rect x="14" y="8" width="26" height="44" rx="5" fill="#f1f5f9" stroke={DEFAULT_STROKE} strokeWidth="1.8" />
          <rect x="18" y="13" width="18" height="13" rx="2" fill="#0f172a" />
          <text x="27" y="22.5" textAnchor="middle" fontSize="8" fontWeight="700" fill="#38bdf8" fontFamily="monospace">pH</text>
          <circle cx="27" cy="36" r="4" fill="#1677c8" />
          <path d="M40 24 Q52 24 52 38 V52" fill="none" stroke={DEFAULT_STROKE} strokeWidth="2.4" strokeLinecap="round" />
          <rect x="50" y="45" width="4" height="10" rx="1.5" fill={METAL_DARK} />
        </>
      )

    case 'bottle':
      return (
        <>
          <path d="M27 5 H37 L36 12 H28 Z" fill={GLASS_DEEP} stroke={DEFAULT_STROKE} strokeWidth="1.4" />
          <path d="M24 12 H40 L41 17 Q47 20 47 27 V49 Q47 53 43 53 H21 Q17 53 17 49 V27 Q17 20 23 17 Z" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M18.5 34 Q32 36 45.5 34 V49 Q45.5 51.6 42.5 51.6 H21.5 Q18.5 51.6 18.5 49 Z" fill={LIQUID} opacity="0.56" />
          <rect x="20" y="28" width="24" height="13" rx="2" fill="#fffdf6" stroke="#c5d1dc" strokeWidth="1" />
          <line x1="23" y1="32.5" x2="41" y2="32.5" stroke={DEFAULT_STROKE} strokeWidth="1.2" opacity="0.7" />
          <line x1="25" y1="36.5" x2="39" y2="36.5" stroke={TICK} strokeWidth="1" opacity="0.6" />
          <rect x="19.5" y="24" width="2.6" height="23" rx="1.3" fill={SPECULAR} opacity="0.82" />
        </>
      )

    case 'wide':
      return (
        <>
          <path d="M22 6 H42 L40 13 H24 Z" fill={GLASS_DEEP} stroke={DEFAULT_STROKE} strokeWidth="1.5" />
          <path d="M19 13 H45 Q49 16 49 22 V49 Q49 53 45 53 H19 Q15 53 15 49 V22 Q15 16 19 13 Z" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M16.5 41 Q26 35 32 38 Q39 34 47.5 40 V49 Q47.5 51.6 44.5 51.6 H19.5 Q16.5 51.6 16.5 49 Z" fill="#f3e8d2" stroke="#c4b292" strokeWidth="0.9" />
          <rect x="18.5" y="24" width="27" height="12" rx="2" fill="#fffdf6" stroke="#c5d1dc" strokeWidth="1" />
          <rect x="17.5" y="20" width="2.8" height="26" rx="1.4" fill={SPECULAR} opacity="0.78" />
        </>
      )

    case 'amber':
      return (
        <>
          <path d="M27 5 H37 L36 12 H28 Z" fill={AMBER_DARK} stroke="#4a2608" strokeWidth="1.4" />
          <path d="M24 12 H40 L41 17 Q47 20 47 27 V49 Q47 53 43 53 H21 Q17 53 17 49 V27 Q17 20 23 17 Z" fill={AMBER} stroke="#4a2608" strokeWidth="1.8" strokeLinejoin="round" />
          <rect x="20" y="28" width="24" height="13" rx="2" fill="#fffdf6" stroke="#8f5d2a" strokeWidth="1" />
          <line x1="23" y1="32.5" x2="41" y2="32.5" stroke="#5b3410" strokeWidth="1.2" opacity="0.7" />
          <line x1="25" y1="36.5" x2="39" y2="36.5" stroke="#7c4a1d" strokeWidth="1" opacity="0.6" />
          <rect x="19.5" y="24" width="2.6" height="23" rx="1.3" fill={SPECULAR} opacity="0.4" />
        </>
      )

    case 'mortar':
      return (
        <>
          <path d="M37 26 L51 9 L55 12 L40 29 Z" fill={CERAMIC} stroke={DEFAULT_STROKE} strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M10 26 H54 Q52 46 39 50 V53 H25 V50 Q12 46 10 26 Z" fill={CERAMIC} stroke={DEFAULT_STROKE} strokeWidth="1.8" strokeLinejoin="round" />
          <ellipse cx="32" cy="26" rx="22" ry="4" fill="#e5ddd0" stroke={DEFAULT_STROKE} strokeWidth="1.5" />
        </>
      )

    case 'evap':
      return (
        <>
          <path d="M8 28 Q32 54 56 28 Q45 36 32 36 Q19 36 8 28 Z" fill={CERAMIC} stroke={DEFAULT_STROKE} strokeWidth="1.8" strokeLinejoin="round" />
          <ellipse cx="32" cy="28" rx="24" ry="6" fill="#faf7f2" stroke={DEFAULT_STROKE} strokeWidth="1.6" />
          <ellipse cx="32" cy="29.5" rx="17" ry="3.2" fill={LIQUID} opacity="0.46" />
        </>
      )

    case 'crucible':
      return (
        <>
          <path d="M22 14 L32 9 L42 14 Z" fill={CERAMIC} stroke={DEFAULT_STROKE} strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M19 18 H45 L41 48 Q40 52 32 52 Q24 52 23 48 Z" fill={CERAMIC} stroke={DEFAULT_STROKE} strokeWidth="1.8" strokeLinejoin="round" />
          <ellipse cx="32" cy="18" rx="13" ry="2.8" fill="#e8e0d3" stroke={DEFAULT_STROKE} strokeWidth="1.4" />
        </>
      )

    case 'syringe':
      return (
        <>
          <line x1="32" y1="6" x2="32" y2="17" stroke={METAL} strokeWidth="2.8" strokeLinecap="round" />
          <rect x="24" y="5" width="16" height="3.2" rx="1.4" fill={METAL_LIGHT} stroke={DEFAULT_STROKE} strokeWidth="1.3" />
          <rect x="24" y="17" width="16" height="27" rx="2" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.7" />
          <rect x="25.5" y="25" width="13" height="17" fill={LIQUID} opacity="0.52" />
          <rect x="25.5" y="21" width="13" height="4" rx="1" fill={RUBBER} />
          <line x1="32" y1="44" x2="32" y2="56" stroke={DEFAULT_STROKE} strokeWidth="2.2" strokeLinecap="round" />
          <GradTicks x={26} y1={28} y2={41} count={4} width={6} />
        </>
      )

    case 'cobaltGlass':
      return (
        <>
          <rect x="12" y="14" width="40" height="36" rx="4" fill="#2563eb" fillOpacity="0.72" stroke="#1e3a8a" strokeWidth="1.9" />
          <path d="M16 20 L28 18 L18 42 Z" fill={SPECULAR} opacity="0.34" />
          <rect x="15" y="17" width="34" height="30" rx="2.5" fill="none" stroke="#93c5fd" strokeWidth="1" opacity="0.7" />
        </>
      )

    case 'rack':
      return (
        <>
          <rect x="10" y="45" width="44" height="5" rx="1.6" fill={WOOD} stroke={WOOD_DARK} strokeWidth="1.4" />
          <rect x="12" y="24" width="40" height="4" rx="1.4" fill={WOOD} stroke={WOOD_DARK} strokeWidth="1.4" />
          <rect x="12" y="24" width="4" height="23" fill={WOOD} stroke={WOOD_DARK} strokeWidth="1.3" />
          <rect x="48" y="24" width="4" height="23" fill={WOOD} stroke={WOOD_DARK} strokeWidth="1.3" />
          {[22, 32, 42].map((cx) => (
            <g key={cx}>
              <path d={`M${cx - 3} 10 H${cx + 3} V41 A3 3 0 0 1 ${cx - 3} 41 Z`} fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.4" />
            </g>
          ))}
        </>
      )

    case 'wash':
      return (
        <>
          <path d="M36 16 Q49 12 52 20 L48 24" fill="none" stroke={DEFAULT_STROKE} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="26" y="12" width="12" height="7" rx="1.6" fill="#2b84d2" stroke={DEFAULT_STROKE} strokeWidth="1.4" />
          <path d="M21 19 H43 V49 Q43 53 39 53 H25 Q21 53 21 49 Z" fill="#f1f5f9" stroke={DEFAULT_STROKE} strokeWidth="1.8" />
          <rect x="22.5" y="31" width="19" height="20" rx="2" fill={LIQUID} opacity="0.52" />
        </>
      )

    case 'paper':
      return (
        <>
          <path d="M12 18 H52 L32 48 Z" fill="#faf7f0" stroke={DEFAULT_STROKE} strokeWidth="1.7" strokeLinejoin="round" />
          <ellipse cx="32" cy="18" rx="20" ry="5" fill="#fffdf8" stroke={DEFAULT_STROKE} strokeWidth="1.6" />
          <line x1="32" y1="23" x2="32" y2="48" stroke="#94a3b8" strokeWidth="1.2" strokeDasharray="3 2" />
        </>
      )

    case 'suction':
      return (
        <>
          <path d="M37 22 H53 V26 H39" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M25 9 H37 V22 L49 48 Q50.5 53 45.5 53 H16.5 Q11.5 53 13 48 L25 22 Z" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M27 14 L25.5 23 L17.5 44" fill="none" stroke={SPECULAR} strokeWidth="2.5" strokeLinecap="round" opacity="0.82" />
        </>
      )

    default:
      // Crisp category-tailored glassware/instrument fallback so NO card is ever blank or faint
      return renderCategoryFallback(category)
  }
}

function renderCategoryFallback(category: ApparatusCategory) {
  switch (category) {
    case 'heating':
      return (
        <>
          <path d="M32 8 Q41 19 36 29 Q32 33 28 29 Q23 19 32 8 Z" fill="#f59e0b" stroke="#b45309" strokeWidth="1.4" />
          <rect x="18" y="34" width="28" height="16" rx="4" fill={METAL_LIGHT} stroke={DEFAULT_STROKE} strokeWidth="1.7" />
        </>
      )
    case 'measuring':
      return (
        <>
          <rect x="18" y="10" width="28" height="42" rx="4" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.8" />
          <GradTicks x={25} y1={18} y2={44} count={6} width={12} />
        </>
      )
    case 'support':
      return (
        <>
          <rect x="14" y="46" width="36" height="6" rx="2" fill={METAL} stroke={DEFAULT_STROKE} strokeWidth="1.5" />
          <rect x="29" y="10" width="6" height="36" rx="2" fill={METAL_LIGHT} stroke={DEFAULT_STROKE} strokeWidth="1.5" />
          <rect x="20" y="21" width="24" height="6" rx="2" fill={METAL_DARK} stroke={DEFAULT_STROKE} strokeWidth="1.3" />
        </>
      )
    case 'separation':
      return (
        <>
          <path d="M14 14 H50 L35 36 V52 H29 V36 Z" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.8" strokeLinejoin="round" />
          <ellipse cx="32" cy="14" rx="18" ry="3.4" fill={GLASS_DEEP} stroke={DEFAULT_STROKE} strokeWidth="1.5" />
        </>
      )
    case 'gas':
      return (
        <>
          <path d="M18 16 H46 V48 Q46 52 42 52 H22 Q18 52 18 48 Z" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.8" />
          <path d="M26 16 V9 H48" fill="none" stroke={DEFAULT_STROKE} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <ellipse cx="32" cy="35" rx="9" ry="11" fill="#99f6e4" opacity="0.48" />
        </>
      )
    case 'connection':
      return (
        <>
          <path d="M10 42 C10 14, 54 14, 54 42" fill="none" stroke={DEFAULT_STROKE} strokeWidth="4.6" strokeLinecap="round" />
          <path d="M10 42 C10 14, 54 14, 54 42" fill="none" stroke={GLASS_FILL} strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="10" cy="42" r="3.4" fill={RUBBER} stroke={DEFAULT_STROKE} strokeWidth="1.2" />
          <circle cx="54" cy="42" r="3.4" fill={RUBBER} stroke={DEFAULT_STROKE} strokeWidth="1.2" />
        </>
      )
    case 'testing':
      return (
        <>
          <rect x="22" y="8" width="20" height="44" rx="3" fill="#fffdf7" stroke={DEFAULT_STROKE} strokeWidth="1.7" />
          <rect x="24" y="31" width="16" height="19" rx="1.5" fill="#f43f5e" opacity="0.7" />
          <circle cx="32" cy="18" r="3.5" fill="#38bdf8" opacity="0.7" />
        </>
      )
    case 'transfer':
      return (
        <>
          <path d="M14 48 L48 14" stroke={DEFAULT_STROKE} strokeWidth="6" strokeLinecap="round" />
          <path d="M14 48 L48 14" stroke={METAL_LIGHT} strokeWidth="3" strokeLinecap="round" />
          <ellipse cx="14" cy="48" rx="6" ry="3.5" transform="rotate(-45 14 48)" fill={METAL_LIGHT} stroke={DEFAULT_STROKE} strokeWidth="1.4" />
        </>
      )
    default:
      return (
        <>
          <path d="M18 14 H46 V48 Q46 52 42 52 H22 Q18 52 18 48 Z" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.8" />
          <ellipse cx="32" cy="14" rx="14" ry="2.8" fill={GLASS_DEEP} stroke={DEFAULT_STROKE} strokeWidth="1.5" />
          <rect x="21" y="19" width="2.8" height="27" rx="1.4" fill={SPECULAR} opacity="0.82" />
        </>
      )
  }
}

export function ApparatusArtworkSvg({
  apparatusKey,
  category,
  size = 62,
}: {
  apparatusKey: string
  category: ApparatusCategory
  size?: number
}) {
  return (
    <svg
      className="v2-nbAppSvg"
      viewBox="0 0 64 60"
      width={size}
      height={Math.round(size * 0.94)}
      aria-hidden="true"
    >
      {renderApparatusPaths(apparatusKey, category)}
    </svg>
  )
}

/** Composite NB quick-assembly kit preview artwork for the "套组" tab. */
export function KitPreviewSvg({ kitId }: { kitId: string }) {
  switch (kitId) {
    case 'titration':
      return (
        <svg className="v2-nbKitSvg" viewBox="0 0 96 68" aria-hidden="true">
          {/* Iron stand */}
          <rect x="14" y="57" width="38" height="5" rx="1.5" fill={METAL} stroke={DEFAULT_STROKE} strokeWidth="1.3" />
          <rect x="20" y="7" width="3.5" height="51" fill={METAL_LIGHT} stroke={DEFAULT_STROKE} strokeWidth="1.2" />
          {/* Clamp */}
          <rect x="23" y="21" width="18" height="3.2" fill={METAL_DARK} />
          {/* Buret */}
          <rect x="40" y="6" width="5.5" height="29" rx="1" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.4" />
          <rect x="41" y="13" width="3.5" height="21" fill="#7cc6f7" opacity="0.65" />
          <rect x="37" y="33" width="11.5" height="3" rx="1" fill="#2b84d2" />
          {/* Drop */}
          <circle cx="42.7" cy="40" r="1.6" fill="#2b84d2" />
          {/* Conical flask with pink phenolphthalein tint */}
          <path d="M39 42 H46.5 L53 56 Q53.5 58 51 58 H34.5 Q32 58 32.5 56 Z" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.4" strokeLinejoin="round" />
          <path d="M34.5 51 Q42.7 52.5 51 51 L52.5 56 Q52.8 57.2 50.6 57.2 H34.9 Q32.7 57.2 33 56 Z" fill="#f472b6" opacity="0.65" />
          {/* pH probe chip */}
          <rect x="64" y="18" width="22" height="16" rx="3" fill="#0f172a" stroke={DEFAULT_STROKE} strokeWidth="1.2" />
          <text x="75" y="29" textAnchor="middle" fontSize="8" fontWeight="700" fill="#38bdf8" fontFamily="monospace">pH</text>
          <path d="M64 26 Q55 26 52 44" fill="none" stroke="#0ea5e9" strokeWidth="1.4" strokeDasharray="2.5 2" />
        </svg>
      )

    case 'heating':
      return (
        <svg className="v2-nbKitSvg" viewBox="0 0 96 68" aria-hidden="true">
          {/* Tripod */}
          <line x1="34" y1="30" x2="26" y2="60" stroke={METAL_DARK} strokeWidth="2.8" strokeLinecap="round" />
          <line x1="62" y1="30" x2="70" y2="60" stroke={METAL_DARK} strokeWidth="2.8" strokeLinecap="round" />
          {/* Wire gauze */}
          <rect x="29" y="27" width="38" height="4" rx="1" fill="#cbd5e1" stroke={DEFAULT_STROKE} strokeWidth="1.3" />
          {/* Beaker */}
          <path d="M36 9 H60 V26 Q60 27 58 27 H38 Q36 27 36 26 Z" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.5" />
          <rect x="37.2" y="16" width="21.6" height="10" fill={LIQUID} opacity="0.58" />
          {/* Alcohol lamp */}
          <path d="M48 33 Q52 38 50 42 Q48 44 46 42 Q44 38 48 33 Z" fill="#f59e0b" />
          <path d="M41 44 H55 Q60 47 58 58 H38 Q36 47 41 44 Z" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.5" />
          <rect x="39" y="51" width="18" height="6" rx="1.5" fill="#93c5fd" opacity="0.6" />
        </svg>
      )

    case 'gas-gen':
      return (
        <svg className="v2-nbKitSvg" viewBox="0 0 96 68" aria-hidden="true">
          {/* Kipp generator */}
          <circle cx="28" cy="14" r="7.5" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.4" />
          <ellipse cx="28" cy="29" rx="10" ry="7" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.4" />
          <path d="M21 36 H35 Q39 45 36 56 H20 Q17 45 21 36 Z" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.4" />
          <rect x="20" y="45" width="16" height="9" rx="2" fill={LIQUID} opacity="0.55" />
          {/* Gas tube */}
          <path d="M38 29 H52 Q59 29 59 36 V26 Q59 18 68 18 V32" fill="none" stroke={DEFAULT_STROKE} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M38 29 H52 Q59 29 59 36 V26 Q59 18 68 18 V32" fill="none" stroke="#99f6e4" strokeWidth="1.1" strokeLinecap="round" />
          {/* Gas jar */}
          <rect x="58" y="25" width="22" height="33" rx="2" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.5" />
          <ellipse cx="69" cy="43" rx="7" ry="9" fill="#99f6e4" opacity="0.48" />
          <rect x="56" y="22.5" width="26" height="3" rx="1" fill={GLASS_DEEP} stroke={DEFAULT_STROKE} strokeWidth="1.1" />
        </svg>
      )

    case 'extraction':
      return (
        <svg className="v2-nbKitSvg" viewBox="0 0 96 68" aria-hidden="true">
          <rect x="14" y="57" width="40" height="5" rx="1.5" fill={METAL} stroke={DEFAULT_STROKE} strokeWidth="1.3" />
          <rect x="21" y="7" width="3.5" height="51" fill={METAL_LIGHT} stroke={DEFAULT_STROKE} strokeWidth="1.2" />
          <rect x="24" y="28" width="20" height="3" fill={METAL_DARK} />
          {/* Separatory funnel with 2 layers */}
          <path d="M45 7 H51 V11 Q62 15 58 24 L50 36 H46 L38 24 Q34 15 45 11 Z" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.4" />
          <path d="M39 22 Q48 24 57 22 L54 27 Q48 29 42 27 Z" fill="#f59e0b" opacity="0.58" />
          <path d="M42 27 Q48 29 54 27 L50 35 H46 Z" fill="#9333ea" opacity="0.72" />
          <rect x="44" y="38" width="8" height="3" rx="1" fill="#2b84d2" />
          {/* Receiving beaker */}
          <path d="M39 45 H57 V58 Q57 60 55 60 H41 Q39 60 39 58 Z" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.4" />
        </svg>
      )

    case 'filtration':
    default:
      return (
        <svg className="v2-nbKitSvg" viewBox="0 0 96 68" aria-hidden="true">
          <rect x="14" y="57" width="40" height="5" rx="1.5" fill={METAL} stroke={DEFAULT_STROKE} strokeWidth="1.3" />
          <rect x="21" y="7" width="3.5" height="51" fill={METAL_LIGHT} stroke={DEFAULT_STROKE} strokeWidth="1.2" />
          <rect x="24" y="28" width="21" height="3" fill={METAL_DARK} />
          {/* Funnel + white filter paper */}
          <path d="M36 17 H62 L51 34 V46 H47 V34 Z" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.4" />
          <path d="M39 19 H59 L49 32 Z" fill="#fffdf8" stroke="#94a3b8" strokeWidth="1.1" />
          {/* Glass rod guiding liquid */}
          <line x1="65" y1="6" x2="46" y2="25" stroke={DEFAULT_STROKE} strokeWidth="2.8" strokeLinecap="round" />
          <line x1="65" y1="6" x2="46" y2="25" stroke={SPECULAR} strokeWidth="1.1" strokeLinecap="round" />
          {/* Receiving beaker */}
          <path d="M39 42 H59 V58 Q59 60 57 60 H41 Q39 60 39 58 Z" fill={GLASS_FILL} stroke={DEFAULT_STROKE} strokeWidth="1.4" />
          <rect x="40.5" y="50" width="17" height="8" fill={LIQUID} opacity="0.52" />
        </svg>
      )
  }
}
