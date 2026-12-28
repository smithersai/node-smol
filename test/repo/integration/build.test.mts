import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'

import { spawnSync } from '@socketsecurity/lib-stable/process/spawn/child'
import { describe, expect, it } from 'vitest'

import { extractPrebakePlan } from '../../../scripts/repo/build.mts'
import { REPO_ROOT } from '../../../scripts/repo/paths.mts'

function runBuild(...args: string[]) {
  const result = spawnSync(
    process.execPath,
    ['scripts/repo/build.mts', ...args],
    {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      env: { PATH: '' },
      stdio: 'pipe',
      timeout: 10_000,
    },
  )
  return { code: result.status, output: `${result.stdout}\n${result.stderr}` }
}

describe('repository build commands', () => {
  it('rejects incomplete platform lists before starting a build', () => {
    const image = { dockerfile: 'Dockerfile', name: 'fixture' }
    for (const platforms of [[], ['linux/amd64', null], [' '], 'linux/arm64']) {
      const plan = extractPrebakePlan({
        docker: {
          prebakes: {
            prebakes: [{ ...image, platforms }],
            registry: 'example.test',
          },
        },
      })
      expect(plan).toBe('docker.prebakes.prebakes[0] has invalid platforms')
    }
  })

  it('prints the base image plan without Docker on PATH', () => {
    const { code, output } = runBuild('--dry-run')
    expect(code).toBe(0)
    expect(output).toContain('docker buildx build')
    expect(output).toContain('node-smol/base:latest')
    expect(output).toContain('--load')
  })

  it('directs binary builds to the workspace package and its build script', () => {
    const { code, output } = runBuild('--target', 'binary')
    expect(code).toBe(1)
    const dir = path.join(REPO_ROOT, 'packages/node-smol-builder')
    const manifest = JSON.parse(
      readFileSync(path.join(dir, 'package.json'), 'utf8'),
    ) as { name: string; scripts: { build: string } }
    expect(output).toContain(`pnpm --filter ${manifest.name} run build`)
    expect(output).toContain('packages/node-smol-builder/README.md')
    expect(existsSync(path.join(dir, 'README.md'))).toBe(true)
    const [node, entry] = manifest.scripts.build.split(' ')
    expect(node).toBe('node')
    expect(existsSync(path.join(dir, entry!))).toBe(true)
  })
})
