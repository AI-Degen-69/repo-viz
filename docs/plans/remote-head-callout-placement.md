# Remote HEAD Callout Placement Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep the `Remote HEAD` card centered above its timeline point without covering the spine, head marker, or nearby labels.

**Architecture:** Keep all map coordinates in `layoutTopology`. Reserve a fixed card footprint above the head point, move upper branch lanes that intersect that footprint to open lower lanes, and place external pull-request markers beyond the card's right edge. Render the card bottom-anchored to the point and route its existing leader through the reserved gap.

**Tech Stack:** React, TypeScript, SVG, Bun tests, Vite.

## Global Constraints

- Center the card horizontally over the default-branch head point.
- Anchor the card's bottom edge 46 canvas units above the spine.
- End the vertical leader 12 canvas units above the head point.
- Reserve at least 140 canvas units to the right of the head point.
- Do not overlap branch, pull-request, or local-checkout labels.
- Keep “You are here” below its current point and preserve its selection behavior.
- Keep the card text and behavior unchanged.
- Keep the callout and leader in the canvas coordinate system so they pan and zoom with the timeline.

---

## File map

- `src/lib/topology.ts` — owns layout dimensions, lane assignments, branch positions, external pull-request positions, and canvas width.
- `src/components/topology-canvas.tsx` — renders the card and leader using the layout geometry.
- `tests/topology.test.ts` — covers branch-lane reflow, external pull-request clearance, and right-side canvas space.

## Task 1: Add failing layout coverage

**Files:**
- Modify: `tests/topology.test.ts`

**Interfaces:**
- Consumes: `layoutTopology(repo, options)` and existing `repo()` / `branch()` fixtures.
- Produces: regression coverage for the reserved Remote HEAD region.

- [x] **Step 1: Add a branch collision test**

Add this test after `labels reserve room to the right of the longest branch name`:

```ts
test('moves a branch out of the Remote HEAD card area', () => {
  const layout = layoutTopology(
    repo([branch('main', 'a'.repeat(40)), branch('feature/near-head', 'x'.repeat(40))]),
  )
  const nearHead = layout.branches.find((item) => item.name === 'feature/near-head')

  expect(nearHead).toBeDefined()
  expect(nearHead?.side).toBe(1)
  expect(nearHead?.y).toBeGreaterThan(layout.spineY)
})
```

- [x] **Step 2: Add an external pull-request clearance test**

Add this test after the branch collision test:

```ts
test('places external pull-request markers beyond the Remote HEAD card', () => {
  const layout = layoutTopology(
    repo([branch('main', 'a'.repeat(40))], {
      pullRequests: [
        {
          number: 42,
          title: 'Fork contribution',
          author: 'ada',
          avatarUrl: '',
          head: 'outside:topic',
          base: 'main',
          draft: false,
          createdAt: daysAgo(2),
          updatedAt: daysAgo(1),
          url: 'https://github.com/outside/project/pull/42',
          comments: 0,
          labels: [],
        },
      ],
    }),
  )
  const externalPull = layout.pulls.find((pull) => pull.external)

  expect(externalPull).toBeDefined()
  expect(externalPull?.x).toBeGreaterThanOrEqual(layout.head.x + 140)
})
```

- [x] **Step 3: Add a right-margin reservation test**

Add this test after the external pull-request clearance test:

```ts
test('reserves right-side canvas space for the Remote HEAD card', () => {
  const layout = layoutTopology(repo([branch('main', 'a'.repeat(40))]))

  expect(layout.width).toBeGreaterThanOrEqual(layout.head.x + 140)
})
```

- [x] **Step 4: Run the focused tests and confirm they fail**

Run: `bun test tests/topology.test.ts`

Expected: the branch remains on the upper side, the external pull request remains at `head.x + 30`, and the empty-layout right margin remains 120 units.

## Task 2: Reserve the callout area in topology geometry

**Files:**
- Modify: `src/lib/topology.ts`
- Test: `tests/topology.test.ts`

**Interfaces:**
- Consumes: the failing geometry tests from Task 1.
- Produces: exported Remote HEAD card dimensions and collision-safe branch / external-pull positions.

- [x] **Step 1: Define the card footprint and safe right margin**

Add these exports next to the existing layout constants in `src/lib/topology.ts`:

