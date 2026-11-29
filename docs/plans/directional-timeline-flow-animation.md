# Directional Timeline Flow Animation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add optional, persistent directional motion to the topology timeline, exact branch paths, and merged-PR connectors.

**Architecture:** Fetch recent merged PR metadata separately from open PRs and fetch 40 default-branch commits. Build merged-PR markers and edges only when the merge SHA matches a displayed commit; leave uncertain paths static and report unplaced records. Add one canvas motion preference that gates flow, selection halos, and camera easing while the OS reduced-motion preference always disables them.

**Tech Stack:** React 19, TypeScript, Tailwind CSS 4, Hono Worker, GitHub REST API, Bun tests, Vite.

## Global Constraints

- “The main timeline flows left to right, from older commits to newer commits.”
- “A branch connector flows outward from its known timeline point toward the branch head, using that branch's existing identity color.”
- “A merged pull-request connector flows from its badge toward its actual merge commit on the timeline.”
- “Open pull-request connectors remain static.”
- “Approximate branch paths remain static.”
- “A merged pull request whose merge commit is missing from the displayed history also remains static and is not assigned an estimated position.”
- “Motion is on by default. Persist the user's choice across visits in browser storage.”
- “The toggle controls directional flow, selection halos, and animated camera focus within the topology canvas.”
- “`prefers-reduced-motion: reduce` takes precedence over the stored preference and disables topology motion.”
- “Fetch closed pull requests separately, retain up to 20 recent merged requests from the bounded closed-request read.”
- “Fetch the latest 40 default-branch commits.”
- “Do not include merged requests in open-request counts.”
- “If merged-request data cannot be read, keep the rest of the map available and surface a partial-data notice.”
- Keep the change limited to the topology canvas and its data dependencies; do not change unrelated page animations.

---

## File map

- `src/worker/index.ts` — request and normalize closed merged PR data, request 40 commits, report partial/capped reads.
- `src/lib/repo.ts` — define the merged-PR data shape and add a representative sample tied to a sample commit.
- `src/lib/topology.ts` — create merged-PR nodes/edges at exact commit anchors and count records that cannot be placed.
- `src/components/topology-canvas.tsx` — render directional SVG paths, merged badges, the motion toggle, and honor the effective motion preference for camera focus.
- `src/styles.css` — define opt-in flow and selection animation rules with a reduced-motion-safe default.
- `tests/api.test.ts` — cover merged PR normalization, bounded reads, commit query size, and partial failures.
- `tests/topology.test.ts` — cover merge-commit anchoring, unplaced PRs, and exact versus approximate branch paths.

## Task 1: Fetch bounded merged-PR history

**Files:**
- Modify: `src/lib/repo.ts`
- Modify: `src/worker/index.ts`
- Test: `tests/api.test.ts`

**Interfaces:**
- Produce `RepoMergedPullRequest`, containing the existing PR display fields plus `mergedAt: string` and `mergeCommitSha: string`.
- Produce `RepoModel.mergedPullRequests?: RepoMergedPullRequest[]`. Keep it optional for existing local snapshots and older data; the Worker supplies an array for GitHub maps.
- Keep `RepoModel.pullRequests` as open PRs only.

- [ ] **Step 1: Extend the API model and add a failing Worker test**

Add the model type in `src/lib/repo.ts`:

```ts
export type RepoMergedPullRequest = RepoPullRequest & {
  mergedAt: string
  mergeCommitSha: string
}
```

Add `mergedPullRequests?: RepoMergedPullRequest[]` to `RepoModel`. Add sample PR #130 to `SAMPLE_REPO.mergedPullRequests`, using the sample commit SHA `9f2c1ab5d0e4b7a1c3f8e6d2` as its `mergeCommitSha`, so the sample map demonstrates a placed merged PR.

Use this sample record:

```ts
{
  number: 130,
  title: 'Release 2.4',
  author: 'nadia-k',
  avatarUrl: '',
  head: 'chore/release-2.4',
  base: 'main',
  draft: false,
  createdAt: daysAgo(2),
  updatedAt: daysAgo(0),
  url: 'https://github.com/acme-labs/atlas/pull/130',
  comments: 2,
  labels: [{ name: 'release', color: '5319e7' }],
  mergedAt: daysAgo(0),
  mergeCommitSha: '9f2c1ab5d0e4b7a1c3f8e6d2',
}
```

