# Unknown Fork Origin Gutter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Display branches with unknown fork points in a clearly labeled, non-temporal gutter instead of assigning them fabricated positions on the default-branch timeline.

**Architecture:** Keep exact fork points attached to their fetched default-branch commits. Represent unknown fork coordinates as `null`, place those branch cards in a separate gutter beyond the commit range and Remote HEAD card, and draw a separate dashed connector with an individual `?` marker for each branch. Preserve branch selection, activity ordering, pull-request associations, and progressive disclosure.

**Tech Stack:** TypeScript, React, SVG, Tailwind CSS, Bun tests, Vite.

## Global Constraints

- Do not add GitHub API requests, change branch or pull-request data, infer merge bases, or alter exact branch placement.
- Do not assign an unknown branch a synthetic fork coordinate on the timeline.
- Give each unknown branch its own `?` origin marker and dashed connector; do not join these connectors to a shared trunk or node.
- Keep the existing activity-based order, branch selection, pull-request links, and progressive disclosure behavior.
- Keep the gutter inside map bounds and visible at the initial fit view.

---

### Task 1: Model and lay out unknown origins

**Files:**
- Modify: `src/lib/topology.ts`
- Modify: `src/components/topology-canvas.tsx`
- Test: `tests/topology.test.ts`

**Interfaces:**
- Consumes: `RepoModel` branch heads, fetched commits, and the existing `layoutTopology(repo, options)` API.
- Produces: `TopologyBranchNode.forkX: number | null` and `TopologyBranchNode.unknownOriginX: number | null`. Exact branches set `forkX` to their matched commit X and `unknownOriginX` to `null`. Unknown branches set `forkX` to `null`, use `unknownOriginX` beyond the timeline head and Remote HEAD card, and place their branch card at `unknownOriginX + 52`.

- [ ] **Step 1: Add a failing layout test**

Add `REMOTE_HEAD_CARD_WIDTH` to the existing import from `../src/lib/topology`, then add this test after the exact-versus-approximate test:

```ts
test('unknown fork points use independent gutter rows, not timeline coordinates', () => {
  const layout = layoutTopology(
    repo([
      branch('main', 'a'.repeat(40)),
      branch('release/exact', 'b'.repeat(40)),
      branch('feature/unknown-a', 'x'.repeat(40)),
      branch('feature/unknown-b', 'y'.repeat(40)),
    ]),
  )
  const exact = layout.branches.find((item) => item.name === 'release/exact')
  const unknownA = layout.branches.find((item) => item.name === 'feature/unknown-a')
  const unknownB = layout.branches.find((item) => item.name === 'feature/unknown-b')
  const exactCommit = layout.commits.find((item) => item.sha === 'b'.repeat(40))
  const edgeA = layout.branchEdges.find((item) => item.branch === 'feature/unknown-a')
  const edgeB = layout.branchEdges.find((item) => item.branch === 'feature/unknown-b')

  expect(exact?.forkX).toBe(exactCommit?.x)
  expect(exact?.unknownOriginX).toBeNull()
  expect(unknownA?.forkX).toBeNull()
  expect(unknownB?.forkX).toBeNull()
  expect(unknownA?.unknownOriginX).toBeGreaterThan(layout.head.x + REMOTE_HEAD_CARD_WIDTH / 2)
  expect(unknownB?.unknownOriginX).toBe(unknownA?.unknownOriginX)
  expect(unknownA?.y).not.toBe(unknownB?.y)
  expect(edgeA?.d).toBe(`M ${unknownA?.unknownOriginX} ${unknownA?.y} L ${unknownA?.headX} ${unknownA?.y}`)
  expect(edgeB?.d).toBe(`M ${unknownB?.unknownOriginX} ${unknownB?.y} L ${unknownB?.headX} ${unknownB?.y}`)
  expect(edgeA?.dashed).toBe(true)
  expect(edgeB?.dashed).toBe(true)
  expect(layout.width).toBeGreaterThan((unknownA?.headX ?? 0) + 150)
})
```

- [ ] **Step 2: Run the focused test and confirm it fails**

Run: `bun test tests/topology.test.ts`

Expected: the new test fails because unknown branches currently have a numeric synthetic `forkX` and no `unknownOriginX`.

- [ ] **Step 3: Add explicit unknown-origin geometry**

In `src/lib/topology.ts`, change the module comment to say unknown branches are shown in a separate gutter, change these fields in `TopologyBranchNode`, and rename the `assignBranchPlacements` parameter `headX` to `timelineHeadX`:

```ts
forkX: number | null
unknownOriginX: number | null

type BranchPlacement = {
  branch: RepoModel['branches'][number]
  forkX: number | null
  unknownOriginX: number | null
  headX: number
  side: -1 | 1
  lane: number
}
```

