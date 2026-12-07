import { expect, test } from 'bun:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { TopologyCanvas } from '../src/components/topology-canvas'
import { getBranchColor } from '../src/lib/branch-color'
import { mergeLocalSnapshot, summarizeSnapshot, SnapshotError } from '../src/lib/local-snapshot'
import { COMMIT_NODE_RADIUS, layoutTopology, REMOTE_HEAD_CARD_WIDTH } from '../src/lib/topology'
import { handleTopologyWheel } from '../src/lib/topology-wheel'
import { shortSha, type RepoBranch, type RepoMergedPullRequest, type RepoModel } from '../src/lib/repo'

const NOW = '2026-11-27T12:00:00.000Z'
const daysAgo = (days: number) => new Date(Date.parse(NOW) - days * 86_400_000).toISOString()

function repo(branches: RepoBranch[], extra: Partial<RepoModel> = {}): RepoModel {
  return {
    owner: 'acme',
    name: 'atlas',
    fullName: 'acme/atlas',
    description: null,
    htmlUrl: 'https://github.com/acme/atlas',
    homepage: null,
    avatarUrl: '',
    stars: 0,
    forks: 0,
    watchers: 0,
    openIssues: 0,
    language: 'TypeScript',
    license: 'MIT',
    topics: [],
    defaultBranch: 'main',
    createdAt: daysAgo(400),
    pushedAt: daysAgo(1),
    sizeKb: 100,
    archived: false,
    fork: false,
    isPrivate: false,
    cloneUrl: 'https://github.com/acme/atlas.git',
    branches,
    pullRequests: [],
    languages: [],
    contributors: [],
    commits: [
      {
        sha: 'a'.repeat(40),
        message: 'Third commit',
        author: 'ada',
        avatarUrl: '',
        date: daysAgo(1),
        url: '',
      },
      {
        sha: 'b'.repeat(40),
        message: 'Second commit',
        author: 'ada',
        avatarUrl: '',
        date: daysAgo(2),
        url: '',
      },
      {
        sha: 'c'.repeat(40),
        message: 'First commit',
        author: 'ada',
        avatarUrl: '',
        date: daysAgo(3),
        url: '',
      },
    ],
    commitActivity: new Array(12).fill(0),
    ...extra,
  }
}

const branch = (name: string, sha: string, extra: Partial<RepoBranch> = {}): RepoBranch => ({
  name,
  sha,
  isDefault: name === 'main',
  protected: false,
  pullRequests: [],
  ...extra,
})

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

test('ordinary wheel scrolls the page without changing the topology view', () => {
  let prevented = false
  const views: Array<{ x: number; y: number; k: number }> = []
  const pageDeltas: Array<{ x: number; y: number }> = []
  const handled = handleTopologyWheel(
    {
      ctrlKey: false,
      clientX: 60,
      clientY: 70,
      deltaX: 0,
      deltaY: 100,
      deltaMode: 0,
      preventDefault: () => {
        prevented = true
      },
    },
    { left: 10, top: 20 },
    { x: 10, y: 20, k: 1 },
    (zoom) => Math.min(2.6, Math.max(0.06, zoom)),
    (view) => views.push(view),
    (event) => pageDeltas.push({ x: event.deltaX, y: event.deltaY }),
  )

  expect(handled).toBe(false)
  expect(prevented).toBe(true)
  expect(pageDeltas).toEqual([{ x: 0, y: 100 }])
  expect(views).toHaveLength(0)
})

test('Ctrl+wheel zooms around the pointer and prevents the browser default', () => {
  let prevented = false
  const views: Array<{ x: number; y: number; k: number }> = []
  const handled = handleTopologyWheel(
    {
      ctrlKey: true,
      clientX: 60,
      clientY: 70,
      deltaX: 0,
      deltaY: -100,
      deltaMode: 0,
      preventDefault: () => {
        prevented = true
      },
    },
    { left: 10, top: 20 },
    { x: 10, y: 20, k: 1 },
    (zoom) => Math.min(2.6, Math.max(0.06, zoom)),
    (view) => views.push(view),
    () => {},
  )

  expect(handled).toBe(true)
  expect(prevented).toBe(true)
  expect(views).toHaveLength(1)
  expect(views[0]?.k).toBeCloseTo(Math.exp(0.16))
  expect(views[0]?.x).toBeCloseTo(50 - 40 * Math.exp(0.16))
  expect(views[0]?.y).toBeCloseTo(50 - 30 * Math.exp(0.16))
})