```ts
export const REMOTE_HEAD_CARD_WIDTH = 248
export const REMOTE_HEAD_CARD_HEIGHT = 144
export const REMOTE_HEAD_SPINE_GAP = 46
export const REMOTE_HEAD_NODE_CLEARANCE = 12
export const REMOTE_HEAD_CARD_RIGHT_ROOM = 140
```

Replace `const RIGHT_ROOM = 120` with:

```ts
const RIGHT_ROOM = REMOTE_HEAD_CARD_RIGHT_ROOM
```

- [x] **Step 2: Assign a clear lane to branch labels**

Add this type and helper below `labelRoom()`:

```ts
type BranchPlacement = {
  branch: RepoModel['branches'][number]
  forkX: number
  headX: number
  side: -1 | 1
  lane: number
}

function assignBranchPlacements(
  visible: RepoModel['branches'],
  commitBySha: Map<string, TopologyCommitNode>,
  startX: number,
  endX: number,
  span: number,
  laneGap: number,
): BranchPlacement[] {
  const laneCounts: Record<-1 | 1, number> = { [-1]: 0, [1]: 0 }
  const cardLeft = endX - REMOTE_HEAD_CARD_WIDTH / 2
  const cardRight = endX + REMOTE_HEAD_CARD_WIDTH / 2
  const cardTop = -(REMOTE_HEAD_CARD_HEIGHT + REMOTE_HEAD_SPINE_GAP)
  const cardBottom = -REMOTE_HEAD_SPINE_GAP

  return visible.map((branch, index) => {
    const match = branch.sha ? commitBySha.get(branch.sha) : undefined
    const fraction = visible.length <= 1 ? 0.8 : 0.86 - (0.56 * index) / (visible.length - 1)
    const forkX = match ? match.x : Math.round(startX + fraction * span)
    const headX = Math.max(forkX + BRANCH_RUN, startX + 150)
    let side: -1 | 1 = index % 2 === 0 ? -1 : 1
    let lane = laneCounts[side] + 1
    const branchY = -(LANE_OFFSET + (lane - 1) * laneGap)
    const labelLeft = headX - 6
    const labelRight = headX + labelRoom(branch.name) + 22
    const overlapsCard =
      labelLeft < cardRight &&
      labelRight > cardLeft &&
      branchY + 22 > cardTop &&
      branchY - 22 < cardBottom

    if (side === -1 && overlapsCard) side = 1
    lane = laneCounts[side] + 1
    laneCounts[side] = lane

    return { branch, forkX, headX, side, lane }
  })
}
```

- [x] **Step 3: Use the assignments to size and build the branch layout**

Replace the existing `rowsPerSide`, `room`, `height`, `spineY`, and `visible.map(...)` branch-placement block with:

```ts
const plannedRowsPerSide = Math.max(Math.ceil(visible.length / 2), 1)
const laneGap = plannedRowsPerSide > DENSE_AFTER ? LANE_DENSE : LANE_ROOMY
const placements = assignBranchPlacements(visible, commitBySha, startX, endX, span, laneGap)
const rowsPerSide = Math.max(0, ...placements.map((placement) => placement.lane))
const room = rowsPerSide === 0 ? 0 : LANE_OFFSET + (rowsPerSide - 1) * laneGap
const height = Math.max(660, room * 2 + 300)
const spineY = Math.round(height / 2)

for (const commit of commits) commit.y = spineY

const branches: TopologyBranchNode[] = placements.map(({ branch, forkX, headX, side, lane }) => {
  const y = spineY + side * (LANE_OFFSET + (lane - 1) * laneGap)
  const prNumbers = branch.pullRequests.filter((number) => pullsByNumber.has(number))
  const pulls = prNumbers.map((number) => pullsByNumber.get(number)!).sort((a, b) => a.number - b.number)
  const lastUpdate = pulls
    .map((pull) => pull.updatedAt)
    .filter(Boolean)
    .sort((a, b) => Date.parse(b) - Date.parse(a))[0]
  const draft = pulls.length > 0 && pulls.every((pull) => pull.draft)

  return {
    id: `branch:${branch.name}`,
    name: branch.name,
    sha: branch.sha,
    short: shortSha(branch.sha),
    side,
    forkX,
    headX,
    y,
    exact: Boolean(branch.sha && commitBySha.has(branch.sha)),
    protected: branch.protected,
    prNumbers,
    lastUpdate: lastUpdate ?? null,
    stale: Boolean(lastUpdate) && now - Date.parse(lastUpdate!) > STALE_MS,
    state: pulls.length === 0 ? 'idle' : draft ? 'draft' : 'pr',
    upstream: branch.upstream ?? null,
    ahead: branch.ahead ?? 0,
    behind: branch.behind ?? 0,
    local: Boolean(repo.local),
  }
})
```

