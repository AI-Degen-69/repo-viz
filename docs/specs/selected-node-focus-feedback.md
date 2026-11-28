# Selected node focus and feedback

## Problem

The floating `YOU ARE HERE` marker adds a separate label over the topology,
including a commit identifier, even when the selected item and its detail
panel already identify the current focus. In addition, selecting a commit
opens its details without centering the canvas on that commit.

## Goal

Remove the floating marker and make selection itself communicate focus:
center the selected item, briefly highlight it, and keep its detail panel open.

## Design

- Remove the `HereMarker` label and its selection-following position. Do not
  replace it with another floating location label.
- Route commit selection through the existing shared selection handler so
  commits, branches, and pull requests all focus the selected target with the
  existing animated camera movement and open the detail panel.
- Give a newly selected commit, branch, or pull request a brief one-shot halo
  in its identity/status color. Keep its normal selected appearance after the
  halo ends. Do not make the animation continuous.
- Respect `prefers-reduced-motion` using the existing global reduced-motion
  styling.
- Keep Escape dismissal, selection detail content, branch/pull focus behavior,
  hover behavior, and the initial camera position unchanged.
- Update explanatory footer text so it no longer describes the removed
  `YOU ARE HERE` marker. Keep the distinction between Remote HEAD and local
  checkout clear.

## Approaches considered

1. **Remove marker and pulse the selected item — selected.** Uses existing
   selection and camera focus, fixes commit focus, and gives a brief visual
   confirmation without a redundant label.
2. **Remove marker and use a persistent highlight only.** Simpler and more
   restrained, but provides less immediate feedback that the selection has
   changed.
3. **Keep a compact pin and remove only the identifier.** Retains a separate
   marker the user found unhelpful, so it does not match the selected mockup.

## Acceptance checks

- No floating `YOU ARE HERE` marker or commit identifier appears on the
  topology.
- Selecting a commit centers it with the existing animated camera movement,
  highlights it, and displays its detail panel.
- Selecting a branch or pull request continues to focus it and display its
  details.
- A newly selected commit, branch, or pull request receives a one-shot halo
  and retains its normal selected style afterward.
- The animation does not run continuously and is suppressed by the existing
  reduced-motion preference.
- Escape, panel close, reset, and selection dismissal continue to work.
- Footer text no longer implies that a separate `YOU ARE HERE` marker exists.

## Validation

- Extend topology rendering tests to check that the floating marker is absent
  and detail/selection labels remain.
- Verify the commit selection handler uses the shared focus path.
- Run the relevant tests, typecheck, and production build.
- Inspect selected commit, branch, and pull-request states, including reduced
  motion, in the browser.

## Relevant areas

- `src/components/topology-canvas.tsx`
- `src/styles.css`
- `tests/topology.test.ts`