test('Ctrl+wheel respects the map zoom limit', () => {
  const views: Array<{ x: number; y: number; k: number }> = []
  handleTopologyWheel(
    {
      ctrlKey: true,
      clientX: 0,
      clientY: 0,
      deltaX: 0,
      deltaY: -1000,
      deltaMode: 0,
      preventDefault: () => {},
    },
    { left: 0, top: 0 },
    { x: 0, y: 0, k: 2.5 },
    (zoom) => Math.min(2.6, Math.max(0.06, zoom)),
    (view) => views.push(view),
    () => {},
  )

  expect(views[0]?.k).toBe(2.6)
})

test('every count and name in the layout comes from the one repository passed in', () => {
  const first = repo([branch('main', 'a'.repeat(40)), branch('feature/a', 'x'.repeat(40))])
  const second = repo([branch('main', 'a'.repeat(40)), branch('fix/b', 'y'.repeat(40)), branch('chore/c', 'z'.repeat(40))], {
    owner: 'other',
    name: 'project',
    fullName: 'other/project',
  })

  const a = layoutTopology(first)
  const b = layoutTopology(second)

  expect(a.defaultBranch).toBe('main')
  expect(a.counts.branches).toBe(2)
  expect(a.branches.map((node) => node.name)).toEqual(['feature/a'])
  expect(a.head.name).toBe('main')

  expect(b.counts.branches).toBe(3)
  expect(b.branches.map((node) => node.name).sort()).toEqual(['chore/c', 'fix/b'])
  // Names never leak between the two layouts.
  expect(b.branches.some((node) => node.name === 'feature/a')).toBe(false)
  expect(a.branches.some((node) => node.name === 'fix/b')).toBe(false)
})

test('a large repository starts with a readable subset and expands to all branches', () => {
  const branches = [branch('main', 'a'.repeat(40))]
  for (let index = 0; index < 100; index += 1) {
    branches.push(branch(`feature/branch-${String(index).padStart(3, '0')}`, `${index}`.padStart(40, '0')))
  }
  const big = repo(branches)

  const collapsed = layoutTopology(big)
  expect(collapsed.counts.branches).toBe(101)
  expect(collapsed.collapsible).toBe(true)
  expect(collapsed.branches.length).toBeLessThan(101)
  // One default branch plus the drawn subset plus the hidden remainder.
  expect(collapsed.branches.length + collapsed.hiddenBranches + 1).toBe(101)

  const expanded = layoutTopology(big, { expanded: true })
  expect(expanded.hiddenBranches).toBe(0)
  expect(expanded.branches).toHaveLength(100)

  for (const layout of [collapsed, expanded]) {
    for (const node of layout.branches.filter((branchNode) => !branchNode.exact)) {
      expect(node.forkX).toBeNull()
      expect(node.unknownOriginX).not.toBeNull()
      const labelWidth = Math.min(268, 78 + node.name.length * 6.3)
      expect(layout.width).toBeGreaterThanOrEqual(node.headX + Math.floor(labelWidth))
    }
  }

  // A small repository has nothing to collapse.
  expect(layoutTopology(repo([branch('main', 'a'.repeat(40)), branch('feature/a', 'b'.repeat(40))])).collapsible).toBe(
    false,
  )
})

test('a branch head that is a fetched commit is exact; one that is not is explicitly approximate', () => {
  const layout = layoutTopology(
    repo([
      branch('main', 'a'.repeat(40)),
      branch('release/2.4', 'b'.repeat(40)),
      branch('feature/unknown', 'f'.repeat(40)),
    ]),
  )

  const exact = layout.branches.find((node) => node.name === 'release/2.4')
  const approximate = layout.branches.find((node) => node.name === 'feature/unknown')

  expect(exact?.exact).toBe(true)
  expect(approximate?.exact).toBe(false)
  expect(layout.counts.approximate).toBe(1)
  expect(layout.branchEdges.find((edge) => edge.branch === 'feature/unknown')?.dashed).toBe(true)
  expect(layout.branchEdges.find((edge) => edge.branch === 'release/2.4')?.dashed).toBe(false)
})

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
  // The line starts at the unknown marker's rim and stops at the branch rim.
  expect(edgeA?.d).toBe(
    `M ${Number(unknownA?.unknownOriginX) + 10} ${unknownA?.y} L ${Number(unknownA?.headX) - 7} ${unknownA?.y}`,
  )
  expect(edgeB?.d).toBe(
    `M ${Number(unknownB?.unknownOriginX) + 10} ${unknownB?.y} L ${Number(unknownB?.headX) - 7} ${unknownB?.y}`,
  )
  expect(edgeA?.dashed).toBe(true)
  expect(edgeB?.dashed).toBe(true)
  expect(layout.width).toBeGreaterThan((unknownA?.headX ?? 0) + 150)
})

