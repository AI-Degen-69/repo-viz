// Turns the RepoModel into a deterministic map of the repository's Git shape.
//
// Everything drawn on the canvas comes from this file, and everything in this
// file comes from RepoModel. Two rules keep it honest:
//
// 1. A branch only gets an exact fork point when its head SHA is one of the
//    commits we actually fetched for the default branch. That is a real fact
//    from the data, not a guess.
// 2. Every other branch is placed in a non-temporal unknown-origin gutter and
//    drawn with a dashed connector. GitHub's branch list has no merge-base, so
//    the map does not invent a fork point on the timeline.

import { shortSha, type RepoMergedPullRequest, type RepoModel, type RepoPullRequest } from './repo'

export type TopologySelection =
  | { kind: 'branch'; name: string }
  | { kind: 'commit'; sha: string }
  | { kind: 'pull'; number: number }

export type TopologyCommitNode = {
  id: string
  sha: string
  short: string
  message: string
  author: string
  date: string
  url: string
  x: number
  y: number
  isHead: boolean
}

export type TopologyBranchNode = {
  id: string
  name: string
  sha: string
  short: string
  side: -1 | 1
  forkX: number | null
  unknownOriginX: number | null
  headX: number
  y: number
  exact: boolean
  protected: boolean
  prNumbers: number[]
  lastUpdate: string | null
  stale: boolean
  state: 'pr' | 'draft' | 'idle'
  // From a merged local snapshot only. GitHub has no ahead/behind per branch.
  upstream: string | null
  ahead: number
  behind: number
  local: boolean
}

export type TopologyPullTarget = {
  x: number
  y: number
  name: string
  known: boolean
}

export type TopologyPullNode = {
  id: string
  number: number
  pr: RepoPullRequest
  x: number
  y: number
  branch: string | null
  external: boolean
  target: TopologyPullTarget
}

export type TopologyMergedPullNode = {
  id: string
  number: number
  pr: RepoMergedPullRequest
  x: number
  y: number
  mergeCommitSha: string
}

export type TopologyArrow = {
  x: number
  y: number
  angle: number
}

export type TopologyEdge = {
  id: string
  d: string
  dashed: boolean
  arrows: TopologyArrow[]
  branch?: string
  number?: number
}

export type TopologyBranchEdge = Omit<TopologyEdge, 'branch'> & {
  branch: string
}

export type TopologyHead = {
  x: number
  y: number
  name: string
  short: string
  message: string
  date: string
  protected: boolean
}

// A local checkout comes only from a snapshot. It is never implied by a
// GitHub map, and it is never the same thing as the remote HEAD or the
// viewing position.
export type TopologyCheckout = {
  id: string
  branch: string | null
  x: number
  y: number
  side: -1 | 0 | 1
  worktrees: number
  dirty: number
  ahead: number
}

export type TopologyLayout = {
  width: number
  height: number
  spineY: number
  startX: number
  endX: number
  defaultBranch: string
  spineArrows: TopologyArrow[]
  head: TopologyHead
  commits: TopologyCommitNode[]
  branches: TopologyBranchNode[]
  pulls: TopologyPullNode[]
  mergedPulls: TopologyMergedPullNode[]
  branchEdges: TopologyBranchEdge[]
  pullEdges: TopologyEdge[]
  mergedPullEdges: TopologyEdge[]
  unplacedMergedPulls: number
  checkouts: TopologyCheckout[]
  historyKnown: boolean
  // True when the repository holds more branches than the readable subset.
  collapsible: boolean
  hiddenBranches: number
  hiddenPulls: number
  counts: {
    branches: number
    pulls: number
    approximate: number
  }
}

export type TopologyOptions = {
  // Progressive disclosure: large repositories start with a readable subset
  // and the canvas offers to draw the rest on request.
  expanded?: boolean
}