Keep the existing branch sorting, path generation, pull-request attachment, and checkout code. Verify that branch edges, attached pull requests, and branch checkouts continue to use each branch's final `side` and `y`.

- [x] **Step 4: Route external pull requests outside the card**

In `externalPulls.forEach`, replace the marker x-coordinate and curved edge with:

```ts
const x = endX + REMOTE_HEAD_CARD_RIGHT_ROOM
const y = spineY - 126 - slot * 34
```

```ts
pullEdges.push({
  id: `pull-target:${pr.number}`,
  d: `M ${endX} ${spineY} L ${x - 6} ${spineY} L ${x - 6} ${y}`,
  dashed: true,
  number: pr.number,
})
```

Keep the existing marker data, and let the existing `farthest` / `width` calculation include the new x-coordinate.

- [x] **Step 5: Run the focused tests and confirm they pass**

Run: `bun test tests/topology.test.ts`

Expected: all tests pass, including the three Remote HEAD clearance assertions.

## Task 3: Anchor the card and verify the live map

**Files:**
- Modify: `src/components/topology-canvas.tsx`
- Test: running Topology canvas at `http://127.0.0.1:5173/`

**Interfaces:**
- Consumes: `REMOTE_HEAD_CARD_WIDTH`, `REMOTE_HEAD_CARD_HEIGHT`, `REMOTE_HEAD_SPINE_GAP`, `REMOTE_HEAD_NODE_CLEARANCE`, and `layout.head` from `src/lib/topology.ts`.
- Produces: a card centered above the head point and a leader that occupies the reserved gap.

- [x] **Step 1: Import the layout dimensions**

Add these names to the existing import from `../lib/topology`:

```ts
REMOTE_HEAD_CARD_HEIGHT,
REMOTE_HEAD_CARD_WIDTH,
REMOTE_HEAD_NODE_CLEARANCE,
REMOTE_HEAD_SPINE_GAP,
```

- [x] **Step 2: Anchor the card above the head point**

Remove `w-[248px]` from the card classes. Replace its current inline style with:

```tsx
style={{
  left: layout.head.x,
  top: layout.spineY - REMOTE_HEAD_SPINE_GAP,
  width: REMOTE_HEAD_CARD_WIDTH,
  minHeight: REMOTE_HEAD_CARD_HEIGHT,
  transform: 'translate(-50%, -100%)',
}}
```

- [x] **Step 3: Keep the leader in the reserved gap**

Replace the current hard-coded leader y-values with:

```tsx
y1={layout.spineY - REMOTE_HEAD_SPINE_GAP}
```

```tsx
y2={layout.spineY - REMOTE_HEAD_NODE_CLEARANCE}
```

Keep both x-values at `layout.head.x` and preserve the existing leader styling.

- [x] **Step 4: Check the real app at its visible states**

In `http://127.0.0.1:5173/`:

1. On the sample map, check that `Remote HEAD` is centered over the head point, ends above the spine, and does not cover `release/2.4`, `dependabot/npm/vite-8`, or any pull-request marker.
2. Check that the leader ends above the head dot and `You are here` remains below it.
3. Use `Fit the whole topology`, zoom in and out, and pan. Confirm the full card stays in the canvas and remains attached to the point.
4. Select a branch and a pull request. Confirm the card remains attached to Remote HEAD while `You are here` follows the selection.

- [x] **Step 5: Run typecheck and production build**

Run: `bun run typecheck`

Expected: both TypeScript checks pass.

Run: `bun run build`

Expected: the production build completes.

- [x] **Step 6: Commit the finished change**

```powershell
git add src/lib/topology.ts src/components/topology-canvas.tsx tests/topology.test.ts
git commit -m "fix: keep Remote HEAD callout clear"
```

## Plan self-review

- The spec's placement, leader, right-margin, selection, and collision requirements are covered by Tasks 1–3.
- The new geometry is tested before implementation; browser checks cover the rendered card, selection states, zoom, and pan.
- The existing map data and card copy remain unchanged.
