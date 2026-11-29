# Ctrl+wheel map zoom

## Problem

The topology canvas currently zooms on every mouse-wheel gesture and prevents
the browser's default wheel behavior while the pointer is over the map. This
blocks normal page scrolling through the map and makes zoom easy to trigger by
accident.

## Goal

Use Ctrl+wheel for map zoom while allowing ordinary wheel gestures to scroll
the page. Keep the existing readable-timeline opening view for tall maps.

## Design

- Handle wheel gestures only when Ctrl is pressed.
- Anchor Ctrl+wheel zoom under the pointer, preserving the existing zoom
  calculation and zoom limits.
- Prevent the browser's Ctrl+wheel behavior only while the pointer is over the
  map and the map handles the gesture.
- Route ordinary wheel deltas to page scrolling without changing the map view.
  The map's clipped viewport can consume the browser's default wheel action,
  so prevent that action and forward the deltas to page scrolling.
- Keep the opening view, fit/reset controls, and their current behavior
  unchanged. In particular, retain the readable timeline view when fitting a
  tall topology on initial load.
- Update the on-canvas instruction to say “Ctrl + scroll to zoom.”

## Approaches considered

1. **Ctrl+wheel zooms the map — selected.** Preserves cursor-anchored zoom,
   enables normal page scrolling over the map, and avoids browser zoom when
   Ctrl+wheel is used over the map.
2. **Ctrl+wheel zooms the browser.** Leaves map zoom to the buttons, but does
   not provide the requested wheel-based map zoom.

## Acceptance checks

- Ordinary wheel over the topology scrolls the page and does not change map
  zoom.
- Ctrl+wheel over the topology zooms around the pointer and prevents browser
  zoom for that gesture.
- Wheel gestures outside the topology retain normal browser behavior.
- The initial view for tall maps remains readable and centered on the timeline.
- The on-canvas instruction identifies Ctrl+wheel as the zoom gesture.

## Validation

- Add focused coverage for ordinary wheel and Ctrl+wheel handling.
- Run the relevant tests, typecheck, and production build.
- Verify map scrolling and Ctrl+wheel zoom in the browser.

## Relevant areas

- `src/components/topology-canvas.tsx`
- `tests/topology.test.ts`