Add a `requested: string[] = []` array to `turns a pasted link into the map model` in `tests/api.test.ts`, and make its fetch mock distinguish `state=open` from `state=closed`. Return one open PR and these two closed PRs:

```ts
const closedPulls = [
  {
    number: 8,
    title: 'Add a tree',
    user: { login: 'sam', avatar_url: '' },
    head: { ref: 'feat/x', label: 'octo:feat/x', repo: { full_name: 'octo/hello' } },
    base: { ref: 'main' },
    draft: false,
    created_at: '2026-11-20T10:00:00Z',
    updated_at: '2026-11-25T10:00:00Z',
    html_url: 'https://github.com/octo/hello/pull/8',
    comments: 2,
    labels: [],
    merged_at: '2026-11-25T10:00:00Z',
    merge_commit_sha: 'merge-sha-8',
  },
  {
    number: 10,
    title: 'Work in progress',
    user: { login: 'sam', avatar_url: '' },
    head: { ref: 'feat/wip', label: 'octo:feat/wip', repo: { full_name: 'octo/hello' } },
    base: { ref: 'main' },
    draft: false,
    created_at: '2026-11-20T10:00:00Z',
    updated_at: '2026-11-25T10:00:00Z',
    html_url: 'https://github.com/octo/hello/pull/10',
    comments: 0,
    labels: [],
    merged_at: null,
    merge_commit_sha: null,
  },
]
```

In the existing mock, record each URL in `requested`, return the current open fixture only for `state=open`, return `closedPulls` only for `state=closed`, and change the mocked commit SHA to `merge-sha-8`. Assert:

```ts
expect(body.repo.pullRequests.map((pull) => pull.number)).toEqual([7])
expect(body.repo.mergedPullRequests?.map((pull) => pull.number)).toEqual([8])
expect(body.repo.mergedPullRequests?.[0]?.mergedAt).toBe('2026-11-25T10:00:00Z')
expect(body.repo.mergedPullRequests?.[0]?.mergeCommitSha).toBe('merge-sha-8')
expect(requested.some((url) => url.includes('/pulls?state=closed'))).toBe(true)
expect(requested.some((url) => url.includes('/commits?') && url.includes('per_page=40'))).toBe(true)
```

Use the existing test's `json()` helper and include required GitHub fields in each mocked pull (`number`, `title`, `user`, `head`, `base`, `draft`, timestamps, `html_url`, `comments`, `labels`, `merged_at`, and `merge_commit_sha`).

- [ ] **Step 2: Run the focused API test and verify the missing behavior**

Run: `bun test tests/api.test.ts`

Expected: the updated pasted-link test fails because the Worker does not yet request or return merged PRs and still requests only 8 commits.

- [ ] **Step 3: Normalize open and merged PR records separately**

Extend `GhPull` with nullable `merged_at` and `merge_commit_sha`. Keep the open endpoint and `pullRequests` conversion unchanged. Read `pulls?state=closed&sort=updated&direction=desc` with the existing bounded pagination policy, filter to records with both a merge timestamp and merge commit SHA, sort by `merged_at` descending, and keep at most 20. Use a type guard rather than non-null assertions:

```ts
const mergedPullsPage = await ghPaged<GhPull>(
  `${base}/pulls?state=closed&sort=updated&direction=desc`,
  token,
)
const mergedPulls = mergedPullsPage.items
  .filter(
    (pull): pull is GhPull & { merged_at: string; merge_commit_sha: string } =>
      Boolean(pull.merged_at && pull.merge_commit_sha),
  )
  .sort((a, b) => Date.parse(b.merged_at) - Date.parse(a.merged_at))
  .slice(0, 20)
```

Map the filtered records to `RepoMergedPullRequest` using the existing open-PR field mapping, then add `mergedAt: pull.merged_at` and `mergeCommitSha: pull.merge_commit_sha`. Request 40 commits from `ghRepo.default_branch`.

