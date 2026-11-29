# Local Checkout Inline Label Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Render each visible non-default branch checkout as an inline badge in that branch's label instead of as a separate floating marker.

**Architecture:** Reuse the branch-grouped `TopologyCheckout` values already produced by `layoutTopology`. `TopologyCanvas` will associate each non-default checkout with its `BranchNode`, render the checkout badge beside the branch name, and leave default-branch and detached checkout markers on the spine. Keep the label within its existing 268px reservation and wrap the badge inside the same label block when needed.

**Tech Stack:** React 19, TypeScript, Tailwind CSS, Bun tests, Vite.

## Global Constraints

- Show a compact `LOCAL CHECKOUT` badge directly beside the branch name in the same label block, anchored to the branch node.
- Do not repeat the branch name in the checkout badge or render a separate marker for that same branch checkout.
- If the available width is too small, allow the badge to wrap within the same label block, aligned with the branch name rather than centered under the node.
- Preserve useful checkout details such as dirty-file and multiple-worktree counts in the branch label's secondary metadata. Do not duplicate details already shown there.
- Integrate only non-default checkouts that map to visible branch nodes. Keep the default-branch and detached-checkout markers in their current positions.
- Keep `YOU ARE HERE`, Remote HEAD, branch selection, and topology data unchanged.
- Account for the badge and any wrapped content in label sizing so it remains visible and does not overlap adjacent branch labels or leave the canvas.

---

## File map

- `src/components/topology-canvas.tsx` — associate checkout records with branch nodes, render the inline badge and checkout metadata, and keep only default/detached checkouts in the standalone marker list.
- `tests/topology.test.ts` — add a server-rendered component regression test for branch association, non-duplicated branch text, checkout metadata, and default/detached fallback markers.
- `docs/specs/local-checkout-inline-label.md` — approved design and acceptance criteria; no additional documentation change is needed.

## Task 1: Inline branch-specific checkout labels

**Files:**
- Modify: `tests/topology.test.ts`
- Modify: `src/components/topology-canvas.tsx`

**Interfaces:**
- Consumes: `TopologyLayout.checkouts: TopologyCheckout[]`, where non-default branch checkouts have a branch name and `side` of `-1` or `1`; default and detached checkouts have `side: 0`.
- Produces: a `BranchNode` with an optional `TopologyCheckout` prop; the matching checkout badge and its status are rendered inside that branch button.

- [ ] **Step 1: Add a failing rendered-output test**

Add these imports to `tests/topology.test.ts`:

```ts
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { TopologyCanvas } from '../src/components/topology-canvas'
```

Add this test after `local checkout markers appear only when a snapshot is attached`:

```ts
test('renders a branch checkout inline and keeps default and detached checkout markers', () => {
  const branchName = 'feature/inline-checkout'
  const worktree = (
    path: string,
    branchName: string | null,
    head: string,
    dirty = 0,
    ahead = 0,
  ) => ({
    path,
    branch: branchName,
    head,
    detached: branchName === null,
    bare: false,
    locked: null,
    prunable: false,
    dirty,
    files: dirty > 0 ? [{ path: 'src/file.ts', status: 'M' }] : [],
    ahead,
    behind: 0,
    lastCommit: daysAgo(1),
  })
  const localRepo = repo(
    [
      branch('main', 'a'.repeat(40), { upstream: 'origin/main' }),
      branch(branchName, 'b'.repeat(40), {
        upstream: `origin/${branchName}`,
        ahead: 2,
      }),
    ],
    {
      local: {
        scannedAt: NOW,
        root: '/work/atlas',
        upstream: 'origin/main',
        stashes: 0,
        dirtyFiles: [],
        worktrees: [
          worktree('/work/atlas', 'main', 'a'.repeat(40)),
          worktree('/work/atlas-feature-a', branchName, 'b'.repeat(40), 1, 2),
          worktree('/work/atlas-feature-b', branchName, 'c'.repeat(40), 0, 1),
          worktree('/work/atlas-detached', null, 'd'.repeat(40)),
        ],
      },
    },
  )

  const markup = renderToStaticMarkup(
    createElement(TopologyCanvas, { repo: localRepo, live: true, fetchedAt: NOW }),
  )
  const branchButton = markup.match(
    /<button\b(?=[^>]*aria-label="Branch feature\/inline-checkout")[^>]*>[\s\S]*?<\/button>/,
  )?.[0]
  const visibleBranchText = branchButton?.replace(/<[^>]*>/g, ' ') ?? ''

  expect(branchButton).toBeDefined()
  expect(branchButton).toContain('aria-label="Branch feature/inline-checkout, Local checkout"')
  expect(branchButton).toContain('Local checkout')
  expect(branchButton).toContain('1 file')
  expect(branchButton).toContain('2 worktrees')
  expect(branchButton).toContain('2 unpushed')
  expect(visibleBranchText.match(/feature\/inline-checkout/g)).toHaveLength(1)
  expect(markup).toContain('detached HEAD')
  expect(markup.match(/Local checkout/g)).toHaveLength(3)
})
```

The fixture has one default checkout, two worktrees on the feature branch, and one detached checkout. The rendered feature button must own its badge; the two standalone markers must remain for the default and detached checkouts.

- [ ] **Step 2: Run the test and verify it fails for the current layout**

Run:

```powershell
bun test tests/topology.test.ts
```

Expected: the new test fails because `Local checkout` is currently rendered outside the feature branch button and the button's accessible name does not identify its checkout.

- [ ] **Step 3: Associate visible branch checkouts in `TopologyCanvas`**

Use the existing `TopologyCheckout` import. After `pullsByNumber`, memoize a map of non-default branch checkouts:

