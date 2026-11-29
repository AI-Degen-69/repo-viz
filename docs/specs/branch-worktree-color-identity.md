# Branch and worktree color identity

## Problem

The topology uses mostly neutral branch paths and nodes, while local checkout
markers use one shared color. In repositories with several branches and
worktrees, these elements are difficult to tell apart and associate.

## Goal

Give each branch a distinct, consistent visual identity in the topology. Make
the default branch prominent, and use the owning branch's identity for a
worktree attached to that branch.

## Design

- Give the default branch a bold, dedicated color that is distinct from every
  non-default branch.
- Give each non-default branch a readable color derived deterministically from
  its name. Its color must not depend on branch display order, selection, or
  whether the map is expanded.
- Apply a branch's identity color consistently to its path, node, and label
  accents. Preserve selection emphasis and dimming without changing the
  branch's identity.
- A worktree attached to a branch uses that branch's color. Worktrees for the
  default branch use the default branch color.
- A detached worktree has no branch identity and keeps a neutral checkout
  accent.
- Keep pull-request status, dirty state, and other metadata readable through
  existing shapes, icons, and text. Color is supplementary, not the only
  signal.
- Preserve the distinct meanings of the default branch, Remote HEAD, YOU ARE
  HERE, and local checkout. Do not change topology, snapshot parsing,
  selection, or worktree aggregation.

## Approaches considered

1. **Stable branch identity colors — selected.** Derive colors from branch
   names so they remain associated through sorting and expansion; checkout
   markers inherit the branch color.
2. **Curated palette in display order.** Offers deliberate palette control,
   but adding or reordering branches can recolor existing ones and large
   repositories must repeat colors.
3. **Independent colors for each worktree.** Separates every worktree, but
   breaks the association between a worktree and its branch.

## Acceptance checks

- The default branch is visually bold and has a color distinct from all
  non-default branches.
- Non-default branches have deterministic colors that remain the same when
  branches are reordered, selected, or expanded.
- Each branch's path, node, and label accents use the same identity color.
- Branch-attached worktree markers use their branch's color, including
  checkouts of the default branch.
- Detached checkout markers retain a neutral accent.
- Existing pull-request status, dirty-state information, labels, and selection
  behavior remain understandable.
- Remote HEAD and YOU ARE HERE retain their existing semantic distinction.
- Color is not the only cue for branch identity or status.

## Validation

- Add focused tests for deterministic branch color assignment and for
  default-branch and worktree color association.
- Run the relevant tests, typecheck, and production build.
- Inspect a repository with multiple branches and local worktrees at normal
  and fit zoom to check color distinction, label readability, and selection
  behavior.

## Relevant areas

- `src/components/topology-canvas.tsx`
- `src/lib/topology.ts`
- `tests/topology.test.ts`