If the closed-PR request fails, return an empty merged list and add a clear merged-history-specific sentence to the existing `notice`; do not fail the whole map. If the closed list reaches its page cap before proving whether more merged PRs exist, include that limitation in the notice. Preserve existing open-PR truncation text and counts. Update any API mock that handles `/pulls` broadly so open and closed queries return intentional fixtures rather than depending on query ordering.

- [ ] **Step 4: Add bounded-list and failure assertions**

Extend `tests/api.test.ts` with one test where closed PR pages contain more than 20 merged entries and assert the returned list contains the 20 newest by `mergedAt`, not the first 20 in API order. Add one test where the closed-PR endpoint fails and assert the response remains `200`, `mergedPullRequests` is empty, the normal repository fields remain present, and `notice` explains that merged history could not be read.

Run: `bun test tests/api.test.ts`

Expected: all API tests pass, open PR attachments remain unchanged, and the 40-commit request is asserted.

- [ ] **Step 5: Commit the data contract**

```powershell
git add src/lib/repo.ts src/worker/index.ts tests/api.test.ts
git diff --cached --check
git commit -m "feat: load recent merged pull requests" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

## Task 2: Place merged PRs on exact timeline commits

**Files:**
- Modify: `src/lib/topology.ts`
- Test: `tests/topology.test.ts`

**Interfaces:**
- Add `TopologyMergedPullNode` with `id`, `number`, `pr`, `x`, `y`, and `mergeCommitSha`.
- Add `mergedPulls: TopologyMergedPullNode[]`, `mergedPullEdges: TopologyEdge[]`, and `unplacedMergedPulls: number` to `TopologyLayout`.
- Keep open `pulls`, `pullEdges`, and `counts.pulls` unchanged.

Use this node shape in `src/lib/topology.ts`:

```ts
export type TopologyMergedPullNode = {
  id: string
  number: number
  pr: RepoMergedPullRequest
  x: number
  y: number
  mergeCommitSha: string
}
```

- [ ] **Step 1: Add failing exact-anchor and missing-anchor tests**

In `tests/topology.test.ts`, import `RepoMergedPullRequest` and use the existing `repo()` helper with two merged PR records: one whose `mergeCommitSha` equals a commit SHA in the fixture, and one whose SHA is absent.

```ts
const mergedPull = (number: number, mergeCommitSha: string): RepoMergedPullRequest => ({
  number,
  title: `Merged change ${number}`,
  author: 'ada',
  avatarUrl: '',
  head: `feature/${number}`,
  base: 'main',
  draft: false,
  createdAt: daysAgo(5),
  updatedAt: daysAgo(1),
  url: `https://github.com/acme/atlas/pull/${number}`,
  comments: 0,
  labels: [],
  mergedAt: daysAgo(1),
  mergeCommitSha,
})

const featured = repo([branch('main', 'a'.repeat(40))], {
  mergedPullRequests: [mergedPull(41, 'a'.repeat(40)), mergedPull(42, 'missing-sha')],
})
const layout = layoutTopology(featured)
```

Assert:

```ts
expect(layout.mergedPulls.map((pull) => pull.number)).toEqual([41])
expect(layout.mergedPulls[0]?.x).toBe(layout.commits.find((commit) => commit.sha === 'a'.repeat(40))?.x)
expect(layout.mergedPullEdges).toHaveLength(1)
expect(layout.unplacedMergedPulls).toBe(1)
expect(layout.counts.pulls).toBe(featured.pullRequests.length)
```

Add an assertion to the existing approximate-branch test that the approximate branch edge remains dashed; it must not be treated as an exact animation candidate.

- [ ] **Step 2: Run topology tests and confirm the new layout contract is absent**

Run: `bun test tests/topology.test.ts`

Expected: the new tests fail because merged PR nodes and edges are not yet produced.

- [ ] **Step 3: Build exact merged-PR anchors**

Create a commit-SHA-to-node map from the 40 fetched default-branch commits. For each of the up-to-20 merged PR records, create a node only if `mergeCommitSha` is in that map. Position its badge beside the commit using a small alternating vertical offset so multiple badges at one commit do not occupy the same coordinates. Build a connector from the badge to that exact commit. Count merged PRs without a visible commit in `unplacedMergedPulls`; do not estimate their position.

Use the existing layout's commit coordinates for the exact anchor:

```ts
const mergeCommit = commitBySha.get(pr.mergeCommitSha)
if (!mergeCommit) {
  unplacedMergedPulls += 1
  continue
}
```

- [ ] **Step 4: Run topology tests and commit**

Run: `bun test tests/topology.test.ts`

Expected: all topology tests pass, including open-PR count and branch exactness regressions.

```powershell
git add src/lib/topology.ts tests/topology.test.ts
git diff --cached --check
git commit -m "feat: anchor merged PRs to timeline commits" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