test('places merged pull requests only at exact visible commit anchors', () => {
  const featured = repo([branch('main', 'a'.repeat(40))], {
    pullRequests: [
      {
        number: 7,
        title: 'Open change',
        author: 'ada',
        avatarUrl: '',
        head: 'outside:topic',
        base: 'main',
        draft: false,
        createdAt: daysAgo(2),
        updatedAt: daysAgo(1),
        url: 'https://github.com/acme/atlas/pull/7',
        comments: 0,
        labels: [],
      },
    ],
    mergedPullRequests: [
      mergedPull(41, 'a'.repeat(40)),
      mergedPull(43, 'a'.repeat(40)),
      mergedPull(42, 'missing-sha'),
    ],
  })
  const layout = layoutTopology(featured)
  const commit = layout.commits.find((item) => item.sha === 'a'.repeat(40))

  expect(layout.mergedPulls.map((pull) => pull.number)).toEqual([41, 43])
  expect(layout.mergedPulls[0]?.x).toBe(commit?.x)
  expect(layout.mergedPulls[0]?.y).not.toBe(layout.mergedPulls[1]?.y)
  expect(layout.mergedPullEdges).toHaveLength(2)
  expect(layout.unplacedMergedPulls).toBe(1)
  expect(layout.counts.pulls).toBe(featured.pullRequests.length)
})

test('at most two pull-request markers per branch, with no edge to a hidden marker', () => {
  const pulls = Array.from({ length: 4 }, (_, index) => ({
    number: index + 1,
    title: `Pull ${index + 1}`,
    author: 'ada',
    avatarUrl: '',
    head: 'acme:feature/a',
    base: 'main',
    draft: false,
    createdAt: daysAgo(4),
    updatedAt: daysAgo(index + 1),
    url: `https://github.com/acme/atlas/pull/${index + 1}`,
    comments: 0,
    labels: [],
  }))
  const featured = repo([branch('main', 'a'.repeat(40)), branch('feature/a', 'b'.repeat(40), { pullRequests: [1, 2, 3, 4] })], {
    pullRequests: pulls,
  })

  const layout = layoutTopology(featured)
  expect(layout.pulls).toHaveLength(2)
  expect(layout.pullEdges).toHaveLength(2)
  expect(layout.branches[0]?.prNumbers).toHaveLength(4)
})

test('labels reserve room to the right of the longest branch name', () => {
  const longName = 'feature/a-very-long-branch-name-that-would-otherwise-clip'
  const layout = layoutTopology(repo([branch('main', 'a'.repeat(40)), branch(longName, 'b'.repeat(40))]))
  const node = layout.branches.find((item) => item.name === longName)

  expect(node).toBeDefined()
  expect(layout.width).toBeGreaterThan((node?.headX ?? 0) + 150)
})