const LANE_OFFSET = 120
const BRANCH_RUN = 236
const COMMIT_GAP = 138
const TIMELINE_START = 224
export const REMOTE_HEAD_CARD_WIDTH = 248
export const REMOTE_HEAD_CARD_HEIGHT = 144
export const REMOTE_HEAD_SPINE_GAP = 46
export const REMOTE_HEAD_NODE_CLEARANCE = 12
export const REMOTE_HEAD_CARD_RIGHT_ROOM = 140
const RIGHT_ROOM = REMOTE_HEAD_CARD_RIGHT_ROOM
const VISIBLE_BRANCHES = 18
const MAX_PULL_MARKERS = 2
// These numbers mirror the rendered boxes. The branch label is a fixed-height
// two-line block and pull markers hang outward from it, so the lane gap is
// derived from their sizes instead of hand-tuned. Labels can then never touch
// the next lane's labels or markers, whatever names a repository has.
export const LABEL_HEIGHT = 36
// The pill is 18px of line box plus 4px padding and a 2px border.
const PULL_MARKER_HEIGHT = 24
const PULL_MARKER_OFFSET = LABEL_HEIGHT / 2 + PULL_MARKER_HEIGHT / 2 + 8 // first marker clears the label
const PULL_MARKER_STEP = PULL_MARKER_HEIGHT + 6
const PULL_MARKER_ROOM = 240
const LANE_GAP =
  PULL_MARKER_OFFSET + (MAX_PULL_MARKERS - 1) * PULL_MARKER_STEP + PULL_MARKER_HEIGHT / 2 + LABEL_HEIGHT / 2 + 8
// A merged marker above the commit clears the Remote HEAD card, which ends
// 46px above the spine. Below the commit it clears the caption instead.
const MERGED_PULL_UP_OFFSET = 32
const MERGED_PULL_DOWN_OFFSET = 44
const MERGED_PULL_STEP = PULL_MARKER_HEIGHT + 4
const MERGED_PULLS_PER_COMMIT = 2
const EXTERNAL_PULL_OFFSET =
  PULL_MARKER_OFFSET + (MAX_PULL_MARKERS - 1) * PULL_MARKER_STEP + PULL_MARKER_HEIGHT + 8
const EXTERNAL_PULL_STEP = 30
// Spine checkouts sit below the external pull lane, clear of every branch
// label and every marker.
const SPINE_CHECKOUT_OFFSET = EXTERNAL_PULL_OFFSET + 3 * EXTERNAL_PULL_STEP + 6
const STALE_MS = 30 * 86_400_000

// The branch leaves the spine with a short curve, then runs to its head.
type EdgePoint = { x: number; y: number }
type EdgeCurve = { p0: EdgePoint; c1: EdgePoint; c2: EdgePoint; p1: EdgePoint }

// Every line stops at the rim of the node it meets. The radii mirror the
// rendered circles: 13px branch dot, 11px commit dot, 20px unknown marker.
export const COMMIT_NODE_RADIUS = 7
const BRANCH_NODE_RADIUS = 7
const UNKNOWN_NODE_RADIUS = 10

function branchCurve(forkX: number, spineY: number, laneY: number): EdgeCurve {
  return {
    p0: { x: forkX + BRANCH_NODE_RADIUS, y: spineY },
    c1: { x: forkX + 38, y: spineY },
    c2: { x: forkX + 42, y: laneY },
    p1: { x: forkX + 86, y: laneY },
  }
}

function branchEdgeGeometry(branch: TopologyBranchNode, spineY: number): { d: string; points: EdgePoint[] } {
  if (branch.forkX !== null) {
    const curve = branchCurve(branch.forkX, spineY, branch.y)
    return {
      d: `${pathFromCurve(curve)} L ${branch.headX - BRANCH_NODE_RADIUS} ${branch.y}`,
      points: [...curvePoints(curve), { x: branch.headX - BRANCH_NODE_RADIUS, y: branch.y }],
    }
  }
  if (branch.unknownOriginX === null) {
    throw new Error(`Missing unknown origin for ${branch.name}`)
  }
  const start = { x: branch.unknownOriginX + UNKNOWN_NODE_RADIUS, y: branch.y }
  const end = { x: branch.headX - BRANCH_NODE_RADIUS, y: branch.y }
  return { d: `M ${start.x} ${start.y} L ${end.x} ${end.y}`, points: [start, end] }
}