## Task 3: Add the persistent canvas motion control

**Files:**
- Modify: `src/components/topology-canvas.tsx`
- Test: `tests/topology.test.ts`

**Interfaces:**
- Add a user preference stored under the namespaced key `repo-viz:topology-motion`; its default is enabled.
- Add a keyboard-accessible toggle in the existing bottom-right canvas control group with the stable accessible name “Topology motion” and `aria-pressed` reflecting the stored user preference.
- Compute effective motion as `motionPreference && !prefersReducedMotion`; OS reduced motion always wins.

- [ ] **Step 1: Add render assertions for the preference control**

In `tests/topology.test.ts`, render the existing fixture with `renderToStaticMarkup` and assert that the motion control has accessible text `Topology motion`, `aria-pressed="true"`, and `data-motion="on"` by default. Keep the existing no-marker and selection tests unchanged.

- [ ] **Step 2: Run the focused topology test and verify it fails**

Run: `bun test tests/topology.test.ts`

Expected: the new motion-control assertions fail because no preference control is rendered.

- [ ] **Step 3: Add the preference, media-query subscription, and control**

Initialize the preference from `localStorage` when available; default to enabled when no value exists. Catch storage read/write failures narrowly, keep the in-memory control usable, and show a concise notice that the preference could not be saved or restored. Subscribe to `matchMedia('(prefers-reduced-motion: reduce)')` and update effective motion when the OS setting changes. Render the stable `Topology motion` label, `aria-pressed`, and `data-motion` state. When the OS setting disables effective motion, show a concise status that explains why.

Keep the stored preference distinct from the effective state:

```ts
const MOTION_STORAGE_KEY = 'repo-viz:topology-motion'

type MotionPreferenceRead = { enabled: boolean; storageWarning: boolean }

function readMotionPreference(): MotionPreferenceRead {
  if (typeof window === 'undefined') return { enabled: true, storageWarning: false }
  try {
    return {
      enabled: window.localStorage.getItem(MOTION_STORAGE_KEY) !== 'off',
      storageWarning: false,
    }
  } catch {
    return { enabled: true, storageWarning: true }
  }
}

const [motionState, setMotionState] = useState(readMotionPreference)
const motionPreference = motionState.enabled
const motionActive = motionPreference && !prefersReducedMotion
```

For each toggle, update `motionState.enabled` immediately, then write `'on'` or `'off'` to `MOTION_STORAGE_KEY`. If the write throws, keep the state change and set `motionState.storageWarning` to true.

- [ ] **Step 4: Gate camera focus transitions and the selection halo**

Pass effective motion into the existing camera-focus path so selection, reset, and return-to-timeline actions update immediately when motion is disabled. Suppress the selection halo in the paused canvas state. Keep selection and detail updates functional in both states.

The view updater must gate the existing animation flag:

```ts
setAnimated(animate && motionActive)
```

- [ ] **Step 5: Run focused tests and typecheck**

Run: `bun test tests/topology.test.ts`
Run: `bun run typecheck`

Expected: topology tests pass and TypeScript reports no errors.

