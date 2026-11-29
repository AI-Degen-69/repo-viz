type TopologyView = { x: number; y: number; k: number }
type TopologyWheelEvent = Pick<
  WheelEvent,
  'ctrlKey' | 'clientX' | 'clientY' | 'deltaX' | 'deltaY' | 'deltaMode' | 'preventDefault'
>
type ViewportRect = Pick<DOMRect, 'left' | 'top'>

export function handleTopologyWheel(
  event: TopologyWheelEvent,
  rect: ViewportRect,
  current: TopologyView,
  clampZoom: (zoom: number) => number,
  applyView: (view: TopologyView) => void,
  scrollPage: (event: TopologyWheelEvent) => void,
): boolean {
  if (!event.ctrlKey) {
    event.preventDefault()
    scrollPage(event)
    return false
  }

  event.preventDefault()
  const sx = event.clientX - rect.left
  const sy = event.clientY - rect.top
  const k = clampZoom(current.k * Math.exp(-event.deltaY * 0.0016))
  const px = (sx - current.x) / current.k
  const py = (sy - current.y) / current.k
  applyView({ k, x: sx - px * k, y: sy - py * k })
  return true
}