In `assignBranchPlacements`, replace synthetic fork interpolation with this exact-versus-unknown placement:

```ts
const match = branch.sha ? commitBySha.get(branch.sha) : undefined
const forkX = match?.x ?? null
const unknownOriginX = match ? null : timelineHeadX + REMOTE_HEAD_CARD_WIDTH / 2 + 32
const branchHeadX = match
  ? Math.max(match.x + BRANCH_RUN, startX + 150)
  : (unknownOriginX ?? timelineHeadX) + 52
```

Return `{ branch, forkX, unknownOriginX, headX: branchHeadX, side, lane }`; keep the existing lane assignment unchanged. When mapping placements to `TopologyBranchNode`, copy both `forkX` and `unknownOriginX`; keep `exact` based on whether the branch SHA matched a fetched commit. Use two path builders so an unknown connector never starts on the spine:

```ts
function unknownBranchPath(originX: number, laneY: number, headX: number): string {
  return `M ${originX} ${laneY} L ${headX} ${laneY}`
}

function branchEdgePath(branch: TopologyBranchNode, spineY: number): string {
  if (branch.forkX !== null) {
    return branchPath(branch.forkX, spineY, branch.y, branch.headX)
  }
  if (branch.unknownOriginX === null) {
    throw new Error(`Missing unknown origin for ${branch.name}`)
  }
  return unknownBranchPath(branch.unknownOriginX, branch.y, branch.headX)
}

const branchEdges: TopologyBranchEdge[] = branches.map((branch) => ({
  id: `branch-edge:${branch.name}`,
  d: branchEdgePath(branch, spineY),
  dashed: !branch.exact,
  branch: branch.name,
}))
```

Keep the existing label-width calculation and ensure `farthest` accounts for every `headX`, so the gutter and branch labels are included in `layout.width`.

In `src/components/topology-canvas.tsx`, add and use this helper at both branch-focus call sites so nullable timeline forks do not break selection:

```ts
function branchFocusX(branch: TopologyBranchNode): number {
  const originX = branch.forkX ?? branch.unknownOriginX ?? branch.headX
  return (originX + branch.headX) / 2
}
```

- [ ] **Step 4: Run the topology tests and typecheck**

Run: `bun test tests/topology.test.ts`

Expected: all topology tests pass.

Run: `bun run typecheck`

Expected: both TypeScript checks pass. Resolve all nullable `forkX` errors in this task before proceeding.

- [ ] **Step 5: Commit the layout increment**

```powershell
git add -- src/lib/topology.ts src/components/topology-canvas.tsx tests/topology.test.ts
git diff --cached --check
git commit -m "feat: place unknown forks in a separate gutter" -m "Avoid assigning unknown branch origins to fabricated timeline positions." -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

### Task 2: Render the gutter and preserve branch interactions

**Files:**
- Modify: `src/components/topology-canvas.tsx`
- Test: `tests/topology.test.ts`

**Interfaces:**
- Consumes: exact and unknown branch geometry from Task 1.
- Produces: a visible “Fork point unknown” gutter label, independent `?` markers and dashed connectors, and branch focus behavior that works for nullable `forkX`.

- [ ] **Step 1: Add a failing render test**

Add this focused render test:

```ts
test('renders unknown branches in a labeled gutter without changing exact connectors', () => {
  const markup = renderToStaticMarkup(
    createElement(TopologyCanvas, {
      repo: repo([
        branch('main', 'a'.repeat(40)),
        branch('feature/exact', 'b'.repeat(40)),
        branch('feature/unknown', 'x'.repeat(40)),
      ]),
      live: false,
      fetchedAt: null,
    }),
  )
  const pathFor = (name: string) =>
    markup.match(new RegExp(`<path\\b(?=[^>]*data-flow="branch:${name}")[^>]*>`))?.[0]

  expect(markup).toContain('Fork point unknown')
  expect(markup).toContain('data-unknown-origin="feature/unknown"')
  expect(pathFor('feature/unknown')).toContain('stroke-dasharray="3 7"')
  expect(pathFor('feature/exact')).not.toContain('stroke-dasharray')
})
```

The test file already imports `TopologyCanvas` and `createElement`; do not add duplicate imports.

- [ ] **Step 2: Run the focused test and confirm it fails**

Run: `bun test tests/topology.test.ts`

Expected: the new assertions fail because the component does not yet render an unknown-origin gutter or marker.

- [ ] **Step 3: Render unknown branches in the gutter**

In `src/components/topology-canvas.tsx`, derive the first row's heading position and render one accessible marker per unknown branch:

```tsx
const unknownBranches = layout.branches.filter(
  (branch): branch is TopologyBranchNode & { unknownOriginX: number } =>
    !branch.exact && branch.unknownOriginX !== null,
)
const unknownGutterX = unknownBranches[0]?.unknownOriginX ?? 0
const unknownGutterTop =
  unknownBranches.length > 0 ? Math.min(...unknownBranches.map((branch) => branch.y)) - 36 : layout.spineY