```ts
const checkoutsByBranch = useMemo(() => {
  const byBranch = new Map<string, TopologyCheckout>()
  for (const checkout of layout.checkouts) {
    if (checkout.branch !== null && checkout.side !== 0) {
      byBranch.set(checkout.branch, checkout)
    }
  }
  return byBranch
}, [layout])
```

Pass the checkout to the matching branch node:

```tsx
<BranchNode
  key={branch.id}
  branch={branch}
  checkout={checkoutsByBranch.get(branch.name)}
  showLabel={showLabels}
  selected={highlightedBranch === branch.name}
  muted={Boolean(highlightedBranch) && highlightedBranch !== branch.name}
  onSelect={() => select({ kind: 'branch', name: branch.name })}
  hoverProps={hovering(branch.id)}
/>
```

Render only spine checkouts as standalone markers:

```tsx
{layout.checkouts
  .filter((checkout) => checkout.side === 0)
  .map((checkout) => (
    <CheckoutMarker key={checkout.id} checkout={checkout} showLabel={showLabels} />
  ))}
```

Add the checkout parameter to `BranchNode`'s destructuring and props:

```tsx
function BranchNode({
  branch,
  checkout,
  showLabel,
  selected,
  muted,
  onSelect,
  hoverProps,
}: {
  branch: TopologyBranchNode
  checkout: TopologyCheckout | undefined
  showLabel: boolean
  selected: boolean
  muted: boolean
  onSelect: () => void
  hoverProps: HoverProps
}) {
```

Change its accessible name to include the checkout state:

```tsx
aria-label={`Branch ${branch.name}${checkout ? ', Local checkout' : ''}`}
```

Replace the existing label container with this block. It keeps the branch name and badge in one wrapping row, keeps both metadata rows in the same stacked label block, and constrains the label to its existing 268px reservation:

```tsx
<span className={cn('block min-w-0 max-w-[268px]', !showLabel && 'hidden')}>
  <span className="flex flex-wrap items-center gap-1">
    <span
      className={cn(
        'max-w-[252px] truncate font-mono text-label leading-tight',
        selected ? 'text-brand' : branch.stale ? 'text-faint' : 'text-fg/90',
      )}
    >
      {branch.name}
    </span>
    {checkout ? (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-[6px] border border-[#8ee0c4]/45 bg-[#8ee0c4]/10 px-1.5 py-0.5 text-micro font-semibold uppercase tracking-[0.12em] text-[#8ee0c4]">
        <FolderGit2 className="size-2.5" />
        Local checkout
      </span>
    ) : null}
  </span>
  <span className="mt-0.5 flex max-w-[268px] flex-wrap items-center gap-1 text-micro leading-tight text-faint">
    <span className="font-mono">{branch.short}</span>
    {branch.protected ? <Lock className="size-2.5" aria-label="protected" /> : null}
    {branch.state === 'idle' ? <span>· no open PR</span> : null}
    {branch.state === 'draft' ? <span>· draft PR</span> : null}
    {branch.stale ? <span>· stale</span> : null}
    {branch.local && branch.ahead > 0 ? (
      <span className="text-[#8ee0c4]">· {branch.ahead} unpushed</span>
    ) : null}
    {branch.local && !branch.upstream ? <span className="text-faint/70">· local only</span> : null}
    {!branch.exact ? <span className="text-faint/70">· approx</span> : null}
    {checkout && checkout.dirty > 0 ? (
      <span className="text-[#8ee0c4]">
        · {checkout.dirty} file{checkout.dirty === 1 ? '' : 's'}
      </span>
    ) : null}
    {checkout && checkout.worktrees > 1 ? (
      <span className="text-[#8ee0c4]">· {checkout.worktrees} worktrees</span>
    ) : null}
  </span>
  <span className="sr-only">
    {branch.prNumbers.length > 0
      ? `${branch.prNumbers.length} open pull request${branch.prNumbers.length === 1 ? '' : 's'}`
      : 'no open pull request'}
    {branch.local ? ', local snapshot' : ''}
  </span>
</span>
```

Do not render `checkout.ahead` a second time for branch nodes; the existing branch metadata already shows `branch.ahead`. Leave `CheckoutMarker`'s default and detached checkout content unchanged.

- [ ] **Step 4: Run focused tests, typecheck, and build**

Run:

```powershell
bun test tests/topology.test.ts
bun run typecheck
bun run build
```

Expected: all three commands pass. The rendered-output test confirms a single branch-name occurrence in visible label text, the badge and checkout details inside that branch button, and unchanged default/detached markers.

- [ ] **Step 5: Verify the actual local snapshot in the browser**

In the running Topology page, load `topology-snapshot.json` from the repository root. Inspect `fix/remote-head-callout-placement` at normal zoom and fit zoom. Confirm that `Local checkout` appears beside the branch name (or wraps directly beneath it within the same label block), that the repeated checkout branch name is gone, and that panning/zooming keeps the badge attached to the branch node. Confirm Remote HEAD and `YOU ARE HERE` remain unchanged.

- [ ] **Step 6: Commit the implementation**

Stage only the two implementation files and commit:

```powershell
git add -- src/components/topology-canvas.tsx tests/topology.test.ts
git commit -m "fix: attach local checkout badge to branch label" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

## Plan self-review

- **Spec coverage:** inline association, no repeated branch name, responsive wrapping, preserved checkout metadata, unchanged default/detached markers, unchanged viewing and Remote HEAD markers, tests, and browser validation are all covered by Task 1.
- **Placeholder scan:** no placeholder steps or unspecified test commands remain.
- **Type consistency:** the plan uses the existing `TopologyCheckout` type and `TopologyLayout.checkouts` field; `BranchNode` receives `TopologyCheckout | undefined`.