// A pull request points back at the branch it targets.
function pullCurve(fromX: number, fromY: number, toX: number, toY: number, endRadius = 0): EdgeCurve {
  const span = Math.abs(fromX - toX)
  const bend = Math.max(36, Math.min(150, span * 0.4))
  const curve: EdgeCurve = {
    p0: { x: fromX, y: fromY },
    c1: { x: fromX - bend, y: fromY },
    c2: { x: toX + bend, y: toY },
    p1: { x: toX, y: toY },
  }
  if (endRadius > 0) {
    // The tangent at the end is p1 - c2, so pulling p1 back along it stops the
    // curve exactly on the target circle without bending it.
    const dx = curve.p1.x - curve.c2.x
    const dy = curve.p1.y - curve.c2.y
    const length = Math.hypot(dx, dy) || 1
    curve.p1 = {
      x: curve.p1.x - (dx / length) * endRadius,
      y: curve.p1.y - (dy / length) * endRadius,
    }
  }
  return curve
}

function pullPath(fromX: number, fromY: number, toX: number, toY: number, endRadius = 0): string {
  return pathFromCurve(pullCurve(fromX, fromY, toX, toY, endRadius))
}

function pathFromCurve(curve: EdgeCurve): string {
  const { p0, c1, c2, p1 } = curve
  return `M ${p0.x} ${p0.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${p1.x} ${p1.y}`
}

const ARROW_QUARTILES = [0.25, 0.5, 0.75] as const
const CURVE_SAMPLES = 36

function curvePoints(curve: EdgeCurve): EdgePoint[] {
  const points: EdgePoint[] = []
  for (let index = 0; index <= CURVE_SAMPLES; index += 1) {
    const t = index / CURVE_SAMPLES
    const u = 1 - t
    points.push({
      x: u * u * u * curve.p0.x + 3 * u * u * t * curve.c1.x + 3 * u * t * t * curve.c2.x + t * t * t * curve.p1.x,
      y: u * u * u * curve.p0.y + 3 * u * u * t * curve.c1.y + 3 * u * t * t * curve.c2.y + t * t * t * curve.p1.y,
    })
  }
  return points
}

// Direction cues sit a quarter, a half and three quarters along the line.
// They never sit on an endpoint, so an end node can never swallow them. A cue
// that still lands on a node circle or a text block is nudged along the line,
// and dropped only when the line gives it no room at all.
const ARROW_NODE_CLEARANCE = 15
const ARROW_BOX_PAD = 6
const ARROW_NUDGE_STEPS = [0, -1, 1, -2, 2, -3, 3, -4, 4] as const
const ARROW_NUDGE_FRACTION = 0.03

type TopologyBox = { x1: number; y1: number; x2: number; y2: number }

function arrowsAlong(points: EdgePoint[], avoid: EdgePoint[] = [], boxes: TopologyBox[] = []): TopologyArrow[] {
  const spans: Array<{ a: EdgePoint; b: EdgePoint; length: number; end: number }> = []
  let total = 0
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1]!
    const b = points[index]!
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    total += length
    spans.push({ a, b, length, end: total })
  }
  if (total < 1) return []

  const arrowAt = (target: number): TopologyArrow => {
    const span = spans.find((item) => item.end >= target) ?? spans[spans.length - 1]!
    const step = span.length === 0 ? 0 : (target - (span.end - span.length)) / span.length
    return {
      x: span.a.x + (span.b.x - span.a.x) * step,
      y: span.a.y + (span.b.y - span.a.y) * step,
      angle: (Math.atan2(span.b.y - span.a.y, span.b.x - span.a.x) * 180) / Math.PI,
    }
  }
  const clear = (arrow: TopologyArrow) => {
    const radians = (arrow.angle * Math.PI) / 180
    // The tip leads and the tail trails nine pixels back; both must stay clear.
    const pointsToCheck = [
      { x: arrow.x, y: arrow.y },
      { x: arrow.x - Math.cos(radians) * 9, y: arrow.y - Math.sin(radians) * 9 },
    ]
    return avoid.every((node) => Math.hypot(arrow.x - node.x, arrow.y - node.y) >= ARROW_NODE_CLEARANCE) &&
      pointsToCheck.every((point) =>
        boxes.every(
          (box) =>
            point.x <= box.x1 - ARROW_BOX_PAD ||
            point.x >= box.x2 + ARROW_BOX_PAD ||
            point.y <= box.y1 - ARROW_BOX_PAD ||
            point.y >= box.y2 + ARROW_BOX_PAD,
        ),
      )
  }

  const placed: number[] = []
  return ARROW_QUARTILES.flatMap((fraction) => {
    for (const step of ARROW_NUDGE_STEPS) {
      const shifted = fraction + step * ARROW_NUDGE_FRACTION
      if (shifted <= 0.06 || shifted >= 0.94) continue
      const distance = total * shifted
      // Two cues nudged toward each other must not end up as one blob.
      if (placed.some((used) => Math.abs(used - distance) < 20)) continue
      const arrow = arrowAt(distance)
      if (!clear(arrow)) continue
      placed.push(distance)
      return [arrow]
    }
    return []
  })
}

