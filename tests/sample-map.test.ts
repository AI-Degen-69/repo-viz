import { expect, test } from 'bun:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { RepoMap } from '../src/components/repo-map'
import { describeRepo, SAMPLE_REPO } from '../src/lib/repo'
import { COMMIT_NODE_RADIUS, layoutTopology } from '../src/lib/topology'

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
    expect(end.y).toBeCloseTo(commit.y + COMMIT_NODE_RADIUS, 1)
    expect(end.x).toBeCloseTo(commit.x, 1)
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
  // The old sample phrased itself as a completed scan of the visitor's machine.
  expect(markup).not.toContain('10 open pull requests still on GitHub')
})
