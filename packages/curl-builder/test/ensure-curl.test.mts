/**
 * @file Tests for curl-builder library exports.
 */

import { safeDeleteSync } from '@socketsecurity/lib-stable/fs/safe'
import { describe, expect, it } from 'vitest'

import { mkdtempSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { curlExistsAt, getCheckpointChain } from '../lib/ensure-curl.mts'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const packageRoot = path.join(__dirname, '..')

describe('curl-builder', () => {
  describe(curlExistsAt, () => {
    it('requires every archive in the curl and mbedTLS installation', () => {
      const root = mkdtempSync(path.join(os.tmpdir(), 'curl-builder-'))
      const files = [
        'libcurl.a',
        'libmbedtls.a',
        'libmbedx509.a',
        'libmbedcrypto.a',
      ]
      try {
        for (let mask = 0; mask < 16; mask += 1) {
          for (const [index, file] of files.entries()) {
            const target = path.join(root, file)
            if (mask & (1 << index)) {
              writeFileSync(target, '')
            } else {
              safeDeleteSync(target)
            }
          }
          expect(curlExistsAt(root), `archive mask ${mask}`).toBe(mask === 15)
        }
      } finally {
        safeDeleteSync(root)
      }
    })

    it('should return false for non-existent directory', () => {
      const result = curlExistsAt('/non/existent/path')
      expect(result).toBeFalsy()
    })

    it('should return false for empty directory', () => {
      const result = curlExistsAt(packageRoot)
      expect(result).toBeFalsy()
    })
  })

  describe(getCheckpointChain, () => {
    it('should return an array of checkpoint names', () => {
      const chain = getCheckpointChain()
      expect(Array.isArray(chain)).toBeTruthy()
      expect(chain.length).toBeGreaterThan(0)
    })

    it('should contain finalized checkpoint', () => {
      const chain = getCheckpointChain()
      expect(chain.some(c => c.includes('finalized'))).toBeTruthy()
    })
  })
})