{layout.counts.approximate > 0 ? (
  <div
    className="pointer-events-none absolute z-10 text-micro text-faint"
    style={{ left: unknownGutterX, top: unknownGutterTop }}
  >
    Fork point unknown
  </div>
) : null}
{unknownBranches.map((branch) => (
    <span
      key={`unknown-origin:${branch.name}`}
      data-unknown-origin={branch.name}
      role="img"
      aria-label={`Fork point unknown for ${branch.name}`}
      className="absolute z-20 grid size-5 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-line-strong bg-surface text-micro text-faint"
      style={{ left: branch.unknownOriginX, top: branch.y }}
    >
      ?
    </span>
))}
```

Keep each branch card at its gutter `headX`, and keep pull-request markers associated with that branch. Preserve the branch-focus helper added in Task 1.

Update the tooltip to `Fork point: unknown`, the compact branch label to `· fork unknown`, and the footer to say that the count of drawn branches “have an unknown fork point.” Replace the details-panel explanation with: “GitHub's branch list has no merge-base. This branch is shown in the unknown-origin gutter; its fork point is not inferred.” Remove the old note that says dashed forks are attached at deterministic approximate points.

- [ ] **Step 4: Run tests and typecheck**

Run: `bun test tests/topology.test.ts`

Expected: all topology and render tests pass; exact branches remain attached to their matching commits.

Run: `bun run typecheck`

Expected: both TypeScript checks pass.

- [ ] **Step 5: Commit the rendering increment**

```powershell
git add -- src/components/topology-canvas.tsx tests/topology.test.ts
git diff --cached --check
git commit -m "feat: clarify unknown fork origins in the map" -m "Label and mark each non-temporal branch origin without implying shared ancestry." -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

### Task 3: Verify bounds and initial framing

**Files:**
- Modify: `src/components/topology-canvas.tsx`
- Test: `tests/topology.test.ts`

**Interfaces:**
- Consumes: the complete gutter layout and rendering from Tasks 1–2.
- Produces: a map whose gutter and timeline are visible in the initial fit view, including expanded branch layouts.

- [ ] **Step 1: Add layout assertions for collapsed and expanded repositories**

Extend the existing large-repository test with:

```ts
for (const layout of [collapsed, expanded]) {
  for (const node of layout.branches.filter((branchNode) => !branchNode.exact)) {
    expect(node.forkX).toBeNull()
    expect(node.unknownOriginX).not.toBeNull()
    const labelWidth = Math.min(268, 78 + node.name.length * 6.3)
    expect(layout.width).toBeGreaterThanOrEqual(node.headX + Math.floor(labelWidth))
  }
}
```

- [ ] **Step 2: Run topology tests, typecheck, and build**

Run: `bun test tests/topology.test.ts`

Expected: all topology tests pass.

Run: `bun run typecheck`

Expected: both TypeScript checks pass.

Run: `bun run build`

Expected: Vite and the post-build script complete successfully.

- [ ] **Step 3: Include the gutter in the initial horizontal framing**

In `resetView` in `src/components/topology-canvas.tsx`, preserve the current `0.42` minimum overview zoom for maps with no unknown forks. When `layout.counts.approximate > 0`, let the initial zoom go down to `MIN_ZOOM` so the full timeline width, including the gutter, fits horizontally:

```ts
const minOverviewZoom = layout.counts.approximate > 0 ? MIN_ZOOM : 0.42
const k = Math.max(minOverviewZoom, clampZoom(Math.min(fitWidth, 0.92)))
```

- [ ] **Step 4: Check the initial and fit-all views in the browser**

Run: `bun run dev -- --port 5174`, open `http://127.0.0.1:5174/`, and inspect the sample map and a dense repository map. Confirm that the gutter title and its visible unknown-origin markers are inside the map bounds, do not overlap the Remote HEAD card or pull-request markers, and are included in the initial horizontal framing. Use “Fit the whole topology” and confirm the complete timeline and gutter are visible. Stop the dev server after the check.

- [ ] **Step 5: Run all final checks and commit the framing increment**

Run: `bun test tests/topology.test.ts`

Expected: all topology tests pass.

Run: `bun run typecheck`

Expected: both TypeScript checks pass.

Run: `bun run build`

Expected: Vite and the post-build script complete successfully.

```powershell
git add -- src/components/topology-canvas.tsx tests/topology.test.ts
git diff --cached --check
git commit -m "fix: include unknown fork gutter in initial view" -m "Keep unknown branch origins visible when the map first loads." -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```