// Geometry guard: a two-line label is 36px tall and a marker is 20px tall, so
// their centres must stay 28px apart. This must hold for any repo: long names,
// many branches, many pull requests, many merges.
test('labels and markers never overlap whatever the repository contains', () => {
  const names = Array.from({ length: 18 }, (_, index) => `branch-${index}-with-a-long-descriptive-name`)
  const pulls = names.flatMap((name, index) =>
    [0, 1, 2].map((slot) => ({
      number: index * 3 + slot + 1,
      title: `Pull ${index}-${slot}`,
      author: 'ada',
      avatarUrl: '',
      head: `acme:${name}`,
      base: 'main',
      draft: false,
      createdAt: daysAgo(4),
      updatedAt: daysAgo(slot + 1),
      url: `https://github.com/acme/atlas/pull/${index * 3 + slot + 1}`,
      comments: 0,
      labels: [],
    })),
  )
  pulls.push({ ...pulls[0]!, number: 999, head: 'acme:branch-not-on-this-map' })

  const layout = layoutTopology(
    repo(
      [branch('main', 'a'.repeat(40)), ...names.map((name, index) => branch(name, String(index).repeat(40), { pullRequests: pulls.slice(index * 3, index * 3 + 3).map((pull) => pull.number) }))],
      {
        pullRequests: pulls,
        mergedPullRequests: [1, 2, 3, 4, 5].map((number) => mergedPull(number, 'a'.repeat(40))),
      },
    ),
  )

  const CENTRES = 30 // half a branch label plus half a marker pill
  for (const pull of layout.pulls) {
    for (const node of layout.branches) {
      expect(Math.abs(pull.y - node.y) >= CENTRES).toBe(true)
    }
  }
  for (const pull of layout.mergedPulls) {
    const commit = layout.commits.find((item) => item.sha === pull.mergeCommitSha)
    expect(commit).toBeDefined()
    const centre = commit?.y ?? 0
    // Above the commit the marker must clear the Remote HEAD card (46px up).
    // Below it must clear the caption (27px down). Neither may cover the other.
    const clearance = pull.y < centre ? pull.y - 12 - (centre - 46) : pull.y - 12 - (centre + 27)
    expect(clearance).toBeGreaterThanOrEqual(0)
  }
  const footer = Math.max(
    ...layout.pulls.map((pull) => pull.y + 10),
    ...layout.mergedPulls.map((pull) => pull.y + 12),
    ...layout.branches.map((node) => node.y + 18),
    layout.spineY + 28,
  )
  for (const checkout of layout.checkouts.filter((item) => item.side === 0)) {
    expect(checkout.y).toBeGreaterThan(footer)
  }
  expect(layout.mergedPulls).toHaveLength(2)
  expect(layout.unplacedMergedPulls).toBe(3)
})

test('anchors Remote HEAD to the latest default-branch commit', () => {
  const layout = layoutTopology(repo([branch('main', 'a'.repeat(20))]))
  const headCommit = layout.commits.find((commit) => commit.isHead)

  expect(headCommit).toBeDefined()
  expect(layout.head.x).toBe(headCommit?.x)
})

test('moves a branch out of the Remote HEAD card area', () => {
  const layout = layoutTopology(
    repo([branch('main', 'a'.repeat(20)), branch('feature/near-head', 'c'.repeat(40))]),
  )
  const nearHead = layout.branches.find((item) => item.name === 'feature/near-head')

  expect(nearHead).toBeDefined()
  expect(nearHead?.side).toBe(1)
  expect(nearHead?.y).toBeGreaterThan(layout.spineY)
})

