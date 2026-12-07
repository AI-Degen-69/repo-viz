// One shape for the whole product. The Worker fills it from the GitHub API,
// the map reads it, and the sample uses the same fields. The UI never derives
// Git facts from anything else.

export type RepoBranch = {
  name: string
  sha: string
  isDefault: boolean
  protected: boolean
  pullRequests: number[]
  // Filled only by the local scanner. GitHub has no equivalent here.
  upstream?: string | null
  ahead?: number
  behind?: number
}

export type RepoPullRequest = {
  number: number
  title: string
  author: string
  avatarUrl: string
  head: string
  base: string
  draft: boolean
  createdAt: string
  updatedAt: string
  url: string
  comments: number
  labels: { name: string; color: string }[]
}

export type RepoMergedPullRequest = RepoPullRequest & {
  mergedAt: string
  mergeCommitSha: string
}

export type RepoLanguage = { name: string; bytes: number; percent: number }
export type RepoContributor = { login: string; avatarUrl: string; contributions: number; url: string }
export type RepoCommit = { sha: string; message: string; author: string; avatarUrl: string; date: string; url: string }

export type RepoWorktree = {
  path: string
  branch: string | null
  head: string | null
  detached: boolean
  bare: boolean
  locked: string | null
  prunable: boolean
  dirty: number
  files: LocalDirtyFile[]
  ahead: number
  behind: number
  lastCommit: string | null
}

export type LocalDirtyFile = { path: string; status: string }

// Present only when the page was given a snapshot written by the local scanner.
// It carries the facts GitHub cannot see: checkouts, dirty files, upstream drift.
export type LocalSnapshot = {
  scannedAt: string
  root: string
  upstream: string | null
  stashes: number
  dirtyFiles: LocalDirtyFile[]
  worktrees: RepoWorktree[]
}

export type RepoModel = {
  owner: string
  name: string
  fullName: string
  description: string | null
  htmlUrl: string
  homepage: string | null
  avatarUrl: string
  stars: number
  forks: number
  watchers: number
  openIssues: number
  language: string | null
  license: string | null
  topics: string[]
  defaultBranch: string
  createdAt: string
  pushedAt: string | null
  sizeKb: number
  archived: boolean
  fork: boolean
  isPrivate: boolean
  cloneUrl: string
  branches: RepoBranch[]
  pullRequests: RepoPullRequest[]
  mergedPullRequests?: RepoMergedPullRequest[]
  languages: RepoLanguage[]
  contributors: RepoContributor[]
  commits: RepoCommit[]
  commitActivity: number[]
  // Set when the reader stopped at its page cap. The lists are then a floor and
  // not a total, so every count has to say so.
  truncated?: { branches: boolean; pullRequests: boolean }
  local?: LocalSnapshot
}

const compactNumber = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })
const relativeTime = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })

export function compact(value: number): string {
  return compactNumber.format(value)
}

// `500+ branches` when the reader stopped at its cap, `500 branches` otherwise.
export function counted(value: number, truncated: boolean | undefined, one: string, many: string): string {
  return `${value}${truncated ? '+' : ''} ${value === 1 && !truncated ? one : many}`
}

export function timeAgo(value: string | null): string {
  if (!value) return 'never'
  const then = Date.parse(value)
  if (Number.isNaN(then)) return 'unknown'
  const seconds = Math.round((then - Date.now()) / 1000)
  const abs = Math.abs(seconds)
  if (abs < 45) return 'just now'
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ['year', 31_536_000],
    ['month', 2_592_000],
    ['week', 604_800],
    ['day', 86_400],
    ['hour', 3_600],
    ['minute', 60],
  ]
  for (const [unit, size] of units) {
    if (abs >= size) return relativeTime.format(Math.round(seconds / size), unit)
  }
  return 'just now'
}

// One rule for every place a SHA is shortened. An empty SHA has no short form
// to print, so it reads as a placeholder and never as a blank cell.
export function shortSha(sha: string): string {
  return sha ? sha.slice(0, 7) : '—'
}

export function initials(login: string): string {
  const clean = login.replace(/[^a-zA-Z0-9-]/g, '')
  return clean.slice(0, 2).toUpperCase() || '??'
}

