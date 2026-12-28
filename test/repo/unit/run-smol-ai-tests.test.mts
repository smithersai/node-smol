import { readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { REPO_ROOT } from '../../../scripts/repo/paths.mts'
import { smolAiTestDirectory } from '../../../scripts/repo/run-smol-ai-tests.mts'

describe('smol-ai package test commands', () => {
  it.each([
    'packages/ai-infra',
    'packages/npm/@node-smol/ai',
    'packages/smol-ai-builder',
  ])('runs the shared entry point for %s in its own directory', directory => {
    const cwd = path.join(REPO_ROOT, directory)
    const manifest = JSON.parse(
      readFileSync(path.join(cwd, 'package.json'), 'utf8'),
    ) as { name: string; scripts: { test: string } }
    const [node, script, selector] = manifest.scripts.test.split(' ')
    expect(node).toBe('node')
    expect(path.resolve(cwd, script!)).toBe(
      path.join(REPO_ROOT, 'scripts/repo/run-smol-ai-tests.mts'),
    )
    expect(selector).toBe(manifest.name)
    expect(smolAiTestDirectory(selector!)).toBe(directory)
  })

  it('rejects missing or unknown package names', () => {
    expect(() => smolAiTestDirectory('')).toThrow()
    expect(() => smolAiTestDirectory('../')).toThrow()
  })
})
