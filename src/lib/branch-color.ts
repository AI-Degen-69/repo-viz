function hashBranchName(name: string): number {
  let hash = 2166136261
  for (let index = 0; index < name.length; index += 1) {
    hash ^= name.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

export function getBranchColor(branchName: string, defaultBranch: string): string {
  if (branchName === defaultBranch) return 'var(--color-brand)'

  const hue = 48 + (hashBranchName(branchName) / 0xffffffff) * 288
  return `hsl(${hue.toFixed(2)} 78% 68%)`
}