export function plural(value: number, one: string, many: string): string {
  return `${value} ${value === 1 ? one : many}`
}

// The page explains the map in sentences that come from the data, never from a
// template of imagined facts. Each sentence is true for any repository.
export function describeRepo(repo: RepoModel): { sentences: string[]; attention: string[] } {
  const sentences: string[] = []
  const defaultBranch = repo.branches.find((branch) => branch.isDefault)
  const local = repo.local

  // A local snapshot describes a clone, not a hosted repository, so the
  // sentences stay about checkouts and working trees. No pull requests exist
  // in a clone, and the copy never pretends otherwise.
  if (local) {
    sentences.push(
      `${repo.fullName} has ${counted(repo.branches.length, repo.truncated?.branches, 'branch', 'branches')} across ${plural(local.worktrees.length, 'local worktree', 'local worktrees')}.`,
    )

    if (repo.pullRequests.length > 0) {
      sentences.push(
        `${counted(repo.pullRequests.length, repo.truncated?.pullRequests, 'open pull request is', 'open pull requests are')} still on GitHub; the snapshot adds the local checkout.`,
      )
    }

    const withUpstream = repo.branches.filter((branch) => branch.upstream).length
    sentences.push(
      withUpstream === repo.branches.length
        ? 'Every branch tracks an upstream.'
        : `${plural(withUpstream, 'branch tracks', 'branches track')} an upstream; the rest exist only in this clone.`,
    )

    sentences.push(
      repo.pushedAt ? `The newest commit is ${timeAgo(repo.pushedAt)}.` : 'This clone has no commits yet.',
    )

    const commits = repo.commitActivity.reduce((total, week) => total + week, 0)
    if (commits > 0) sentences.push(`${plural(commits, 'commit', 'commits')} landed in the last 12 weeks.`)

    const uncommitted = local.worktrees.reduce((total, worktree) => total + worktree.dirty, 0)
    sentences.push(
      uncommitted === 0
        ? 'Every worktree is clean.'
        : `${plural(uncommitted, 'uncommitted file', 'uncommitted files')} in the working trees.`,
    )

    const attention: string[] = []
    const behind = local.worktrees.filter((worktree) => worktree.behind > 0)
    if (behind.length > 0) {
      attention.push(`${plural(behind.length, 'worktree is', 'worktrees are')} behind upstream.`)
    }
    const dirty = local.worktrees.filter((worktree) => worktree.dirty > 0)
    if (dirty.length > 0) {
      attention.push(`${plural(dirty.length, 'worktree has', 'worktrees have')} uncommitted changes.`)
    }
    if (defaultBranch && !defaultBranch.upstream) {
      attention.push(`${defaultBranch.name} has no upstream, so its commits are local only.`)
    }
    if (local.stashes > 0) attention.push(`${plural(local.stashes, 'stash', 'stashes')} waiting to be applied.`)
    if (repo.pushedAt && Date.now() - Date.parse(repo.pushedAt) > 120 * 86_400_000) {
      attention.push(`No commit since ${timeAgo(repo.pushedAt)}.`)
    }

    return { sentences, attention }
  }

  sentences.push(
    `${repo.fullName} has ${counted(repo.branches.length, repo.truncated?.branches, 'branch', 'branches')} and ${counted(repo.pullRequests.length, repo.truncated?.pullRequests, 'open pull request', 'open pull requests')}.`,
  )

  if (repo.branches.length > 0) {
    sentences.push(
      defaultBranch?.protected
        ? `${repo.defaultBranch} is the default branch, and it is protected.`
        : `${repo.defaultBranch} is the default branch. It accepts direct pushes.`,
    )
  }

  sentences.push(
    repo.archived
      ? 'The repository is archived, so GitHub serves it read-only.'
      : repo.pushedAt
        ? `The last push was ${timeAgo(repo.pushedAt)}.`
        : 'GitHub has no push date for this repository.',
  )

  const topLanguage = repo.languages[0]
  if (topLanguage) sentences.push(`${topLanguage.name} makes up ${topLanguage.percent}% of the code.`)

  const commits = repo.commitActivity.reduce((total, week) => total + week, 0)
  if (commits > 0) sentences.push(`${plural(commits, 'commit', 'commits')} landed in the last 12 weeks.`)

  const attention: string[] = []
  if (repo.archived) attention.push('Archived: GitHub serves this repository read-only.')
  if (defaultBranch && !defaultBranch.protected && repo.branches.length > 0) {
    attention.push(`Anyone with write access can push straight to ${repo.defaultBranch}.`)
  }
  const idle = repo.branches.filter((branch) => !branch.isDefault && branch.pullRequests.length === 0).length
  if (idle > 0) attention.push(`${plural(idle, 'branch has', 'branches have')} no open pull request.`)
  if (repo.fork) attention.push('This is a fork. Its work may not exist upstream.')
  if (repo.pushedAt && Date.now() - Date.parse(repo.pushedAt) > 120 * 86_400_000) {
    attention.push(`No push since ${timeAgo(repo.pushedAt)}.`)
  }

  return { sentences, attention }
}

