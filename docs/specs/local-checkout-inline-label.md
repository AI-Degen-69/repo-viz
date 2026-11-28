# Local checkout inline label

## Problem

The local checkout marker for a non-default branch is rendered separately
below its branch node. It repeats the branch name and can look disconnected
from the branch it describes.

## Goal

Make a branch-specific local checkout read as part of its branch label, while
keeping checkout status clear and preserving the distinction between the local
checkout, Remote HEAD, and the current viewing position.

## Selected design

- Show a compact `LOCAL CHECKOUT` badge directly beside the branch name in the
  same label block, anchored to the branch node.
- Do not repeat the branch name in the checkout badge or render a separate
  marker for that same branch checkout.
- If the available width is too small, allow the badge to wrap within the same
  label block, aligned with the branch name rather than centered under the node.
- Preserve useful checkout details such as dirty-file and multiple-worktree
  counts in the branch label's secondary metadata. Do not duplicate details
  already shown there.
- Integrate only non-default checkouts that map to visible branch nodes.
  Keep the default-branch and detached-checkout markers in their current
  positions.
- Keep `YOU ARE HERE`, Remote HEAD, branch selection, and topology data
  unchanged.
- Account for the badge and any wrapped content in label sizing so it remains
  visible and does not overlap adjacent branch labels or leave the canvas.

## Approaches considered

1. **Inline badge — selected.** Strongest visual association and no repeated
   branch name. Long labels may need to wrap.
2. **Grouped subline.** Keeps the badge within the branch label block, but uses
   more vertical space and does not match the selected inline treatment.
3. **Separate marker below the branch.** Preserves current placement, but
   continues to look detached and repeats the branch name.

## Acceptance checks

- A branch with a local checkout shows one branch name and an adjacent
  `LOCAL CHECKOUT` badge.
- The badge is visually part of the branch label and remains associated with
  the branch node when it wraps.
- Branch-specific checkout metadata remains available without duplicate
  branch names or redundant status.
- Default-branch and detached-checkout markers retain their existing
  positions; non-default checkouts without a visible branch node are not
  changed.
- `YOU ARE HERE` and Remote HEAD remain unchanged.
- The label remains readable at narrow widths and does not overlap nearby
  branch labels.
- Existing snapshot parsing and branch-selection behavior remain unchanged.

## Validation

- Add focused coverage for associating branch checkout data with the rendered
  branch label and retaining fallback checkout markers.
- Run the relevant tests, typecheck, and production build.
- Inspect the provided local snapshot in the browser at normal and fit zoom;
  verify the badge stays with the branch label and does not collide with nearby
  labels.

## Relevant areas

- `src/components/topology-canvas.tsx`
- `src/lib/topology.ts`
- `tests/topology.test.ts`