// A branch's label is a fixed-width, fixed-height block to the right of its
// head. Reserving its full width keeps every label inside the canvas instead
// of clipping, whatever the repository calls its branches.
export const LABEL_WIDTH = 268

type BranchPlacement = {
  branch: RepoModel['branches'][number]
  forkX: number | null
  unknownOriginX: number | null
  headX: number
  side: -1 | 1
  lane: number
}

function assignBranchPlacements(
  visible: RepoModel['branches'],
  commitBySha: Map<string, TopologyCommitNode>,
  startX: number,
  timelineHeadX: number,
  laneGap: number,
): BranchPlacement[] {
  const laneCounts: Record<-1 | 1, number> = { [-1]: 0, [1]: 0 }
  const cardLeft = timelineHeadX - REMOTE_HEAD_CARD_WIDTH / 2
  const cardRight = timelineHeadX + REMOTE_HEAD_CARD_WIDTH / 2
  const cardTop = -(REMOTE_HEAD_CARD_HEIGHT + REMOTE_HEAD_SPINE_GAP)
  const cardBottom = -REMOTE_HEAD_SPINE_GAP

  return visible.map((branch, index) => {
    const match = branch.sha ? commitBySha.get(branch.sha) : undefined
    const forkX = match?.x ?? null
    const unknownOriginX = match ? null : timelineHeadX + REMOTE_HEAD_CARD_WIDTH / 2 + 32
    const branchHeadX = match
      ? Math.max(match.x + BRANCH_RUN, startX + 150)
      : (unknownOriginX ?? timelineHeadX) + 52
    let side: -1 | 1 = index % 2 === 0 ? -1 : 1
    let lane = laneCounts[side] + 1
    const branchY = -(LANE_OFFSET + (lane - 1) * laneGap)
    const labelLeft = branchHeadX - 6
    const labelRight = branchHeadX + LABEL_WIDTH + 22
    const overlapsCard =
      labelLeft < cardRight &&
      labelRight > cardLeft &&
      branchY + 22 > cardTop &&
      branchY - 22 < cardBottom

    if (side === -1 && overlapsCard) side = 1
    lane = laneCounts[side] + 1
    laneCounts[side] = lane

    return { branch, forkX, unknownOriginX, headX: branchHeadX, side, lane }
  })
}

const normalizeHead = (head: string) => (head.includes(':') ? head.slice(head.indexOf(':') + 1) : head)

