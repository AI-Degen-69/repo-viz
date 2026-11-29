# Ctrl+wheel Map Zoom Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make ordinary wheel gestures scroll the page and use Ctrl+wheel to zoom the topology without changing its readable initial view.

**Architecture:** Extract the Ctrl+wheel decision and cursor-anchored zoom calculation into a small typed helper so it can be tested without a browser DOM. The topology canvas will call the helper from its existing non-passive wheel listener, and the existing overlay instruction will describe the new gesture.

**Tech Stack:** React 19, TypeScript, Bun test.

## Global Constraints

- Use Ctrl+wheel for map zoom while allowing ordinary wheel gestures to scroll the page.
- Keep the existing readable-timeline opening view for tall maps.
- Anchor Ctrl+wheel zoom under the pointer, preserving the existing zoom calculation and zoom limits.
- Prevent the browser's Ctrl+wheel behavior only while the pointer is over the map and the map handles the gesture.
- Keep the opening view, fit/reset controls, and their current behavior unchanged.

---

### Task 1: Handle Ctrl+wheel zoom and preserve page scrolling

**Files:**
- Create: `src/lib/topology-wheel.ts`
- Modify: `src/components/topology-canvas.tsx`
- Test: `tests/topology.test.ts`

**Interfaces:**
- `handleTopologyWheel` consumes a wheel event, viewport rectangle, current `{ x, y, k }` view, zoom clamp function, view-update callback, and page-scroll callback. For ordinary wheel events it prevents the clipped viewport's default action and forwards the wheel event to page scrolling without changing the map view; for Ctrl+wheel it prevents browser zoom, computes the cursor-anchored view, applies it, and returns `true`.
- The topology canvas supplies its existing `clampZoom` function and applies handled wheel views without animation.

- [ ] **Step 1: Add failing tests for wheel handling and the on-canvas instruction**

Add these imports and tests to `tests/topology.test.ts`:

```ts
import { handleTopologyWheel } from '../src/lib/topology-wheel'

test('ordinary wheel scrolls the page without changing the topology view', () => {
  let prevented = false
  const views: Array<{ x: number; y: number; k: number }> = []
  const pageDeltas: Array<{ x: number; y: number }> = []
  const handled = handleTopologyWheel(
    {
      ctrlKey: false,
      clientX: 60,
      clientY: 70,
      deltaX: 0,
      deltaY: 100,
      deltaMode: 0,
      preventDefault: () => {
        prevented = true
      },
    },
    { left: 10, top: 20 },
    { x: 10, y: 20, k: 1 },
    (zoom) => Math.min(2.6, Math.max(0.06, zoom)),
    (view) => views.push(view),
    (event) => pageDeltas.push({ x: event.deltaX, y: event.deltaY }),
  )

  expect(handled).toBe(false)
  expect(prevented).toBe(true)
  expect(pageDeltas).toEqual([{ x: 0, y: 100 }])
  expect(views).toHaveLength(0)
})

test('Ctrl+wheel zooms around the pointer and prevents the browser default', () => {
  let prevented = false
  const views: Array<{ x: number; y: number; k: number }> = []
  const handled = handleTopologyWheel(
    {
      ctrlKey: true,
      clientX: 60,
      clientY: 70,
      deltaX: 0,
      deltaY: -100,
      deltaMode: 0,
      preventDefault: () => {
        prevented = true
      },
    },
    { left: 10, top: 20 },
    { x: 10, y: 20, k: 1 },
    (zoom) => Math.min(2.6, Math.max(0.06, zoom)),
    (view) => views.push(view),
    () => {},
  )

  expect(handled).toBe(true)
  expect(prevented).toBe(true)
  expect(views).toHaveLength(1)
  expect(views[0]?.k).toBeCloseTo(Math.exp(0.16))
  expect(views[0]?.x).toBeCloseTo(50 - 40 * Math.exp(0.16))
  expect(views[0]?.y).toBeCloseTo(50 - 30 * Math.exp(0.16))
})

test('Ctrl+wheel respects the map zoom limit', () => {
  const views: Array<{ x: number; y: number; k: number }> = []
  handleTopologyWheel(
    {
      ctrlKey: true,
      clientX: 0,
      clientY: 0,
      deltaX: 0,
      deltaY: -1000,
      deltaMode: 0,
      preventDefault: () => {},
    },
    { left: 0, top: 0 },
    { x: 0, y: 0, k: 2.5 },
    (zoom) => Math.min(2.6, Math.max(0.06, zoom)),
    (view) => views.push(view),
    () => {},
  )

  expect(views[0]?.k).toBe(2.6)
})
```

Add a rendering assertion for `Ctrl + scroll to zoom` to a topology canvas
render test.

- [ ] **Step 2: Run the focused tests and verify the new tests fail**

Run: `bun test tests/topology.test.ts`

Expected: FAIL because `handleTopologyWheel` does not yet accept or invoke the page-scroll callback and the updated instruction does not exist yet.

- [ ] **Step 3: Implement the wheel helper**

Create `src/lib/topology-wheel.ts`:

```ts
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
```

- [ ] **Step 4: Connect the canvas and update its instruction**

In `src/components/topology-canvas.tsx`, import `handleTopologyWheel` and
replace the current wheel handler's unconditional zoom body with:

```ts
const onWheel = (event: WheelEvent) => {
  handleTopologyWheel(
    event,
    element.getBoundingClientRect(),
    viewRef.current,
    clampZoom,
    (next) => applyView(next, false),
    (wheelEvent) => {
      const multiplier =
        wheelEvent.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? 16
          : wheelEvent.deltaMode === WheelEvent.DOM_DELTA_PAGE
            ? window.innerHeight
            : 1
      window.scrollBy({
        left: wheelEvent.deltaX * multiplier,
        top: wheelEvent.deltaY * multiplier,
        behavior: 'instant',
      })
    },
  )
}
```

Keep the listener registered with `{ passive: false }` so Ctrl+wheel can call
`preventDefault()`. The ordinary-wheel callback prevents the clipped viewport
from swallowing the gesture and forwards normalized wheel deltas to the page.
Change the overlay text from `Scroll to zoom` to `Ctrl + scroll to zoom`. Do
not change `resetView`, `fitAll`, or their effect.

- [ ] **Step 5: Run the focused test suite**

Run: `bun test tests/topology.test.ts`

Expected: PASS, including ordinary page scrolling, Ctrl+wheel cursor anchoring
and zoom limits, browser-default prevention, and the updated instruction.

- [ ] **Step 6: Run typecheck and production build**

Run: `bun run typecheck`

Expected: PASS with no TypeScript errors.

Run: `bun run build`

Expected: PASS and produce the application build.

- [ ] **Step 7: Verify wheel behavior in the browser**

With the app running, place the pointer over the topology and use an ordinary
wheel gesture. Confirm that the page scrolls and the topology zoom stays
unchanged. Repeat with Ctrl+wheel and confirm that the topology zooms around
the pointer while the browser zoom stays unchanged. Use the wheel outside the
topology and confirm that normal browser behavior remains unchanged. Reload a
tall topology and confirm that it still opens at the readable timeline view.
