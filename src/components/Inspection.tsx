import type { Effect } from '../model/phenomena'

export function Inspection({
  effect,
  width,
  height,
  serial,
}: {
  effect: Effect
  width: number
  height: number
  serial: number
}) {
  const { visual, color, intensity } = effect
  const size = Math.min(158, Math.max(76, width + 50))
  const air = visual === 'smell' || visual === 'breath'
  const splint = visual?.startsWith('splint-')
  const lamp = visual === 'lamp-flare' || visual === 'lamp-out'
  return (
    <svg
      key={serial}
      className={`inspectionAnim ${visual}`}
      data-animation={visual}
      aria-hidden="true"
      width={size}
      height={size}
      style={{ bottom: height - size * (air ? 0.42 : 0.76) }}
      viewBox="0 0 120 120"
    >
      {visual === 'strip' && (
        <g className="testDip">
          <rect x="54" y="5" width="12" height="77" rx="3" fill="#fff9e5" stroke="#526c84" strokeWidth="2" />
          <rect className="testPatch" x="55" y="63" width="10" height="18" rx="2" fill={color} />
          <path d="M40 81h10m19 0h10" stroke="#62bbfa" strokeWidth="2" className="testPatch" />
        </g>
      )}
      {visual === 'flame' && (
        <g className="observedFlame" style={{ color }}>
          <path d="M60 89C27 82 49 54 61 27C63 48 89 65 80 79Q75 89 60 89Z" fill="currentColor" />
          <path d="M60 88Q47 81 63 64Q78 81 60 88Z" fill="#fff4b3" />
        </g>
      )}
      {lamp && (
        <g>
          {visual === 'lamp-flare' ? (
            <g className="testSparks" fill={color}>
              <path d="M60 90Q43 82 62 54Q62 70 72 78Q73 88 60 90Z" />
              <path d="M44 67l-7-9m38 9 8-8m-21-9 2-10" fill="none" stroke={color} strokeWidth="3" />
            </g>
          ) : (
            <path
              className="testSmoke"
              d="M60 85Q82 69 61 60Q42 50 63 35"
              fill="none"
              stroke="#8297ad"
              strokeWidth="4"
            />
          )}
        </g>
      )}
      {splint && (
        <g className="testDip">
          <path d="M24 22L62 81" stroke="#98704c" strokeWidth="6" strokeLinecap="round" />
          <circle cx="62" cy="81" r="3.4" fill={visual === 'splint-out' ? '#48525f' : '#f17f3f'} />
          {visual === 'splint-out' ? (
            <path
              className="testSmoke"
              d="M62 79Q79 67 64 58Q47 49 64 37"
              fill="none"
              stroke="#8297ad"
              strokeWidth="3.5"
            />
          ) : (
            <g className="testSparks" fill={color}>
              <path d="M62 81Q43 75 59 49Q62 63 70 68Q75 77 62 81Z" />
              <path d="M62 79Q55 75 62 66Q68 75 62 79Z" fill="#fff3b7" />
            </g>
          )}
        </g>
      )}
      {air && (
        <g className="testAir">
          <g className="testFace" fill="#f3f8ff" stroke="#45678d" strokeWidth="2" strokeLinejoin="round">
            <path d="M9 19Q31 16 37 35L39 41L45 47L39 52L39 62Q38 70 26 68L24 80H8" />
            <path
              d={visual === 'breath' ? 'M35 57q6 -4 7 1q-2 5 -7 0M30 40h4' : 'M30 40h4M32 61q4 2 7 0'}
              fill="none"
            />
          </g>
          <g
            className={`testAirLines ${visual}`}
            fill="none"
            stroke={color}
            strokeWidth="3.5"
            strokeLinecap="round"
          >
            <path d={visual === 'breath' ? 'M43 56Q75 50 87 67T105 91' : 'M108 83Q102 57 85 50T47 47'} />
            <path d={visual === 'breath' ? 'M47 67Q73 63 90 83' : 'M110 72Q94 46 55 39'} />
          </g>
          {visual === 'smell' && intensity === 1 && (
            <g className="testSparks" stroke={color} strokeWidth="2.5" strokeLinecap="round">
              <path d="M48 29l7 -7m-2 12l11 -2M51 19l2 -9" />
            </g>
          )}
        </g>
      )}
      {visual === 'thermo' && (
        <g className="testDip">
          <rect x="54" y="13" width="12" height="65" rx="6" fill="#f7fcff" stroke="#587c9e" strokeWidth="2" />
          <path d="M57 28h4m-4 12h4m-4 12h4" stroke="#91a9bf" />
          <path
            className="testMercury"
            stroke={color}
            strokeWidth="4.5"
            d={`M60 78V${76 - 56 * (intensity ?? 0.5)}`}
          />
          <circle cx="60" cy="77" r="7" fill={color} />
        </g>
      )}
      {visual === 'weigh' && (
        <g className="testScale" stroke="#446f9f" strokeWidth="2.5" fill="#d7eeff">
          <path d="M31 78h58l10 18H21ZM25 59h70v8H25z" />
          <path d="M45 84h30v7H45z" fill={color} />
        </g>
      )}
    </svg>
  )
}