export function layoutTopology(repo: RepoModel, options: TopologyOptions = {}): TopologyLayout {
  const now = Date.now()
  const pullsByNumber = new Map<number, RepoPullRequest>(repo.pullRequests.map((pull) => [pull.number, pull]))

  // repo.commits arrives newest first; the timeline reads oldest to newest.
  const ordered = [...repo.commits].reverse()
  const defaultNode =
    repo.branches.find((branch) => branch.isDefault) ?? repo.branches.find((branch) => branch.name === repo.defaultBranch)
  const defaultBranch = defaultNode?.name ?? repo.defaultBranch ?? 'main'

  const span = Math.max((ordered.length - 1) * COMMIT_GAP, 640)
  const startX = TIMELINE_START
  const endX = startX + span

  const headSha = defaultNode?.sha || ordered[ordered.length - 1]?.sha || ''
  const headCommit = ordered.find((commit) => commit.sha === headSha) ?? ordered[ordered.length - 1]

  const commitX = (index: number) => (ordered.length <= 1 ? endX : startX + index * COMMIT_GAP)
  const commits: TopologyCommitNode[] = ordered.map((commit, index) => ({
    id: `commit:${commit.sha}`,
    sha: commit.sha,
    short: shortSha(commit.sha),
    message: commit.message || 'No commit message',
    author: commit.author,
    date: commit.date,
    url: commit.url,
    x: commitX(index),
    y: 0,
    isHead: index === ordered.length - 1,
  }))

  const commitBySha = new Map(commits.map((commit) => [commit.sha, commit]))
  const headX = (headCommit ? commitBySha.get(headCommit.sha)?.x : undefined) ?? endX

  // Order branches by activity first so the readable subset is the useful one.
  const activity = (branch: { pullRequests: number[] }): number => {
    const pulls = branch.pullRequests
      .map((number) => pullsByNumber.get(number))
      .filter((pull): pull is RepoPullRequest => Boolean(pull))
    return pulls.length === 0 ? 0 : Math.max(...pulls.map((pull) => Date.parse(pull.updatedAt) || 0))
  }

  const othersAll = repo.branches
    .filter((branch) => branch.name !== defaultBranch)
    .slice()
    .sort((a, b) => {
      const byPulls = b.pullRequests.length - a.pullRequests.length
      if (byPulls !== 0) return byPulls
      const byActivity = activity(b) - activity(a)
      if (byActivity !== 0) return byActivity
      return a.name.localeCompare(b.name)
    })

  const expanded = Boolean(options.expanded)
  const limit = expanded ? othersAll.length : VISIBLE_BRANCHES
  const visible = othersAll.slice(0, limit)
  const hidden = othersAll.slice(limit)
  const hiddenPulls = hidden.reduce((total, branch) => total + branch.pullRequests.length, 0)

  const laneGap = LANE_GAP
  const placements = assignBranchPlacements(visible, commitBySha, startX, headX, laneGap)
  const rowsPerSide = Math.max(0, ...placements.map((placement) => placement.lane))
  const room = rowsPerSide === 0 ? 0 : LANE_OFFSET + (rowsPerSide - 1) * laneGap
  const height = Math.max(660, room * 2 + 500)
  const spineY = Math.round(height / 2)

  for (const commit of commits) commit.y = spineY
  // The caption hangs below its commit node and is 132px wide.
  const commitCaptionBoxes: TopologyBox[] = commits.map((commit) => ({
    x1: commit.x - 66,
    x2: commit.x + 66,
    y1: commit.y + 13,
    y2: commit.y + 27,
  }))

  const mergedPulls: TopologyMergedPullNode[] = []
  const mergedPullEdges: TopologyEdge[] = []
  const mergeSlots = new Map<string, number>()
  let unplacedMergedPulls = 0
  for (const pr of repo.mergedPullRequests ?? []) {
    const mergeCommit = commitBySha.get(pr.mergeCommitSha)
    if (!mergeCommit) {
      unplacedMergedPulls += 1
      continue
    }

    const slot = mergeSlots.get(mergeCommit.sha) ?? 0
    if (slot >= MERGED_PULLS_PER_COMMIT) {
      unplacedMergedPulls += 1
      continue
    }
    mergeSlots.set(mergeCommit.sha, slot + 1)
    // The first marker sits above the commit, where nothing blocks it. The
    // second sits below the commit caption. Above the head commit the Remote
    // HEAD card ends 46px above the spine, so the upward offset stays under it.
    const above = slot % 2 === 0
    const base = above ? MERGED_PULL_UP_OFFSET : MERGED_PULL_DOWN_OFFSET
    const offset = base + Math.floor(slot / 2) * MERGED_PULL_STEP
    const y = mergeCommit.y + (above ? -offset : offset)
    const x = mergeCommit.x
    mergedPulls.push({
      id: `merged-pull:${pr.number}`,
      number: pr.number,
      pr,
      x,
      y,
      mergeCommitSha: pr.mergeCommitSha,
    })
    const markerRim = { x, y: y + (above ? PULL_MARKER_HEIGHT / 2 : -PULL_MARKER_HEIGHT / 2) }
    const commitRim = {
      x: mergeCommit.x,
      y: mergeCommit.y + (above ? -COMMIT_NODE_RADIUS : COMMIT_NODE_RADIUS),
    }
    mergedPullEdges.push({
      id: `merged-pull-target:${pr.number}`,
      // The leader starts at the marker's near edge and stops at the commit rim,
      // so it never crosses the caption and no arrow hides under either.
      d: `M ${markerRim.x} ${markerRim.y} L ${commitRim.x} ${commitRim.y}`,
      dashed: false,
      number: pr.number,
      arrows: arrowsAlong([markerRim, commitRim], commits, commitCaptionBoxes),
    })
  }

  const branches: TopologyBranchNode[] = placements.map(({ branch, forkX, unknownOriginX, headX, side, lane }) => {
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
      unknownOriginX,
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

  const branchByName = new Map(branches.map((branch) => [branch.name, branch]))
  const knownBranchNames = new Set(repo.branches.map((branch) => branch.name))
  // Circles an arrow tip must stay clear of, and text blocks it must not cross:
  // branch labels live to the right of their head, commit captions below theirs.
  const nodeCenters: EdgePoint[] = [
    ...commits,
    ...branches.map((branch) => ({ x: branch.headX, y: branch.y })),
    ...branches
      .filter((branch) => branch.unknownOriginX !== null)
      .map((branch) => ({ x: branch.unknownOriginX as number, y: branch.y })),
  ]
  const textBoxes: TopologyBox[] = [
    ...commitCaptionBoxes,
    ...branches.map((branch) => ({
      x1: branch.headX + 14,
      x2: branch.headX + 14 + LABEL_WIDTH,
      y1: branch.y - LABEL_HEIGHT / 2,
      y2: branch.y + LABEL_HEIGHT / 2,
    })),
  ]

  const pulls: TopologyPullNode[] = []
  const pullEdges: TopologyEdge[] = []

  const targetFor = (pr: RepoPullRequest): TopologyPullTarget => {
    if (pr.base === defaultBranch) {
      return { x: headX, y: spineY, name: defaultBranch, known: true }
    }
    const target = branchByName.get(pr.base)
    if (target) return { x: target.headX, y: target.y, name: target.name, known: true }
    // The PR names a base branch that is not drawn here. Keep the link on the
    // spine and say the target is not on this canvas.
    return { x: endX, y: spineY, name: pr.base || 'unknown branch', known: false }
  }

  // A PR whose head branch is not in this repository at all (a fork) has no
  // branch to attach to. It hangs off its target on the spine, below every
  // branch lane. Its leader runs down past the lanes, so the lane sits to the
  // right of the labels those lanes hang to the right of their heads.
  const attached = new Set(branches.flatMap((branch) => branch.prNumbers))
  const externalPulls = repo.pullRequests
    .filter((pull) => !attached.has(pull.number) && !knownBranchNames.has(normalizeHead(pull.head)))
    .slice(0, 3)
  const lowerLabelRight = Math.max(
    headX,
    ...branches.filter((branch) => branch.side === 1).map((branch) => branch.headX + 14 + LABEL_WIDTH),
  )
  const externalX = Math.max(headX + REMOTE_HEAD_CARD_RIGHT_ROOM, lowerLabelRight + 14)

  for (const branch of branches) {
    const branchPulls = branch.prNumbers
      .map((number) => pullsByNumber.get(number)!)
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
      // Two markers per branch keep the canvas readable. The count of the rest
      // is shown as "+N"; no edge is drawn to a marker that does not exist.
      .slice(0, MAX_PULL_MARKERS)

    branchPulls.forEach((pr, slot) => {
      const x = branch.headX + 16
      const y = branch.y + branch.side * (PULL_MARKER_OFFSET + slot * PULL_MARKER_STEP)
      const target = targetFor(pr)
      pulls.push({
        id: `pull:${pr.number}`,
        number: pr.number,
        pr,
        x,
        y,
        branch: branch.name,
        external: false,
        target,
      })
      // The pill's left rim is exactly at x, so the leader starts flush on it.
      pullEdges.push({
        id: `pull-target:${pr.number}`,
        d: pullPath(x, y, target.x, target.y, BRANCH_NODE_RADIUS),
        dashed: true,
        number: pr.number,
        arrows: arrowsAlong(
          curvePoints(pullCurve(x, y, target.x, target.y, BRANCH_NODE_RADIUS)),
          [...nodeCenters, { x, y }],
          textBoxes,
        ),
      })
    })
  }

  externalPulls.forEach((pr, slot) => {
    const x = externalX
    const y = spineY + room + EXTERNAL_PULL_OFFSET + slot * EXTERNAL_PULL_STEP
    const target = targetFor(pr)
    pulls.push({
      id: `pull:${pr.number}`,
      number: pr.number,
      pr,
      x,
      y,
      branch: null,
      external: true,
      target,
    })
    pullEdges.push({
      id: `pull-target:${pr.number}`,
      d: `M ${headX} ${spineY} L ${x} ${spineY} L ${x} ${y}`,
      dashed: true,
      number: pr.number,
      arrows: arrowsAlong(
        [
          { x: headX, y: spineY },
          { x, y: spineY },
          { x, y },
        ],
        [...nodeCenters, { x, y }],
        textBoxes,
      ),
    })
  })

  const branchEdges: TopologyBranchEdge[] = branches.map((branch) => {
    const geometry = branchEdgeGeometry(branch, spineY)
    return {
      id: `branch-edge:${branch.name}`,
      d: geometry.d,
      dashed: !branch.exact,
      branch: branch.name,
      arrows: arrowsAlong(geometry.points, nodeCenters, textBoxes),
    }
  })

  // Local checkouts come from the snapshot, grouped per branch. A worktree is
  // never inferred from a GitHub map.
  const checkouts: TopologyCheckout[] = []
  if (repo.local) {
    const byBranch = new Map<string, TopologyCheckout>()
    for (const worktree of repo.local.worktrees) {
      if (worktree.bare) continue
      const branch = worktree.branch
      if (branch && branch !== defaultBranch) {
        const node = branchByName.get(branch)
        if (!node) continue
        const existing = byBranch.get(branch)
        if (existing) {
          existing.worktrees += 1
          existing.dirty += worktree.dirty
          existing.ahead = Math.max(existing.ahead, worktree.ahead)
        } else {
          byBranch.set(branch, {
            id: `checkout:${branch}`,
            branch,
            x: node.headX,
            y: node.y,
            side: node.side,
            worktrees: 1,
            dirty: worktree.dirty,
            ahead: worktree.ahead,
          })
        }
        continue
      }
      // The default branch, or a detached worktree, gets a footnote below the
      // map. Keeping it off the spine means it cannot land on a commit caption,
      // a merged marker or a branch label.
      const x = branch === defaultBranch ? Math.min(endX - 24, startX + span * 0.62) : endX + 30
      const existing = checkouts.find((checkout) => checkout.x === x && checkout.branch === branch)
      if (existing) {
        existing.worktrees += 1
        existing.dirty += worktree.dirty
        existing.ahead = Math.max(existing.ahead, worktree.ahead ?? 0)
      } else {
        checkouts.push({
          id: `checkout:${branch ?? worktree.head ?? worktree.path}`,
          branch,
          x,
          y: spineY + room + SPINE_CHECKOUT_OFFSET,
          side: 0,
          worktrees: 1,
          dirty: worktree.dirty,
          ahead: worktree.ahead ?? 0,
        })
      }
    }
    checkouts.push(...byBranch.values())
  }

  const labelWidest = Math.max(
    branches.length > 0 ? LABEL_WIDTH : 0,
    checkouts.length > 0 ? 240 : 0,
  )
  const farthest = Math.max(endX, ...branches.map((branch) => branch.headX), ...pulls.map((pull) => pull.x))
  const rightRoom = Math.max(RIGHT_ROOM, labelWidest, pulls.length > 0 ? PULL_MARKER_ROOM : 0)

  return {
    width: Math.round(farthest + rightRoom),
    height,
    spineY,
    startX,
    endX,
    defaultBranch,
    spineArrows: arrowsAlong(
      [
        { x: startX, y: spineY },
        { x: endX - COMMIT_NODE_RADIUS, y: spineY },
      ],
      nodeCenters,
      textBoxes,
    ),
    head: {
      x: headX,
      y: spineY,
      name: defaultBranch,
      short: shortSha(headSha),
      message: headCommit?.message ?? 'No commit history available',
      date: headCommit?.date ?? repo.pushedAt ?? '',
      protected: Boolean(defaultNode?.protected),
    },
    commits,
    branches,
    pulls,
    mergedPulls,
    branchEdges,
    pullEdges,
    mergedPullEdges,
    unplacedMergedPulls,
    checkouts,
    historyKnown: ordered.length > 0,
    collapsible: othersAll.length > VISIBLE_BRANCHES,
    hiddenBranches: hidden.length,
    hiddenPulls,
    counts: {
      branches: repo.branches.length,
      pulls: repo.pullRequests.length,
      approximate: branches.filter((branch) => !branch.exact).length,
    },
  }
}

export function branchUrl(repo: RepoModel, branch: string): string {
  if (!repo.htmlUrl) return ''
  return `${repo.htmlUrl}/tree/${branch.split('/').map(encodeURIComponent).join('/')}`
}
