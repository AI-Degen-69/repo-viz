import { expect, test } from 'bun:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { RepoMap } from '../src/components/repo-map'
import { describeRepo, SAMPLE_REPO } from '../src/lib/repo'
import { COMMIT_NODE_RADIUS, LABEL_WIDTH, layoutTopology } from '../src/lib/topology'

// The end point of a path is its last two numbers.
function endPoint(d: string): { x: number; y: number } {
  const numbers = d.match(/-?\d+(\.\d+)?/g)?.map(Number) ?? []
  return { x: numbers[numbers.length - 2]!, y: numbers[numbers.length - 1]! }
}

// Lines must stop on the rim of the node they meet, never at its centre.
test('every drawn line stops on the rim of its node', () => {
  const layout = layoutTopology(SAMPLE_REPO)

  for (const edge of layout.branchEdges) {
    const branch = layout.branches.find((item) => item.name === edge.branch)!
    const end = endPoint(edge.d)
    expect(Math.hypot(end.x - branch.headX, end.y - branch.y)).toBeCloseTo(7, 1)
  }
  for (const edge of layout.pullEdges) {
    const pull = layout.pulls.find((item) => item.number === edge.number)!
    const end = endPoint(edge.d)
    // An external PR ends on its own marker; an attached PR ends on its target rim.
    const rim = pull.external ? { x: pull.x, y: pull.y } : pull.target
    const distance = Math.hypot(end.x - rim.x, end.y - rim.y)
    expect(distance).toBeCloseTo(pull.external ? 0 : 7, 1)
  }
  for (const edge of layout.mergedPullEdges) {
    const pull = layout.mergedPulls.find((item) => item.number === edge.number)!
    const commit = layout.commits.find((item) => item.sha === pull.mergeCommitSha)!
    const end = endPoint(edge.d)
    expect(end.x).toBeCloseTo(commit.x, 1)
    // A marker above the commit meets its top rim, one below meets the bottom rim.
    const rim = pull.y < commit.y ? -COMMIT_NODE_RADIUS : COMMIT_NODE_RADIUS
    expect(end.y).toBeCloseTo(commit.y + rim, 1)
  }
})

// The bottom lane hangs below every branch, so its leader runs down past the
// labels of the branches below the spine. It must clear all of them.
test('the external PR lane clears every branch label below the spine', () => {
  const layout = layoutTopology(SAMPLE_REPO)
  const external = layout.pulls.filter((pull) => pull.external)
  expect(external.length).toBeGreaterThan(0)

  for (const pull of external) {
    for (const branch of layout.branches.filter((item) => item.y > layout.spineY)) {
      expect(pull.x).toBeGreaterThan(branch.headX + 14 + LABEL_WIDTH)
    }
  }
})

// A merged marker above its commit must not drag its leader through the commit
// caption that hangs below the commit.
test('a merged PR leader never crosses a commit caption', () => {
  const layout = layoutTopology(SAMPLE_REPO)

  for (const edge of layout.mergedPullEdges) {
    const pull = layout.mergedPulls.find((item) => item.number === edge.number)!
    const commit = layout.commits.find((item) => item.sha === pull.mergeCommitSha)!
    const caption = {
      x1: commit.x - 66,
      x2: commit.x + 66,
      y1: commit.y + 13,
      y2: commit.y + 27,
    }
    const numbers = edge.d.match(/-?\d+(\.\d+)?/g)?.map(Number) ?? []
    const points = Array.from({ length: numbers.length / 2 }, (_, index) => ({
      x: numbers[index * 2]!,
      y: numbers[index * 2 + 1]!,
    }))
    for (let index = 1; index < points.length; index += 1) {
      const from = points[index - 1]!
      const to = points[index]!
      for (let step = 0; step <= 20; step += 1) {
        const x = from.x + ((to.x - from.x) * step) / 20
        const y = from.y + ((to.y - from.y) * step) / 20
        const inside = x > caption.x1 && x < caption.x2 && y > caption.y1 && y < caption.y2
        expect(inside).toBe(false)
      }
    }
  }
})

// The page-load sample is the product's demo, so it must keep one example of
// each map state, including the local-snapshot states.
test('the page-load sample covers every map state', () => {
  const layout = layoutTopology(SAMPLE_REPO)
  const branches = layout.branches
  const worktrees = SAMPLE_REPO.local?.worktrees ?? []

  expect(SAMPLE_REPO.fullName).toBe('example-owner/example-repo')
  expect(branches.some((branch) => branch.protected)).toBe(true)
  expect(branches.some((branch) => branch.state === 'pr')).toBe(true)
  expect(branches.some((branch) => branch.state === 'draft')).toBe(true)
  expect(branches.some((branch) => branch.state === 'idle')).toBe(true)
  expect(branches.some((branch) => branch.stale)).toBe(true)
  expect(branches.some((branch) => !branch.exact)).toBe(true)
  expect(branches.some((branch) => branch.prNumbers.length > 2)).toBe(true)
  expect(layout.pulls.some((pull) => pull.external)).toBe(true)
  expect(layout.pulls.some((pull) => !pull.target.known)).toBe(true)
  expect(layout.mergedPulls.length).toBeGreaterThan(0)

  expect(layout.checkouts.some((checkout) => checkout.side === 0)).toBe(true)
  expect(layout.checkouts.some((checkout) => checkout.worktrees === 2)).toBe(true)
  expect(worktrees.some((worktree) => worktree.bare)).toBe(true)
  expect(worktrees.some((worktree) => worktree.detached)).toBe(true)
  expect(worktrees.some((worktree) => worktree.locked)).toBe(true)
  expect(worktrees.some((worktree) => worktree.prunable)).toBe(true)
  expect(describeRepo(SAMPLE_REPO).sentences.join(' ')).toContain('local worktrees')
})

// The first visit is the product's invitation, not a report on the visitor's
// machine. The sample may label itself local, but it must keep the invite line.
test('the sample map keeps the paste-a-link invite instead of a scanned line', () => {
  const markup = renderToStaticMarkup(
    createElement(RepoMap, { repo: SAMPLE_REPO, live: false, sample: true, fetchedAt: null, notice: null }),
  )

  expect(markup).toContain('Sample local repository map')
  expect(markup).toContain('Paste a link above to map a real repository')
  expect(markup).toContain('Sample data')
  // The old sample phrased itself as a completed scan of the visitor's machine.
  expect(markup).not.toContain('10 open pull requests still on GitHub')
  expect(markup.toLowerCase()).not.toContain('scanned just now')
})
