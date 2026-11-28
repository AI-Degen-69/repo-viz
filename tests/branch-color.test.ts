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

test('distinguishes branch names with different non-BMP characters', () => {
  expect(getBranchColor('feature/😀', 'main')).not.toBe(getBranchColor('feature/😁', 'main'))
})
