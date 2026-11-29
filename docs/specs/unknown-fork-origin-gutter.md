# Unknown fork origin gutter

## Problem

Branches whose fork point is not present in the fetched default-branch commits are assigned synthetic X positions along the timeline. Their dashed paths and approximate labels disclose uncertainty, but the evenly distributed attachment points still make the map look like a real, fan-shaped branch history.

## Goal

Show branches with unknown fork points without suggesting where, or from which shared commit, they originated.

## Selected design

- Keep branches with a fetched default-branch commit as their fork point attached to that exact commit on the timeline.
- Move branches without an exact fork point into a separate, non-temporal gutter to the right of the commit timeline and outside the Remote HEAD card's reserved area.
- Do not assign an unknown branch a synthetic fork coordinate on the timeline.
- Give each unknown branch its own `?` origin marker and dashed connector to its branch card in the gutter. Do not join these connectors to a shared trunk or node.
- Label the group “Fork point unknown” so it cannot be mistaken for timeline history.
- Keep the existing activity-based order within the gutter, along with branch selection, pull-request links, and progressive disclosure behavior. Keep each branch's pull-request markers associated with its gutter entry.
- Make the gutter fit within the map bounds and keep it visible at the initial fit view.

## Approaches considered

1. **Separate unknown-origin gutter — selected.** Removes fabricated timeline positions and clearly separates unknown branches while keeping their relationships to branch cards and pull requests visible.
2. **Labeled approximate band on the timeline.** Requires less layout change, but still suggests a temporal location.
3. **No connector.** Avoids false ancestry, but weakens the visual relationship between a branch and its unknown origin.

## Boundaries

This change only alters the presentation and layout of branches whose fork point is unknown. It does not add GitHub API requests, change branch or pull-request data, infer merge bases, or alter exact branch placement.

## Acceptance checks

- An exact branch still connects to its matching default-branch commit with a solid path.
- An unknown branch has no synthetic fork coordinate on the timeline and no connector from the default-branch spine.
- Each unknown branch has an independent unknown-origin marker and dashed connector; unknown branches do not appear to share an ancestor.
- The gutter is visibly labeled “Fork point unknown”.
- Unknown branch cards remain selectable, retain their labels and pull-request links, and do not overlap the Remote HEAD card or other map content.
- Collapsed and expanded layouts handle unknown branches, including dense repositories, without clipping the gutter or labels.
- Initial fit keeps the timeline and unknown-origin gutter visible.

## Validation

Add focused layout and render tests for exact versus unknown origins, independent gutter markers, branch selection geometry, and collapsed/expanded layouts. Run the topology tests, typecheck, and production build. Check the sample and dense repository maps at the initial fit view.

## Relevant areas

- `src/lib/topology.ts`
- `src/components/topology-canvas.tsx`
- `tests/topology.test.ts`
