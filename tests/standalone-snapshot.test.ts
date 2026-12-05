import { expect, test } from 'bun:test'
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  SNAPSHOT_KIND,
  SNAPSHOT_VERSION,
  bucketCommitActivity,
  chooseCloneTarget,
  normalizePath,
  objectSizeKb,
  parseStatusLines,
  parseUpstreamTrack,
  parseWorktreeList,
  repositoryIdentity,
  resolveDefaultBranch,
} from '../src/lib/local-snapshot'
import {
  KIND,
  VERSION,
  bucketCommitActivity as standaloneBuckets,
  chooseCloneTarget as standaloneCloneTarget,
  isEntryPoint,
  normalizePath as standaloneNormalizePath,
  objectSizeKb as standaloneSizeKb,
  parseGitHubRemote,
  parseStatus,
  parseUpstreamTrack as standaloneUpstreamTrack,
  parseWorktreeList as standaloneWorktreeList,
  repositoryIdentity as standaloneIdentity,
  resolveDefaultBranch as standaloneDefaultBranch,
  stripCredentials,
} from '../public/topology-snapshot.mjs'

// public/topology-snapshot.mjs is the generator users download and run, while
// src/lib/local-snapshot.ts holds the rules the page validates with. The two
// only stay in step if something compares them, so every shared parser is
// pinned here against the canonical module.

const WORKTREES = `worktree C:/work/polymarket-as-rust
HEAD 929a2f4ed0df2b95612db80a94d88a0045691845
branch refs/heads/main

worktree C:/work/bare
HEAD 1234567890abcdef
bare

worktree C:/work/detached
HEAD abcdef1234567890
detached
locked in use

worktree C:/work/my project
HEAD 1111222233334444
branch refs/heads/feat/spaced name
prunable
`

const STATUS = ' M src/strategy.rs\n?? notes/new.md\nA  src/lib.rs\nR  old/name.ts -> new/name.ts\nMM src/both.ts\n'

test('the standalone generator writes the snapshot kind and version the page accepts', () => {
  expect(KIND).toBe(SNAPSHOT_KIND)
  expect(VERSION).toBe(SNAPSHOT_VERSION)
})

test('the standalone generator parses worktree porcelain exactly like the page does', () => {
  expect(standaloneWorktreeList(WORKTREES)).toEqual(parseWorktreeList(WORKTREES))
  expect(standaloneWorktreeList('')).toEqual(parseWorktreeList(''))
})

test('the standalone generator parses ahead/behind exactly like the page does', () => {
  for (const track of ['', '[ahead 2]', '[behind 3]', '[ahead 2, behind 1]', '[gone]', 'not a track']) {
    expect(standaloneUpstreamTrack(track)).toEqual(parseUpstreamTrack(track))
  }
})

test('the standalone generator parses status lines exactly like the page does', () => {
  expect(parseStatus(STATUS)).toEqual(parseStatusLines(STATUS))
  expect(parseStatus('')).toEqual(parseStatusLines(''))
})

test('the standalone generator reads the same repositories out of the same remotes', () => {
  expect(parseGitHubRemote('https://github.com/owner/name.git')).toEqual({ owner: 'owner', name: 'name' })
  expect(parseGitHubRemote('git@github.com:owner/name.git')).toEqual({ owner: 'owner', name: 'name' })
  expect(parseGitHubRemote('https://github.com/owner/name')).toEqual({ owner: 'owner', name: 'name' })
  expect(parseGitHubRemote('https://gitlab.com/owner/name.git')).toBeNull()
  expect(parseGitHubRemote('')).toBeNull()
})

test('the entry-point guard runs the generator only for the generator itself', () => {
  const self = fileURLToPath(new URL('../public/topology-snapshot.mjs', import.meta.url))
  const other = fileURLToPath(new URL('../tests/standalone-snapshot.test.ts', import.meta.url))

  expect(isEntryPoint(self)).toBe(true)
  expect(isEntryPoint(other)).toBe(false)
  expect(isEntryPoint(undefined)).toBe(false)
})

