# Selected Node Focus and Feedback Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the floating YOU ARE HERE marker with focus on the selected node, keep the details panel open, and add a brief selection pulse.

**Architecture:** Remove `HereMarker` from the topology and send commit clicks through the existing `select` handler, which already opens the detail panel and animates the camera for branches and pull requests. Add a reusable one-shot CSS halo to selected nodes, only pulse a branch when that branch itself is selected, and rely on the existing reduced-motion rule.

**Tech Stack:** React, TypeScript, Tailwind CSS 4, Bun test, Vite.

## Global Constraints

- Do not replace the removed marker with another floating location label.
- Commits, branches, and pull requests focus the selected target with the existing animated camera movement and open the detail panel.
- A newly selected commit, branch, or pull request gets a brief one-shot halo in its identity/status color.
- Keep its normal selected appearance after the halo ends. Do not make the animation continuous.
- Respect `prefers-reduced-motion` using the existing global reduced-motion styling.
- Keep Escape dismissal, selection detail content, branch/pull focus behavior, hover behavior, and the initial camera position unchanged.

---

## File structure

- Modify `src/components/topology-canvas.tsx` to remove the floating marker, route commit clicks through shared focus, add the branch pulse condition, and update footer copy.
- Modify `src/styles.css` to define the short, one-shot selection halo.
- Modify `tests/topology.test.ts` to assert the obsolete floating marker is absent while checkout/detail labels remain.

### Task 1: Remove the floating marker and focus commits

**Files:**
- Modify: `src/components/topology-canvas.tsx`
- Modify: `tests/topology.test.ts`

**Interfaces:**
- Consume: existing `select(next: TopologySelection | null)` handler, which sets selection, clears the tooltip, and calls `centerOn`.
- Preserve: `DetailPanel`, `TopologySelection`, Escape handling, and current branch/PR selection behavior.

- [ ] **Step 1: Add a failing marker-removal assertion to the existing rendered checkout test**

In `tests/topology.test.ts`, add this assertion to `renders a branch checkout inline and keeps default and detached checkout markers`:

```ts
expect(markup).not.toContain('You are here')
```

- [ ] **Step 2: Run the focused test and confirm it fails on the current marker**

Run: `bun test tests/topology.test.ts`

Expected: FAIL because the rendered canvas currently contains the `You are here` label.

- [ ] **Step 3: Remove `HereMarker` and route commit selection through `select`**

In the commit map in `src/components/topology-canvas.tsx`, use:

```tsx
onSelect={() => select({ kind: 'commit', sha: commit.sha })}
```

Remove the `HereMarker` render call, the `HereMarker` component, and the `hereLabel` value used only by that component. Update the footer copy so the non-local message says `Selection shows what you are viewing, not your local checkout.` and the local message refers to the `selected position` rather than `viewing position`.

- [ ] **Step 4: Run the focused topology tests**

Run: `bun test tests/topology.test.ts`

Expected: PASS; no floating marker is rendered and checkout labels remain.

- [ ] **Step 5: Commit the marker removal and commit focus**

```powershell
git add src/components/topology-canvas.tsx tests/topology.test.ts
git commit -m "fix: focus commits when selected" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

### Task 2: Animate the selected node

**Files:**
- Modify: `src/styles.css`
- Modify: `src/components/topology-canvas.tsx`

**Interfaces:**
- Produces: `.selection-halo`, a one-shot `box-shadow` animation used by the commit dot, branch dot, and selected pull-request marker.
- Consumes: the existing `selected` props for commits and pull requests; a direct-selection flag for branches, separate from the existing branch relationship highlight.

- [ ] **Step 1: Add the one-shot selection animation**

Add to `src/styles.css`:

```css
@keyframes selection-halo {
  from {
    box-shadow: 0 0 0 0 currentColor;
  }
  to {
    box-shadow: 0 0 0 9px transparent;
  }
}

.selection-halo {
  animation: selection-halo 620ms ease-out;
}
```

The existing `@media (prefers-reduced-motion: reduce)` rule already reduces animation duration and keeps it to one iteration.

- [ ] **Step 2: Apply the class to selected node marks**

In `CommitNode`, add `selected && 'selection-halo'` to the inner dot's class list and set its `color` to the existing selected marker tone (`var(--color-brand)` for the head commit, otherwise `var(--color-brand-2)`).

In `BranchNode`, accept a `pulseSelected: boolean` prop, set the branch dot's `color` to its branch identity color, and add `pulseSelected && 'selection-halo'` to that dot. At the call site pass:

```tsx
pulseSelected={selection?.kind === 'branch' && selection.name === branch.name}
```

Keep the existing `selected={highlightedBranch === branch.name}` relationship highlight; a pull request selection must not pulse its source branch as if the branch itself were selected.

In `PullMarker`, add `selected && 'selection-halo'` to the button class list. Keep the existing selected fills, borders, and text.

- [ ] **Step 3: Run typecheck and focused tests**

Run: `bun run typecheck; bun test tests/topology.test.ts`

Expected: both commands pass; branch, commit, and PR selected styles remain type-safe.

- [ ] **Step 4: Commit the pulse treatment**

```powershell
git add src/styles.css src/components/topology-canvas.tsx
git commit -m "feat: pulse selected topology nodes" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

### Task 3: Verify selection behavior and regressions

**Files:**
- Verify: `src/components/topology-canvas.tsx`
- Verify: `src/styles.css`
- Verify: `tests/topology.test.ts`

- [ ] **Step 1: Run the full test suite**

Run: `bun test`

Expected: PASS for all tests, including the marker-removal and checkout rendering coverage.

- [ ] **Step 2: Run typecheck**

Run: `bun run typecheck`

Expected: exit code 0.

- [ ] **Step 3: Run the production build**

Run: `bun run build`

Expected: exit code 0 and the client and Worker outputs are generated.

- [ ] **Step 4: Verify selection in the browser**

With the app open and a repository map loaded, click a commit, a branch, and a pull-request marker. For each, confirm the camera moves to the target, the side panel shows the matching details, and the target pulses once without a floating `YOU ARE HERE` label. Confirm branch focus continues to emphasize its path. Enable reduced motion and repeat a selection; the camera and details must work without a visible halo animation. Press Escape and close the panel to confirm selection still clears.

## Spec coverage self-review

- Remove marker and its label: Task 1.
- Focus commits through shared selection and keep the details panel: Task 1.
- Preserve branch and pull focus behavior: Tasks 1-3.
- Add one-shot, identity/status-colored selection feedback: Task 2.
- Avoid pulsing a branch merely because its pull request is selected: Task 2.
- Preserve reduced-motion, Escape, close, reset, hover, and initial camera behavior: Tasks 2-3.
- Update footer wording and run automated/browser verification: Tasks 1 and 3.
