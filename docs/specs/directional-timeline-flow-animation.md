# Directional Timeline Flow Animation

## Problem

The topology shows the repository timeline, branches, and open pull requests,
but static connectors do not make the direction of change clear. The map only
loads open pull requests today, so it cannot distinguish an open review from a
completed merge.

## Goal

Use restrained directional motion to show history moving forward, branches
leaving the timeline, and merged pull requests returning to it. Let users stop
all motion in the topology canvas, remember their choice, and always honor the
operating system's reduced-motion preference.

## Design

### Flow direction

- The main timeline flows left to right, from older commits to newer commits.
- A branch connector flows outward from its known timeline point toward the
  branch head, using that branch's existing identity color.
- A merged pull-request connector flows from its badge toward its actual merge
  commit on the timeline.
- Open pull-request connectors remain static. Their direction and status must
  not imply that they have merged.
- Approximate branch paths remain static. A merged pull request whose merge
  commit is missing from the displayed history also remains static and is not
  assigned an estimated position. Show a concise note when recent merged pull
  requests cannot be placed.
- When motion is off, keep the map, node styles, and static directional cues
  visible.

### Motion control

- Add one accessible motion toggle to the topology canvas controls.
- Motion is on by default. Persist the user's choice across visits in browser
  storage.
- The toggle controls directional flow, selection halos, and animated camera
  focus within the topology canvas. It does not control decorative motion
  outside the canvas.
- `prefers-reduced-motion: reduce` takes precedence over the stored preference
  and disables topology motion.
- Use a low-key, continuous flow treatment with no flashing. Keep it limited to
  currently drawn branch paths and placed merged pull requests.

### Data and rendering

- Keep the existing open pull-request collection and behavior unchanged.
- Fetch closed pull requests separately, retain up to 20 recent merged requests
  from the bounded closed-request read, and include each merge timestamp and
  merge commit SHA.
- Fetch the latest 40 default-branch commits so merged requests can be anchored
  to their actual merge commit when it is in the displayed timeline.
- Render a merged-request badge beside its matching timeline commit and draw a
  connector into that commit. Do not include merged requests in open-request
  counts.
- If merged-request data cannot be read, keep the rest of the map available
  and surface a partial-data notice. Do not silently present missing history
  as complete.

## Approaches considered

1. **Continuous directional flow — selected.** The timeline, exact branch
   paths, and placed merged-PR connectors communicate direction at a glance.
   The global canvas toggle, stored preference, and reduced-motion override
   keep the motion optional.
2. **One-time path reveal.** Draw each path once when the map loads. This is
   calmer, but does not keep the direction legible while exploring the map.
3. **Static arrows only.** This avoids motion entirely, but provides less
   immediate feedback about the flow the user asked to visualize.

## Acceptance checks

- Timeline motion travels left-to-right.
- Exact branch connectors travel from the timeline toward their branch heads
  in the branch's identity color.
- A merged pull request with a merge commit in the displayed history has a
  connector that travels toward that commit.
- Open pull requests do not animate.
- Approximate branch paths and merged requests without a visible merge commit
  do not animate or use guessed positions.
- The motion toggle is keyboard accessible, clearly labeled, and works without
  hiding or changing the topology data.
- The toggle pauses flow, selection halos, and animated camera focus, and its
  choice persists across page visits.
- Reduced-motion preference disables canvas motion regardless of the stored
  toggle value.
- A failed merged-history read leaves the rest of the repository map usable
  and shows a notice.
- Existing branch colors, open-PR counts, selection details, and checkout
  markers remain unchanged.

## Validation

- Test conversion of closed PR data and filtering/capping of merged requests.
- Test that open and merged PR collections remain distinct.
- Test exact and unavailable merge-commit anchors and branch exactness.
- Test static versus animated classes for timeline, branch, open-PR, and merged
  PR paths, including the user toggle and reduced-motion preference.
- Run the full test suite, typecheck, and production build.
- Verify in a browser that flow direction is clear, the toggle stops all
  topology motion, preferences persist, and reduced motion disables animation.

## Relevant areas

- `src/worker/index.ts`
- `src/lib/repo.ts`
- `src/lib/topology.ts`
- `src/components/topology-canvas.tsx`
- `src/styles.css`
- `tests/`