test('places external pull-request markers clear of the card and the branch lanes', () => {
  const layout = layoutTopology(
    repo([branch('main', 'a'.repeat(20))], {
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
  expect(externalPull?.x).toBe(layout.head.x + 140)
  expect(externalPull?.y).toBeGreaterThan(layout.spineY)
  expect(externalPull?.target.x).toBe(layout.head.x)
})

test('reserves right-side canvas space for the Remote HEAD card', () => {
  const layout = layoutTopology(repo([branch('main', 'a'.repeat(40))]))

  expect(layout.width).toBeGreaterThanOrEqual(layout.head.x + 140)
})

test('a snapshot for the same repository merges local facts and keeps GitHub pull requests', () => {
  const remote = repo(
    [branch('main', 'a'.repeat(40)), branch('feature/a', 'b'.repeat(40))],
    {
      pullRequests: [
        {
          number: 7,
          title: 'Feature A',
          author: 'ada',
          avatarUrl: '',
          head: 'acme:feature/a',
          base: 'main',
          draft: false,
          createdAt: daysAgo(4),
          updatedAt: daysAgo(2),
          url: 'https://github.com/acme/atlas/pull/7',
          comments: 1,
          labels: [],
        },
      ],
    },
  )
  remote.branches[1]!.pullRequests = [7]

  const localSnapshot = repo(
    [
      branch('main', 'a'.repeat(40), { upstream: 'origin/main', ahead: 0, behind: 0 }),
      branch('feature/a', 'e'.repeat(40), { upstream: 'origin/feature/a', ahead: 3, behind: 1 }),
      branch('spike/local', 'f'.repeat(40), { upstream: null }),
    ],
    {
      pullRequests: [],
      local: {
        scannedAt: NOW,
        root: 'C:\\work\\atlas',
        upstream: 'origin/main',
        stashes: 2,
        dirtyFiles: [{ path: 'src/a.ts', status: 'M' }],
        worktrees: [
          {
            path: 'C:\\work\\atlas',
            branch: 'main',
            head: 'a'.repeat(40),
            detached: false,
            bare: false,
            locked: null,
            prunable: false,
            dirty: 1,
            files: [{ path: 'src/a.ts', status: 'M' }],
            ahead: 0,
            behind: 0,
            lastCommit: daysAgo(1),
          },
          {
            path: 'C:\\work\\atlas-feature',
            branch: 'feature/a',
            head: 'e'.repeat(40),
            detached: false,
            bare: false,
            locked: null,
            prunable: false,
            dirty: 0,
            files: [],
            ahead: 3,
            behind: 1,
            lastCommit: daysAgo(1),
          },
        ],
      },
    },
  )

  const merged = mergeLocalSnapshot(remote, localSnapshot)

  expect(merged.fullName).toBe('acme/atlas')
  expect(merged.pullRequests).toHaveLength(1)
  expect(merged.branches.map((item) => item.name).sort()).toEqual(['feature/a', 'main', 'spike/local'])
  expect(merged.branches.find((item) => item.name === 'feature/a')?.ahead).toBe(3)
  expect(merged.branches.find((item) => item.name === 'spike/local')?.upstream).toBeNull()
  expect(merged.local?.worktrees).toHaveLength(2)

  const summary = summarizeSnapshot(merged)
  expect(summary.branches).toBe(3)
  expect(summary.worktrees).toBe(2)
  expect(summary.checkout).toBe('main')
  expect(summary.modifiedFiles).toBe(1)
  expect(summary.unpushedCommits).toBe(3)

  const layout = layoutTopology(merged)
  expect(layout.checkouts.length).toBeGreaterThan(0)
  expect(layout.checkouts.some((checkout) => checkout.branch === 'main')).toBe(true)
  expect(layout.branches.find((item) => item.name === 'feature/a')?.local).toBe(true)
})

test('a snapshot for a different repository is refused instead of merged', () => {
  const remote = repo([branch('main', 'a'.repeat(40))])
  const other = repo([branch('main', 'a'.repeat(40))], { owner: 'other', name: 'project', fullName: 'other/project' })

  expect(() => mergeLocalSnapshot(remote, other)).toThrow(SnapshotError)
  expect(() => mergeLocalSnapshot(remote, other)).toThrow('other/project')
})

test('local checkout markers appear only when a snapshot is attached', () => {
  const plain = repo([branch('main', 'a'.repeat(40)), branch('feature/a', 'b'.repeat(40))])
  expect(layoutTopology(plain).checkouts).toHaveLength(0)

  const local = repo([branch('main', 'a'.repeat(40)), branch('feature/a', 'b'.repeat(40))], {
    local: {
      scannedAt: NOW,
      root: '/work/atlas',
      upstream: 'origin/main',
      stashes: 0,
      dirtyFiles: [],
      worktrees: [
        {
          path: '/work/atlas',
          branch: 'main',
          head: 'a'.repeat(40),
          detached: false,
          bare: false,
          locked: null,
          prunable: false,
          dirty: 0,
          files: [],
          ahead: 0,
          behind: 0,
          lastCommit: daysAgo(1),
        },
      ],
    },
  })

  const layout = layoutTopology(local)
  expect(layout.checkouts).toHaveLength(1)
  expect(layout.checkouts[0]?.branch).toBe('main')
})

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
    /<button\b(?=[^>]*aria-label="Branch feature\/inline-checkout[^"]*")[^>]*>[\s\S]*?<\/button>/,
  )?.[0]
  const visibleBranchText = branchButton?.replace(/<[^>]*>/g, ' ') ?? ''
  const visibleText = markup.replace(/<[^>]*>/g, ' ')
  const branchColor = getBranchColor(branchName, 'main')
  const defaultColor = getBranchColor('main', 'main')

  expect(markup).not.toContain('You are here')
  expect(branchButton).toBeDefined()
  expect(markup).toContain(`stroke="${branchColor}"`)
  expect(branchButton).toContain(`color:${branchColor}`)
  expect(markup).toContain(`color:${defaultColor}`)
  expect(branchButton).toContain('aria-label="Branch feature/inline-checkout, Local checkout"')
  expect(branchButton).toContain('Local checkout')
  expect(branchButton).toContain('1 file')
  expect(branchButton).toContain('2 worktrees')
  expect(branchButton).toContain('2 unpushed')
  expect(visibleBranchText.match(/feature\/inline-checkout/g)).toHaveLength(1)
  expect(markup).toContain('detached HEAD')
  expect(visibleText.match(/Local checkout/g)).toHaveLength(3)
})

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
  expect(markup).toContain('data-unknown-origin-label="true"')
  expect(markup).toContain('absolute right-3 top-12')
  expect(markup).toContain('data-unknown-origin="feature/unknown"')
  expect(pathFor('feature/unknown')).toContain('stroke-dasharray="3 7"')
  expect(pathFor('feature/exact')).not.toContain('stroke-dasharray')
})

