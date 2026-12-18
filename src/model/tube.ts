export type TubePoint = { x: number; y: number }
export type TubeSocket = TubePoint & { id: number; radius: number }

export function tubeTip(start: TubePoint, aim: TubePoint, length: number): TubePoint {
  const distance = Math.hypot(aim.x - start.x, aim.y - start.y)
  return distance > 0
    ? {
        x: start.x + ((aim.x - start.x) * length) / distance,
        y: start.y + ((aim.y - start.y) * length) / distance,
      }
    : { x: start.x + length, y: start.y }
}

/** Find the first opening crossed by the extending tip, even if a pointer move skips over it. */
export function tubeContact(start: TubePoint, tip: TubePoint, sockets: readonly TubeSocket[]) {
  const dx = tip.x - start.x,
    dy = tip.y - start.y,
    distance = Math.hypot(dx, dy)
  if (!distance) return
  let nearest: TubeSocket | undefined,
    first = Infinity
  for (const socket of sockets) {
    const x = socket.x - start.x,
      y = socket.y - start.y,
      along = (x * dx + y * dy) / distance,
      across = Math.abs(x * dy - y * dx) / distance
    if (across > socket.radius) continue
    const reach = Math.sqrt(socket.radius ** 2 - across ** 2)
    const entry = Math.max(0, along - reach)
    if (along + reach >= 0 && entry <= distance && entry < first) {
      first = entry
      nearest = socket
    }
  }
  return nearest
}