const sampleNow = Date.now()
const daysAgo = (days: number) => new Date(sampleNow - days * 86_400_000).toISOString()

// Invented data, shown only until a real link arrives, and always labelled
// "Sample map" in the page. It is not fetched from GitHub.
export const SAMPLE_REPO: RepoModel = {
  owner: 'example-owner',
  name: 'example-repo',
  fullName: 'example-owner/example-repo',
  description: 'A fictional repository that shows every branch and pull request state on the map.',
  htmlUrl: 'https://github.com/example-owner/example-repo',
  homepage: 'https://example-repo.example.dev',
  avatarUrl: '',
  stars: 128,
  forks: 16,
  watchers: 8,
  openIssues: 4,
  language: 'TypeScript',
  license: 'MIT',
  topics: ['example', 'demo', 'topology'],
  defaultBranch: 'default-branch',
  createdAt: daysAgo(120),
  pushedAt: daysAgo(1),
  sizeKb: 2048,
  archived: false,
  fork: false,
  isPrivate: false,
  cloneUrl: 'https://github.com/example-owner/example-repo.git',
  branches: [
    { name: 'default-branch', sha: 'e1a2b3c4d5f60718293a4b5c6d7e8f9012345678', isDefault: true, protected: true, pullRequests: [], upstream: 'origin/default-branch', ahead: 0, behind: 0 },
    { name: 'protected-release-branch', sha: 'd7c6b5a4938271605f4e3d2c1b0a998877665544', isDefault: false, protected: true, pullRequests: [], upstream: 'origin/protected-release-branch', ahead: 0, behind: 0 },
    { name: 'branch-with-open-pr', sha: 'c6b5a4938271605f4e3d2c1b0a99887766554433', isDefault: false, protected: false, pullRequests: [1, 3], upstream: 'origin/branch-with-open-pr', ahead: 2, behind: 1 },
    { name: 'branch-with-draft-pr', sha: 'b5a4938271605f4e3d2c1b0a9988776655443322', isDefault: false, protected: false, pullRequests: [2], upstream: 'origin/branch-with-draft-pr', ahead: 0, behind: 3 },
    { name: 'branch-with-three-open-prs', sha: 'a4938271605f4e3d2c1b0a998877665544332211', isDefault: false, protected: false, pullRequests: [4, 5, 6], upstream: 'origin/branch-with-three-open-prs', ahead: 0, behind: 0 },
    { name: 'branch-with-stale-pr', sha: '938271605f4e3d2c1b0a99887766554433221100', isDefault: false, protected: false, pullRequests: [7], upstream: 'origin/branch-with-stale-pr', ahead: 0, behind: 0 },
    { name: 'branch-with-pr-to-missing-base', sha: '8271605f4e3d2c1b0a99887766554433221100ff', isDefault: false, protected: false, pullRequests: [10], upstream: 'origin/branch-with-pr-to-missing-base', ahead: 0, behind: 0 },
    { name: 'branch-unknown-fork-point', sha: 'f0e1d2c3b4a5968778695a4b3c2d1e0f99887766', isDefault: false, protected: false, pullRequests: [8], upstream: null, ahead: 0, behind: 0 },
    { name: 'branch-no-open-pr', sha: '71605f4e3d2c1b0a99887766554433221100ffee', isDefault: false, protected: false, pullRequests: [], upstream: 'origin/branch-no-open-pr', ahead: 0, behind: 0 },
  ],
  pullRequests: [
    {
      number: 1,
      title: 'open-pr',
      author: 'pr-author-one',
      avatarUrl: '',
      head: 'branch-with-open-pr',
      base: 'default-branch',
      draft: false,
      createdAt: daysAgo(3),
      updatedAt: daysAgo(1),
      url: 'https://github.com/example-owner/example-repo/pull/1',
      comments: 2,
      labels: [{ name: 'open-pr', color: '1d76db' }],
    },
    {
      number: 2,
      title: 'draft-pr',
      author: 'pr-author-two',
      avatarUrl: '',
      head: 'branch-with-draft-pr',
      base: 'default-branch',
      draft: true,
      createdAt: daysAgo(4),
      updatedAt: daysAgo(2),
      url: 'https://github.com/example-owner/example-repo/pull/2',
      comments: 1,
      labels: [],
    },
    {
      number: 3,
      title: 'open-pr-to-release-branch',
      author: 'pr-author-three',
      avatarUrl: '',
      head: 'branch-with-open-pr',
      base: 'protected-release-branch',
      draft: false,
      createdAt: daysAgo(6),
      updatedAt: daysAgo(5),
      url: 'https://github.com/example-owner/example-repo/pull/3',
      comments: 4,
      labels: [{ name: 'release-target', color: '5319e7' }],
    },
    {
      number: 4,
      title: 'open-pr-one',
      author: 'pr-author-four',
      avatarUrl: '',
      head: 'branch-with-three-open-prs',
      base: 'default-branch',
      draft: false,
      createdAt: daysAgo(2),
      updatedAt: daysAgo(1),
      url: 'https://github.com/example-owner/example-repo/pull/4',
      comments: 0,
      labels: [{ name: 'open-pr', color: '1d76db' }],
    },
    {
      number: 5,
      title: 'open-pr-two',
      author: 'pr-author-five',
      avatarUrl: '',
      head: 'branch-with-three-open-prs',
      base: 'default-branch',
      draft: false,
      createdAt: daysAgo(3),
      updatedAt: daysAgo(2),
      url: 'https://github.com/example-owner/example-repo/pull/5',
      comments: 3,
      labels: [{ name: 'open-pr', color: '1d76db' }],
    },
    {
      number: 6,
      title: 'open-pr-three',
      author: 'pr-author-six',
      avatarUrl: '',
      head: 'branch-with-three-open-prs',
      base: 'default-branch',
      draft: false,
      createdAt: daysAgo(5),
      updatedAt: daysAgo(3),
      url: 'https://github.com/example-owner/example-repo/pull/6',
      comments: 0,
      labels: [{ name: 'open-pr', color: '1d76db' }],
    },
    {
      number: 7,
      title: 'stale-pr',
      author: 'pr-author-seven',
      avatarUrl: '',
      head: 'branch-with-stale-pr',
      base: 'default-branch',
      draft: false,
      createdAt: daysAgo(50),
      updatedAt: daysAgo(45),
      url: 'https://github.com/example-owner/example-repo/pull/7',
      comments: 7,
      labels: [{ name: 'stale', color: 'd93f0b' }],
    },
    {
      number: 8,
      title: 'open-pr-from-unknown-fork',
      author: 'pr-author-eight',
      avatarUrl: '',
      head: 'branch-unknown-fork-point',
      base: 'default-branch',
      draft: false,
      createdAt: daysAgo(5),
      updatedAt: daysAgo(4),
      url: 'https://github.com/example-owner/example-repo/pull/8',
      comments: 1,
      labels: [{ name: 'fork-point-unknown', color: 'fbca04' }],
    },
    {
      number: 9,
      title: 'fork-pr',
      author: 'fork-author',
      avatarUrl: '',
      head: 'fork-branch',
      base: 'default-branch',
      draft: false,
      createdAt: daysAgo(3),
      updatedAt: daysAgo(2),
      url: 'https://github.com/example-owner/example-repo/pull/9',
      comments: 0,
      labels: [{ name: 'fork', color: '5319e7' }],
    },
    {
      number: 10,
      title: 'open-pr-to-missing-base',
      author: 'pr-author-ten',
      avatarUrl: '',
      head: 'branch-with-pr-to-missing-base',
      base: 'branch-not-on-this-map',
      draft: false,
      createdAt: daysAgo(4),
      updatedAt: daysAgo(3),
      url: 'https://github.com/example-owner/example-repo/pull/10',
      comments: 2,
      labels: [{ name: 'base-not-on-map', color: 'e99695' }],
    },
  ],
  mergedPullRequests: [
    {
      number: 11,
      title: 'merged-pr',
      author: 'pr-author-eleven',
      avatarUrl: '',
      head: 'merged-branch',
      base: 'default-branch',
      draft: false,
      createdAt: daysAgo(1),
      updatedAt: daysAgo(0),
      url: 'https://github.com/example-owner/example-repo/pull/11',
      comments: 1,
      labels: [{ name: 'merged', color: '0e8a16' }],
      mergedAt: daysAgo(0),
      mergeCommitSha: 'e1a2b3c4d5f60718293a4b5c6d7e8f9012345678',
    },
  ],
  languages: [
    { name: 'TypeScript', bytes: 800_000, percent: 80 },
    { name: 'CSS', bytes: 120_000, percent: 12 },
    { name: 'Markdown', bytes: 80_000, percent: 8 },
  ],
  contributors: [
    { login: 'contributor-one', avatarUrl: '', contributions: 42, url: 'https://github.com/contributor-one' },
    { login: 'contributor-two', avatarUrl: '', contributions: 21, url: 'https://github.com/contributor-two' },
    { login: 'contributor-three', avatarUrl: '', contributions: 12, url: 'https://github.com/contributor-three' },
    { login: 'contributor-four', avatarUrl: '', contributions: 8, url: 'https://github.com/contributor-four' },
    { login: 'contributor-five', avatarUrl: '', contributions: 3, url: 'https://github.com/contributor-five' },
  ],
  commits: [
    {
      sha: 'e1a2b3c4d5f60718293a4b5c6d7e8f9012345678',
      message: 'Newest commit on the default branch',
      author: 'example-author',
      avatarUrl: '',
      date: daysAgo(0),
      url: 'https://github.com/example-owner/example-repo/commit/e1a2b3c4d5f60718293a4b5c6d7e8f9012345678',
    },
    {
      sha: 'd7c6b5a4938271605f4e3d2c1b0a998877665544',
      message: 'Fork point of protected-release-branch',
      author: 'example-author',
      avatarUrl: '',
      date: daysAgo(2),
      url: 'https://github.com/example-owner/example-repo/commit/d7c6b5a4938271605f4e3d2c1b0a998877665544',
    },
    {
      sha: 'c6b5a4938271605f4e3d2c1b0a99887766554433',
      message: 'Fork point of branch-with-open-pr',
      author: 'example-author',
      avatarUrl: '',
      date: daysAgo(4),
      url: 'https://github.com/example-owner/example-repo/commit/c6b5a4938271605f4e3d2c1b0a99887766554433',
    },
    {
      sha: 'b5a4938271605f4e3d2c1b0a9988776655443322',
      message: 'Fork point of branch-with-draft-pr',
      author: 'example-author',
      avatarUrl: '',
      date: daysAgo(6),
      url: 'https://github.com/example-owner/example-repo/commit/b5a4938271605f4e3d2c1b0a9988776655443322',
    },
    {
      sha: 'a4938271605f4e3d2c1b0a998877665544332211',
      message: 'Fork point of branch-with-three-open-prs',
      author: 'example-author',
      avatarUrl: '',
      date: daysAgo(8),
      url: 'https://github.com/example-owner/example-repo/commit/a4938271605f4e3d2c1b0a998877665544332211',
    },
    {
      sha: '938271605f4e3d2c1b0a99887766554433221100',
      message: 'Fork point of branch-with-stale-pr',
      author: 'example-author',
      avatarUrl: '',
      date: daysAgo(12),
      url: 'https://github.com/example-owner/example-repo/commit/938271605f4e3d2c1b0a99887766554433221100',
    },
    {
      sha: '8271605f4e3d2c1b0a99887766554433221100ff',
      message: 'Fork point of branch-with-pr-to-missing-base',
      author: 'example-author',
      avatarUrl: '',
      date: daysAgo(16),
      url: 'https://github.com/example-owner/example-repo/commit/8271605f4e3d2c1b0a99887766554433221100ff',
    },
    {
      sha: '71605f4e3d2c1b0a99887766554433221100ffee',
      message: 'First commit on the default branch',
      author: 'example-author',
      avatarUrl: '',
      date: daysAgo(24),
      url: 'https://github.com/example-owner/example-repo/commit/71605f4e3d2c1b0a99887766554433221100ffee',
    },
  ],
  commitActivity: [2, 4, 1, 6, 3, 5, 2, 4, 7, 3, 2, 5],
  local: {
    scannedAt: daysAgo(0),
    root: 'C:\\work\\example-repo',
    upstream: 'origin/default-branch',
    stashes: 2,
    dirtyFiles: [
      { path: 'src/example.ts', status: 'M' },
      { path: 'src/new-file.ts', status: '??' },
      { path: 'src/open-pr.ts', status: 'M' },
    ],
    worktrees: [
      {
        path: 'C:\\work\\example-repo',
        branch: 'default-branch',
        head: 'e1a2b3c4d5f60718293a4b5c6d7e8f9012345678',
        detached: false,
        bare: false,
        locked: null,
        prunable: false,
        dirty: 2,
        files: [
          { path: 'src/example.ts', status: 'M' },
          { path: 'src/new-file.ts', status: '??' },
        ],
        ahead: 0,
        behind: 0,
        lastCommit: daysAgo(0),
      },
      {
        path: 'C:\\work\\example-worktrees\\with-open-pr',
        branch: 'branch-with-open-pr',
        head: 'c6b5a4938271605f4e3d2c1b0a99887766554433',
        detached: false,
        bare: false,
        locked: null,
        prunable: false,
        dirty: 1,
        files: [{ path: 'src/open-pr.ts', status: 'M' }],
        ahead: 2,
        behind: 1,
        lastCommit: daysAgo(4),
      },
      {
        path: 'C:\\work\\example-worktrees\\with-open-pr-2',
        branch: 'branch-with-open-pr',
        head: 'c6b5a4938271605f4e3d2c1b0a99887766554433',
        detached: false,
        bare: false,
        locked: null,
        prunable: false,
        dirty: 0,
        files: [],
        ahead: 1,
        behind: 0,
        lastCommit: daysAgo(4),
      },
      {
        path: 'C:\\work\\example-worktrees\\with-draft-pr',
        branch: 'branch-with-draft-pr',
        head: 'b5a4938271605f4e3d2c1b0a9988776655443322',
        detached: false,
        bare: false,
        locked: 'in use',
        prunable: false,
        dirty: 0,
        files: [],
        ahead: 0,
        behind: 3,
        lastCommit: daysAgo(6),
      },
      {
        path: 'C:\\work\\example-worktrees\\no-open-pr',
        branch: 'branch-no-open-pr',
        head: '71605f4e3d2c1b0a99887766554433221100ffee',
        detached: false,
        bare: false,
        locked: null,
        prunable: true,
        dirty: 0,
        files: [],
        ahead: 0,
        behind: 0,
        lastCommit: daysAgo(24),
      },
      {
        path: 'C:\\work\\example-worktrees\\detached-head',
        branch: null,
        head: '938271605f4e3d2c1b0a99887766554433221100',
        detached: true,
        bare: false,
        locked: null,
        prunable: false,
        dirty: 0,
        files: [],
        ahead: 0,
        behind: 0,
        lastCommit: daysAgo(12),
      },
      {
        path: 'C:\\work\\example-repo.git',
        branch: null,
        head: null,
        detached: false,
        bare: true,
        locked: null,
        prunable: false,
        dirty: 0,
        files: [],
        ahead: 0,
        behind: 0,
        lastCommit: null,
      },
    ],
  },
}