test('renders topology motion as enabled by default', () => {
  const markup = renderToStaticMarkup(
    createElement(TopologyCanvas, {
      repo: repo([branch('main', 'a'.repeat(40))]),
      live: false,
      fetchedAt: null,
    }),
  )

  expect(markup).toContain('aria-label="Topology motion"')
  expect(markup).toContain('<span>Motion</span>')
  expect(markup).toContain('aria-pressed="true"')
  expect(markup).toContain('data-motion="on"')
  expect(markup).toContain('Ctrl + scroll to zoom')
})

test('direction arrows sit at quartiles and never under a node', () => {
  const featured = repo(
    [branch('main', 'a'.repeat(40)), branch('feature/exact', 'b'.repeat(40), { pullRequests: [7] })],
    {
      pullRequests: [
        {
          number: 7,
          title: 'Open change',
          author: 'ada',
          avatarUrl: '',
          head: 'acme:feature/exact',
          base: 'main',
          draft: false,
          createdAt: daysAgo(2),
          updatedAt: daysAgo(1),
          url: 'https://github.com/acme/atlas/pull/7',
          comments: 0,
          labels: [],
        },
      ],
      mergedPullRequests: [mergedPull(41, 'a'.repeat(40))],
    },
  )
  const layout = layoutTopology(featured)
  // The spine stops at the newest commit's rim, not at its centre.
  const span = layout.endX - COMMIT_NODE_RADIUS - layout.startX

  expect(layout.spineArrows.map((arrow) => Math.round(arrow.x))).toEqual(
    [0.25, 0.5, 0.75].map((fraction) => Math.round(layout.startX + span * fraction)),
  )
  expect(layout.spineArrows.every((arrow) => arrow.y === layout.spineY)).toBe(true)

  for (const edge of [...layout.branchEdges, ...layout.pullEdges]) {
    // A cue is dropped only when the short line gives it no room.
    expect(edge.arrows.length).toBeGreaterThan(0)
    expect(edge.arrows.length).toBeLessThanOrEqual(3)
    for (const arrow of edge.arrows) expect(Number.isFinite(arrow.angle)).toBe(true)
  }
  for (const edge of layout.mergedPullEdges) {
    // A merged marker sits right under its commit caption, so its 44px leader
    // may have no clear room at all.
    expect(edge.arrows.length).toBeLessThanOrEqual(3)
  }
  const nodeCenters = [
    ...layout.commits.map((commit) => ({ x: commit.x, y: commit.y })),
    ...layout.branches.map((branch) => ({ x: branch.headX, y: branch.y })),
    ...layout.branches
      .filter((branch) => branch.unknownOriginX !== null)
      .map((branch) => ({ x: branch.unknownOriginX as number, y: branch.y })),
  ]
  const textBoxes = [
    ...layout.commits.map((commit) => ({
      x1: commit.x - 66,
      x2: commit.x + 66,
      y1: commit.y + 13,
      y2: commit.y + 27,
    })),
    ...layout.branches.map((branch) => ({
      x1: branch.headX + 14,
      x2: branch.headX + 282,
      y1: branch.y - 18,
      y2: branch.y + 18,
    })),
  ]
  for (const arrow of [
    ...layout.spineArrows,
    ...layout.branchEdges.flatMap((edge) => edge.arrows),
    ...layout.pullEdges.flatMap((edge) => edge.arrows),
    ...layout.mergedPullEdges.flatMap((edge) => edge.arrows),
  ]) {
    for (const node of nodeCenters) {
      expect(Math.hypot(arrow.x - node.x, arrow.y - node.y)).toBeGreaterThanOrEqual(15)
    }
    for (const box of textBoxes) {
      const inside = (x: number, y: number) => x > box.x1 - 6 && x < box.x2 + 6 && y > box.y1 - 6 && y < box.y2 + 6
      expect(inside(arrow.x, arrow.y)).toBe(false)
    }
  }
  for (const edge of layout.branchEdges) {
    const node = layout.branches.find((branch) => branch.name === edge.branch)!
    for (const arrow of edge.arrows) {
      expect(Math.hypot(arrow.x - node.headX, arrow.y - node.y)).toBeGreaterThan(10)
    }
  }

  const markup = renderToStaticMarkup(
    createElement(TopologyCanvas, { repo: featured, live: false, fetchedAt: null }),
  )
  expect(markup).not.toContain('marker-end')
})

