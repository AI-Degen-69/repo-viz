# Remote HEAD callout placement

## Problem

The `Remote HEAD` card is currently positioned with its right edge at the default-branch head. Its rectangle extends across the timeline, hiding the head point and the line beneath it. The “You are here” marker can point at the same head, which makes the two ideas compete for the same space.

## Goal

Show the full `Remote HEAD` details without covering the timeline, commit point, or nearby branch and pull-request labels. Keep the relationship between the card and its timeline point obvious.

## Selected design

- Center the card horizontally over the default-branch head point.
- Center the card horizontally over the head point. Anchor its bottom edge 46 canvas units above the spine and use bottom anchoring so the spacing stays correct if the card text height changes.
- Draw a short vertical leader from the center of the card's bottom edge to 12 canvas units above the head point.
- Keep “You are here” below its current point. When the current viewing position is the default-branch head, it remains below the same timeline point; selecting another item continues to move that marker to the selected item.
- Keep the card text and behavior unchanged.
- Treat the card's rectangle as reserved space. Reflow any nearby branch, pull-request, or local-checkout labels that would otherwise overlap it; keep each marker connected to its data point.
- Reserve at least 140 canvas units to the right of the head point so the centered card is not clipped.
- Keep placement in the canvas coordinate system so panning and zooming continue to affect the callout and its leader with the timeline.

## Approaches considered

1. **Centered card with reserved space — selected.** Matches the requested layout and preserves an exact visual link to the head point. Nearby labels may need to move.
2. **Nearest empty position with a bent leader.** Avoids collisions, but the card can drift away from the head and lose the requested centered alignment.
3. **Compact card in a fixed canvas corner.** Uses less plot space, but is no longer directly above its point.

## Boundaries

This change only adjusts the `Remote HEAD` presentation and the layout space needed to keep it clear. It does not change commit data, selection behavior, or the meaning of “You are here”.

## Acceptance checks

- The card is centered over the default-branch head point and ends above the spine.
- The card's bottom is 46 canvas units above the spine; the leader ends 12 units above the head point without covering it.
- The card's horizontal center matches the head point, with enough right-side canvas width to keep the full card visible.
- The “You are here” marker remains visible below the default head, and still follows a selected branch, pull request, or commit.
- The card does not overlap branch, pull-request, or local-checkout labels in the sample and dense layouts.
- The card remains inside the canvas at normal zoom and after fit, zoom, and pan actions.
- Existing card text and selection behavior remain unchanged.

## Validation

Add focused layout coverage for the reserved card area and collision cases in `tests/topology.test.ts`. Check the rendered sample and dense layouts in the running app at normal and fit zoom, and confirm the leader and “You are here” marker remain clear.

## Relevant areas

- `src/components/topology-canvas.tsx`
- `src/lib/topology.ts`
- `tests/topology.test.ts`