// A shell can name a symbolic link while `import.meta.url` names the real file.
// If that difference counted as "not the entry point", the generator would exit
// silently and write nothing.
test('the entry-point guard still runs the generator through a symbolic link', () => {
  const self = fileURLToPath(new URL('../public/topology-snapshot.mjs', import.meta.url))
  const dir = mkdtempSync(join(tmpdir(), 'topology-entry-'))
  const link = join(dir, 'linked-snapshot.mjs')
  try {
    symlinkSync(self, link, 'file')
  } catch {
    // Creating links needs a privilege this machine may not grant.
    rmSync(dir, { recursive: true, force: true })
    return
  }
  try {
    expect(isEntryPoint(link)).toBe(true)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the standalone generator never writes a credential into a snapshot', () => {
  expect(stripCredentials('https://user:ghp_secret@github.com/o/n.git')).toBe('https://github.com/o/n.git')
  expect(stripCredentials('git@github.com:o/n.git')).toBe('git@github.com:o/n.git')
  expect(stripCredentials(null)).toBeNull()
})

// A snapshot can end up in a repository or on an issue, so a redacted run must
// hide the same facts the same way. The rule is shared and the standalone file
// carries a copy, so both are compared here.
test('both writers redact an absolute path the same way', () => {
  const cases = [
    'C:/Users/Tiger/projects/repo-viz',
    'C:\\Users\\Tiger\\projects\\repo-viz',
    '/home/tiger/projects/repo-viz',
    '/home/tiger/projects/repo-viz/',
    'C:/Users/Tiger/projects/repo-viz/',
    '/',
    '',
    'repo-viz',
  ]
  for (const input of cases) {
    expect(standaloneNormalizePath(input, true)).toBe(normalizePath(input, true))
    expect(normalizePath(input, false)).toBe(input)
  }
  expect(normalizePath('C:/Users/Tiger/projects/repo-viz', true)).toBe('<redacted>/repo-viz')
  expect(normalizePath('/home/tiger/projects/repo-viz', true)).toBe('<redacted>/repo-viz')
  expect(normalizePath('', true)).toBe('<redacted>/repository')
})

// The page matches a snapshot to a map by fullName, and sizeKb feeds the
// repository facts. A clone with no GitHub remote has no owner to read, so both
// writers must invent the same one and size it the same way; otherwise one
// writer's snapshot is refused on the other writer's map. These two helpers are
// the only code that decides either value, so pinning them pins both writers
// without spawning a generator or running git.
test('both writers name and size a clone without a GitHub remote the same way', () => {
  for (const github of [null, { owner: 'owner', name: 'name' }]) {
    for (const folder of ['no-remote', 'repo']) {
      expect(standaloneIdentity(github, folder)).toEqual(repositoryIdentity(github, folder))
    }
  }
  expect(repositoryIdentity(null, 'no-remote')).toEqual({
    owner: 'local',
    name: 'no-remote',
    fullName: 'local/no-remote',
  })

  const objectCounts =
    'count: 12\nsize: 4096\nin-pack: 30\npacks: 1\nsize-pack: 2048\nprune-packable: 0\ngarbage: 0\nsize-garbage: 0\n'
  expect(standaloneSizeKb(objectCounts)).toBe(objectSizeKb(objectCounts))
  expect(standaloneSizeKb(objectCounts)).toBe(6144)
  expect(standaloneSizeKb('')).toBe(objectSizeKb(''))
})

// Both generators read a clone, or a folder of clones, and the README offers
// them as two forms of the same scanner. The clone they pick is therefore one
// rule, not two: pointing either at `repo/src` has to scan `repo`. The rule is
// pure so it can be compared without a Git install or a temporary tree.
test('both generators pick the same clone out of the same folder', () => {
  const cases = [
    // The target is already a clone.
    { isClone: true, parentIsClone: true, clones: ['a', 'b'], wanted: null },
    // A subfolder of a clone: the case the bun scanner used to reject.
    { isClone: false, parentIsClone: true, clones: [], wanted: null },
    { isClone: false, parentIsClone: false, clones: ['only'], wanted: null },
    { isClone: false, parentIsClone: false, clones: ['a', 'b'], wanted: 'B' },
    { isClone: false, parentIsClone: false, clones: ['a', 'b'], wanted: 'zz' },
    { isClone: false, parentIsClone: false, clones: ['a', 'b'], wanted: null },
    { isClone: false, parentIsClone: false, clones: [], wanted: null },
  ]

  for (const input of cases) {
    expect(standaloneCloneTarget(input)).toEqual(chooseCloneTarget(input))
  }

  expect(chooseCloneTarget({ isClone: false, parentIsClone: true, clones: [], wanted: null })).toEqual({ dir: '..' })
  expect(chooseCloneTarget({ isClone: false, parentIsClone: false, clones: ['a', 'b'], wanted: null })).toEqual({
    problem: 'ambiguous',
  })
})

// The default branch and the 12-week activity come from each writer's own copy
// of the same derivation, and both reach the page. A clone must not change
// shape with the generator that read it, so the copies are compared here.
test('both generators derive the same default branch and the same activity', () => {
  const branchCases = [
    { remoteHead: 'origin/main', branchNames: ['main', 'dev'], checkedOut: 'dev' },
    { remoteHead: null, branchNames: ['dev', 'master'], checkedOut: 'dev' },
    { remoteHead: null, branchNames: ['dev'], checkedOut: null },
    { remoteHead: null, branchNames: [], checkedOut: 'feature/x' },
    { remoteHead: null, branchNames: [], checkedOut: null },
    { remoteHead: 'origin/trunk', branchNames: [], checkedOut: null },
  ]
  for (const input of branchCases) {
    expect(standaloneDefaultBranch(input)).toBe(resolveDefaultBranch(input))
  }
  expect(resolveDefaultBranch({ remoteHead: null, branchNames: ['dev', 'master'], checkedOut: 'dev' })).toBe('master')
  expect(resolveDefaultBranch({ remoteHead: null, branchNames: [], checkedOut: null })).toBe('main')

  const now = Date.UTC(2026, 11, 3, 12)
  const seconds = (weeksAgo: number) => String(Math.floor((now - weeksAgo * 7 * 86_400_000) / 1000))
  const stamps = [seconds(0), seconds(0), seconds(1), seconds(11), seconds(12), 'garbage', '']
  expect(standaloneBuckets(stamps, now)).toEqual(bucketCommitActivity(stamps, now))
  expect(bucketCommitActivity(stamps, now)).toEqual([1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2])
  expect(standaloneBuckets([], now)).toEqual(new Array(12).fill(0))
})
