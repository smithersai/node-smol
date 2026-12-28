import { describe, expect, it } from 'vitest'
import process from 'node:process'

/**
 * @file Tests LIEF support detection and silent exit behavior.
 *   Verifies that:
 *
 *   1. LIEF detection works correctly
 *   2. When LIEF is disabled, --build-sea flag is silently ignored
 *   3. Debug logging works with NODE_DEBUG_NATIVE=smol_sea Note: These tests
 *      require a built smol binary at
 *      build/{dev,prod}/{platform-arch}/out/Final/node/. Run `pnpm build --dev`
 *      first to create the binary.
 */

import { existsSync } from 'node:fs'

import { spawn } from '@socketsecurity/lib-stable/process/spawn/child'

import { expectLiefEnabled, hasLiefSupport } from '../helpers/lief.mts'
import { getLatestFinalBinary } from '../paths.mts'

// Get the latest Final binary from build/{dev,prod}/{platform-arch}/out/Final/node/
const finalBinaryPath = getLatestFinalBinary()

// Skip all tests if no final binary is available
const skipTests = !finalBinaryPath || !existsSync(finalBinaryPath)

describe.skipIf(skipTests)('LIEF availability', () => {
  it.runIf(expectLiefEnabled())(
    'should detect LIEF when requested by the build',
    async () => {
      expect(await hasLiefSupport()).toBeTruthy()
    },
  )

  // The no-LIEF fallback also exits successfully. Only running the script
  // proves that option validation cleared the flag and let Node continue.
  const args = [
    '--build-sea',
    '/nonexistent/test.json',
    '-e',
    'console.log("application ran")',
  ]

  it('should run the application without a fallback warning when LIEF is disabled', async ({
    skip,
  }) => {
    if (!finalBinaryPath || (await hasLiefSupport())) {
      return skip()
    }

    const result = await spawn(finalBinaryPath, args, {
      env: { ...process.env, NODE_DEBUG_NATIVE: '' },
      timeout: 5000,
    })

    expect(result.code).toBe(0)
    expect(result.stdout.trim()).toBe('application ran')
    expect(result.stderr).not.toContain('LIEF')
  })

  it('should log the ignored flag with NODE_DEBUG_NATIVE=smol_sea when LIEF is disabled', async ({
    skip,
  }) => {
    if (!finalBinaryPath || (await hasLiefSupport())) {
      return skip()
    }

    const result = await spawn(finalBinaryPath, args, {
      env: { ...process.env, NODE_DEBUG_NATIVE: 'smol_sea' },
      timeout: 5000,
    })

    expect(result.code).toBe(0)
    expect(result.stdout.trim()).toBe('application ran')
    expect(result.stderr).toContain('--build-sea flag encountered')
    expect(result.stderr).toContain('Clearing flag')
    expect(result.stderr).not.toContain('BuildSingleExecutable')
  })
})
