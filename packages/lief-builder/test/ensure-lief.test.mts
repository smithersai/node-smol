/**
 * @file Tests for lief-builder library exports.
 */

import { safeDeleteSync } from '@socketsecurity/lib-stable/fs/safe'
import { describe, expect, expectTypeOf, it } from 'vitest'

import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  getLiefLibPath,
  getLiefLibPathAt,
  liefExists,
  liefExistsAt,
} from '../lib/ensure-lief.mts'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const packageRoot = path.join(__dirname, '..')

describe('lief-builder', () => {
  describe(liefExistsAt, () => {
    it.each([
      { libraries: [], expected: undefined },
      { libraries: ['LIEF.lib'], expected: 'LIEF.lib' },
      { libraries: ['libLIEF.a'], expected: 'libLIEF.a' },
      { libraries: ['LIEF.lib', 'libLIEF.a'], expected: 'libLIEF.a' },
    ])('checks headers and resolves $libraries', ({ libraries, expected }) => {
      const root = mkdtempSync(path.join(os.tmpdir(), 'lief-builder-'))
      try {
        for (const header of [false, true]) {
          for (const config of [false, true]) {
            const dir = path.join(root, `${header}-${config}`)
            const include = path.join(dir, 'include', 'LIEF')
            mkdirSync(include, { recursive: true })
            for (const library of libraries) {
              writeFileSync(path.join(dir, library), '')
            }
            if (header) {
              writeFileSync(path.join(include, 'LIEF.hpp'), '')
            }
            if (config) {
              writeFileSync(path.join(include, 'config.h'), '')
            }
            expect(getLiefLibPathAt(dir)).toBe(
              expected && path.join(dir, expected),
            )
            expect(liefExistsAt(dir)).toBe(header && config && !!expected)
          }
        }
      } finally {
        safeDeleteSync(root)
      }
    })

    it('should return false for non-existent directory', () => {
      const result = liefExistsAt('/non/existent/path')
      expect(result).toBeFalsy()
    })

    it('should return false for empty directory', () => {
      const result = liefExistsAt(packageRoot)
      expect(result).toBeFalsy()
    })
  })

  describe(liefExists, () => {
    it('should return boolean', () => {
      const result = liefExists()
      expectTypeOf(result).toBeBoolean()
    })

    it('should accept build mode parameter', () => {
      const devResult = liefExists('dev')
      const prodResult = liefExists('prod')
      expectTypeOf(devResult).toBeBoolean()
      expectTypeOf(prodResult).toBeBoolean()
    })
  })

  describe(getLiefLibPath, () => {
    it('should return undefined or string', () => {
      const result = getLiefLibPath()
      expect(result === undefined || typeof result === 'string').toBeTruthy()
    })

    it('should accept build mode parameter', () => {
      const devResult = getLiefLibPath('dev')
      const prodResult = getLiefLibPath('prod')
      expect(
        devResult === undefined || typeof devResult === 'string',
      ).toBeTruthy()
      expect(
        prodResult === undefined || typeof prodResult === 'string',
      ).toBeTruthy()
    })
  })
})