```powershell
git add src/components/topology-canvas.tsx tests/topology.test.ts
git diff --cached --check
git commit -m "feat: add topology motion preference" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

## Task 4: Animate directional timeline paths

**Files:**
- Modify: `src/components/topology-canvas.tsx`
- Modify: `src/styles.css`
- Test: `tests/topology.test.ts`

**Interfaces:**
- Consume effective motion state from Task 3.
- Consume `branchEdges`, `pullEdges`, `mergedPullEdges`, and `unplacedMergedPulls` from Task 2.

- [ ] **Step 1: Add semantic rendering assertions for each edge type**

Add a topology fixture with an exact branch, an approximate branch, one open PR, one placed merged PR, and one unplaced merged PR. Assert the rendered markup has `data-flow="timeline"`, `data-flow="branch:feature/exact"`, and `data-flow="merged-pull:41"`. Assert open-PR and approximate-branch elements do not have the animated-flow class. Assert the note `Recent merged PRs without a visible merge commit are not drawn.` appears only when the count is greater than zero.

- [ ] **Step 2: Render timeline, branch, and merged-PR flow paths**

Add semantic `data-flow` attributes and a shared flow class to the timeline, exact branch connectors, and placed merged-PR connectors. Keep open-PR and approximate-branch paths static. Add static directional arrowheads at the timeline's right end, exact branch heads, and merged-PR commit destinations so the direction remains visible when motion is paused. Render placed merged-PR badges beside their exact commit anchors and add the note `Recent merged PRs without a visible merge commit are not drawn.` when `layout.unplacedMergedPulls > 0`.

Use attributes that keep each path's identity testable:

```tsx
<path
  data-flow={`branch:${edge.branch}`}
  className={cn('flow-line', edge.dashed && 'flow-static')}
  d={edge.d}
/>
```

Use the corresponding stable values `timeline` and `merged-pull:${pull.number}` for the other animated path types.

- [ ] **Step 3: Add motion styles gated by effective preference and OS setting**

Animate a small dash or particle toward each path's destination. The timeline moves left-to-right. Apply motion only when effective canvas motion is enabled and under `@media (prefers-reduced-motion: no-preference)`. Paused paths retain their static colors and direction cues; do not use flashing or continuous node scaling.

Use a scoped class rather than a global animation rule:

```css
@keyframes topology-flow {
  to {
    stroke-dashoffset: -32;
  }
}

@media (prefers-reduced-motion: no-preference) {
  .topology-motion-on .flow-line:not(.flow-static) {
    animation: topology-flow 3s linear infinite;
  }
}
```

- [ ] **Step 4: Run focused tests and commit**

Run: `bun test tests/topology.test.ts`
Run: `bun run typecheck`

Expected: all topology assertions pass and TypeScript reports no errors.

```powershell
git add src/components/topology-canvas.tsx src/styles.css tests/topology.test.ts
git diff --cached --check
git commit -m "feat: animate directional topology flow" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

## Task 5: Verify the full behavior

**Files:**
- Verify: `src/worker/index.ts`
- Verify: `src/lib/topology.ts`
- Verify: `src/components/topology-canvas.tsx`
- Verify: `src/styles.css`
- Verify: `tests/api.test.ts`
- Verify: `tests/topology.test.ts`

- [ ] **Step 1: Run the full test suite**

Run: `bun test`

Expected: all tests pass, including Worker partial-data handling and existing snapshot parsing.

- [ ] **Step 2: Run typecheck and production build**

Run: `bun run typecheck`
Run: `bun run build`

Expected: both commands exit successfully. Record any existing bundle-size warning without expanding scope to fix it.

- [ ] **Step 3: Verify browser interactions**

With the app open on a repository map:

1. Confirm the timeline flow travels older-to-newer and exact branch flow travels from the timeline to the branch head.
2. Confirm a merged PR with a visible merge SHA flows into that commit; an open PR and an unplaced merged PR do not move.
3. Pause motion, select a node, and confirm the map/details update without a halo or camera transition.
4. Reload and confirm the user preference persists.
5. Enable reduced motion in the OS/browser and confirm it disables motion even when the saved preference is on.
6. Confirm the unplaced-history and partial-fetch notices are shown only when applicable.

## Spec coverage self-review

- Direction, colors, open-versus-merged behavior, and uncertain endpoints: Tasks 1-3.
- Bounded 20 merged PRs and 40-commit exact anchors: Tasks 1-2.
- Persistent toggle and all-canvas motion gating: Tasks 3-4.
- Reduced motion and accessible controls: Tasks 3-4.
- Partial API errors, unavailable merge anchors, and browser validation: Tasks 1-5.
- Existing branch colors, open counts, selection details, and local snapshots: Tasks 1-5.
