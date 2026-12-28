import process from 'node:process'

import { isMainModule } from '../fleet/_shared/is-main-module.mts'
import { REPO_ROOT } from './paths.mts'

const packageDirs = new Map([
  ['@node-smol/ai', 'packages/npm/@node-smol/ai'],
  ['ai-infra', 'packages/ai-infra'],
  ['smol-ai-builder', 'packages/smol-ai-builder'],
])

export function smolAiTestDirectory(packageName: string): string {
  const directory = packageDirs.get(packageName)
  if (!directory) {
    throw new Error(
      `Unknown smol-ai test package "${packageName}". Run scripts/repo/run-smol-ai-tests.mts with one of ${[...packageDirs.keys()].join(', ')}.`,
    )
  }
  return directory
}

if (isMainModule(import.meta.url)) {
  const [packageName = '', ...args] = process.argv.slice(2)
  const dir = smolAiTestDirectory(packageName)
  // The shared config resolves setup files from the repository root.
  process.chdir(REPO_ROOT)
  const { parseCLI, startVitest } = await import('vitest/node')
  const { filter, options } = parseCLI(['vitest', 'run', ...args])
  const ctx = await startVitest('test', filter, {
    ...options,
    config: '.config/repo/vitest.config.mts',
    dir,
    passWithNoTests: false,
  })
  if (!ctx.shouldKeepServer()) {
    await ctx.exit()
  }
}