test('every line carries its own looping direction arrows while motion is on', () => {
  const featured = repo(
    [
      branch('main', 'a'.repeat(40)),
      branch('feature/exact', 'b'.repeat(40), { pullRequests: [7] }),
      branch('feature/approx', 'x'.repeat(40)),
    ],
    {
      pullRequests: [
        {
          number: 7,
          title: 'Open change',
          author: 'ada',
          avatarUrl: '',
          head: 'acme:feature/exact',
          base: 'main',
          draft: false,
          createdAt: daysAgo(2),
          updatedAt: daysAgo(1),
          url: 'https://github.com/acme/atlas/pull/7',
          comments: 0,
          labels: [],
        },
      ],
      mergedPullRequests: [mergedPull(41, 'a'.repeat(40)), mergedPull(42, 'missing-sha')],
    },
  )
  const markup = renderToStaticMarkup(
    createElement(TopologyCanvas, { repo: featured, live: false, fetchedAt: null }),
  )
  const flows = [...markup.matchAll(/data-flow="([^"]+)"/g)].map((match) => match[1]!)

  expect(flows).toContain('timeline')
  expect(flows).toContain('branch:feature/exact')
  expect(flows).toContain('open-pull:7')
  expect(flows).toContain('merged-pull:41')

  // Every drawn line gets its own travelling arrowheads, and they never stop.
  for (const flow of flows) expect(markup).toContain(`data-flow-arrow="${flow}"`)
  expect(markup).toContain('repeatCount="indefinite"')
  expect(markup).not.toContain('repeatCount="1"')
  expect(markup).not.toContain('data-flow-marker')
  expect(markup).toContain('Merged PR #41')
  expect(markup).toContain('Merged PRs without room on the map are not drawn.')

  const fullyPlacedMarkup = renderToStaticMarkup(
    createElement(TopologyCanvas, {
      repo: { ...featured, mergedPullRequests: [mergedPull(41, 'a'.repeat(40))] },
      live: false,
      fetchedAt: null,
    }),
  )
  expect(fullyPlacedMarkup).not.toContain('Recent merged PRs without a visible merge commit are not drawn.')
})

// One formatter decides how a SHA is shortened, and an empty SHA has no short
// form to print. The canvas, the branch table and the commit list read it, so
// the rule is asserted once here instead of being compensated for at a call.
test('an empty commit SHA prints one placeholder, not a blank cell', () => {
  expect(shortSha('')).toBe('—')
  expect(shortSha('abcdef1234')).toBe('abcdef1')

  // A clone with no commits has no SHA for its head at all.
  expect(layoutTopology(repo([branch('main', '')], { commits: [] })).head.short).toBe('—')

  // Every short SHA on the map comes from the one formatter.
  const layout = layoutTopology(repo([branch('main', ''), branch('feat/x', 'b'.repeat(40))]))
  for (const node of layout.branches) expect(node.short).toBe(shortSha(node.sha))
  expect(layout.branches.map((node) => node.short)).toContain('bbbbbbb')
})
