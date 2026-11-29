# Branch and worktree color identity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every branch a stable, readable color identity, make the default branch bold and distinct, and color branch-attached worktrees with their branch.

**Architecture:** Add a pure color resolver in `src/lib/branch-color.ts`, then use it in the topology canvas for branch paths, nodes, labels, and checkout markers. Keep the existing topology and snapshot data unchanged; detached worktrees retain their neutral checkout accent.

**Tech Stack:** TypeScript, React, SVG, Bun test, Vite.

## Global Constraints

- The default branch has a bold, dedicated color that is distinct from every non-default branch.
- Each non-default branch has a readable color derived deterministically from its name.
- A worktree attached to a branch uses that branch's color.
- A detached worktree has no branch identity and keeps a neutral checkout accent.
- Color is supplementary, not the only signal.
- Do not change topology, snapshot parsing, selection, or worktree aggregation.

---

## File structure

- Create `src/lib/branch-color.ts` for deterministic, UI-independent branch color assignment.
- Create `tests/branch-color.test.ts` for helper behavior.
- Modify `src/components/topology-canvas.tsx` to apply identity colors consistently, without changing layout or data flow.
- Modify `tests/topology.test.ts` to verify rendered branch and checkout color association using its existing server-rendered canvas fixture.

### Task 1: Add a deterministic branch color resolver

**Files:**
- Create: `src/lib/branch-color.ts`
- Create: `tests/branch-color.test.ts`

**Interfaces:**
- Produces: `getBranchColor(branchName: string, defaultBranch: string): string`; returns the reserved brand token for the default branch and a deterministic HSL color for other branch names.

- [ ] **Step 1: Write focused failing tests**

Create `tests/branch-color.test.ts`:

```ts
import { expect, test } from 'bun:test'

import { getBranchColor } from '../src/lib/branch-color'

test('reserves the brand color for the default branch', () => {
  expect(getBranchColor('main', 'main')).toBe('var(--color-brand)')
})

test('assigns stable, distinct colors to different branch names', () => {
  const names = ['feature/a', 'fix/b', 'release/2.4']
  const colors = names.map((name) => getBranchColor(name, 'main'))

  expect(colors).toEqual(names.map((name) => getBranchColor(name, 'main')))
  expect(new Set(colors).size).toBe(names.length)
  expect(colors.every((color) => color.startsWith('hsl('))).toBe(true)
  expect(colors).not.toContain(getBranchColor('main', 'main'))
})
```

- [ ] **Step 2: Run the focused test and confirm it fails because the module does not exist**

Run: `bun test tests/branch-color.test.ts`

Expected: FAIL with the missing `../src/lib/branch-color` module.

- [ ] **Step 3: Implement the resolver**

Create `src/lib/branch-color.ts`:

```ts
function hashBranchName(name: string): number {
  let hash = 2166136261
  for (const character of name) {
    hash ^= character.charCodeAt(0)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

export function getBranchColor(branchName: string, defaultBranch: string): string {
  if (branchName === defaultBranch) return 'var(--color-brand)'

  const hue = 48 + (hashBranchName(branchName) / 0xffffffff) * 288
  return `hsl(${hue.toFixed(2)} 78% 68%)`
}
```

- [ ] **Step 4: Run the focused tests**

Run: `bun test tests/branch-color.test.ts`

Expected: PASS for both tests.

- [ ] **Step 5: Commit the helper and tests**

```powershell
git add src/lib/branch-color.ts tests/branch-color.test.ts
git commit -m "feat: add stable branch identity colors" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

### Task 2: Apply branch identity colors to the topology canvas

**Files:**
- Modify: `src/components/topology-canvas.tsx`
- Modify: `tests/topology.test.ts`
- Consume: `getBranchColor` from `src/lib/branch-color.ts`

- [ ] **Step 1: Extend the existing rendered checkout test with color assertions**

In the existing `renders a branch checkout inline and keeps default and detached checkout markers` test in `tests/topology.test.ts`, import `getBranchColor` and add these assertions after `branchButton` is extracted:

```ts
const branchColor = getBranchColor(branchName, 'main')
const defaultColor = getBranchColor('main', 'main')

expect(markup).toContain(`stroke="${branchColor}"`)
expect(branchButton).toContain(`color:${branchColor}`)
expect(markup).toContain(`color:${defaultColor}`)
```

These assertions cover the non-default path and inline checkout, plus the default-branch checkout. Keep the existing detached-checkout assertions to verify the neutral marker remains present.

- [ ] **Step 2: Run the focused topology test and confirm the new color assertions fail**

Run: `bun test tests/topology.test.ts`

Expected: FAIL on at least one new color assertion before the canvas is updated.

- [ ] **Step 3: Apply colors in `src/components/topology-canvas.tsx`**

Import `getBranchColor`. For every branch edge, use the color for `edge.branch` as its stroke; retain the current active-width emphasis and make inactive edges translucent through opacity rather than replacing their identity color with gray. Keep pull-request edges unchanged.

In `BranchNode`, compute `getBranchColor(branch.name, layout.defaultBranch)` at the call site and pass it as a typed `color: string` prop. Use that color for the branch dot border and branch-name text, including when selected; retain state-specific fill/dash styling and the current muted opacity.

In branch checkout badges and markers, use the attached branch's color for text and border. For a default-branch checkout, use the reserved default color. For a detached checkout, keep the current neutral checkout accent. Keep dirty/unpushed labels, icons, and status text intact.

- [ ] **Step 4: Run the topology tests**

Run: `bun test tests/topology.test.ts`

Expected: PASS, including the existing checkout rendering and new identity-color assertions.

- [ ] **Step 5: Commit the canvas and test changes**

```powershell
git add src/components/topology-canvas.tsx tests/topology.test.ts
git commit -m "feat: color branches and attached worktrees"
```

### Task 3: Verify the full change

**Files:**
- Verify: `src/lib/branch-color.ts`
- Verify: `src/components/topology-canvas.tsx`
- Verify: `tests/branch-color.test.ts`
- Verify: `tests/topology.test.ts`

- [ ] **Step 1: Run all tests**

Run: `bun test`

Expected: PASS for all tests.

- [ ] **Step 2: Run TypeScript checks**

Run: `bun run typecheck`

Expected: exit code 0.

- [ ] **Step 3: Run the production build**

Run: `bun run build`

Expected: exit code 0 and the existing client and Worker build outputs are produced.

- [ ] **Step 4: Visually inspect a multi-branch local snapshot**

Open the app with a snapshot that includes multiple branches, a default-branch checkout, a branch-attached worktree, and a detached worktree. Check normal and fit zoom. Confirm branch colors remain consistent across paths, dots, labels, and attached checkouts; the default branch is bold and distinct; the detached marker remains neutral; names and status remain readable; and selecting/muting branches does not erase their identity.

## Spec coverage self-review

- Default branch prominence and distinction: Tasks 1-2.
- Stable non-default branch identity and consistent use across path/node/label: Tasks 1-2.
- Branch-attached and default-branch checkout color association: Tasks 2-3.
- Neutral detached marker and retained metadata: Task 2.
- Color remains supplementary and selection semantics are preserved: Task 2.
- Topology and snapshot behavior remain unchanged: Tasks 2-3.
- Tests, typecheck, build, and visual inspection: Task 3.
