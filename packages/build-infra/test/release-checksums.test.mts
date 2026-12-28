import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import {
  getEmbeddedChecksums,
  parseChecksums,
  verifyReleaseChecksum,
} from '../lib/release-checksums/core.mts'
import { writeChecksumsFile } from '../lib/release-checksums/producer.mts'

describe('build-infra release checksums', () => {
  it.each(['core', 'producer'])('resolves the %s package export', name => {
    const require = createRequire(import.meta.url)
    const target = new URL(
      `../lib/release-checksums/${name}.mts`,
      import.meta.url,
    )
    expect(require.resolve(`build-infra/lib/release-checksums/${name}`)).toBe(
      fileURLToPath(target),
    )
  })

  it('round-trips an artifact through the writer and reader', async () => {
    const inputDir = mkdtempSync(path.join(tmpdir(), 'build-infra-'))
    try {
      writeFileSync(path.join(inputDir, 'example.txt'), 'example')
      const outputPath = path.join(inputDir, 'checksums.txt')
      const written = await writeChecksumsFile({
        inputDir,
        outputPath,
        quiet: true,
      })
      expect(Object.keys(written)).toEqual(['example.txt'])
      expect(parseChecksums(readFileSync(outputPath, 'utf8'))).toEqual(written)
    } finally {
      rmSync(inputDir, { force: true, recursive: true })
    }
  })

  it('reads the same manifest as the package update script', () => {
    const manifest = new URL('../release-assets.json', import.meta.url)
    expect(getEmbeddedChecksums()).toEqual(
      JSON.parse(readFileSync(manifest, 'utf8')),
    )
  })

  it('rejects an unknown asset of a listed tool', async () => {
    const result = await verifyReleaseChecksum({
      assetName: 'missing-artifact',
      filePath: 'missing-artifact',
      quiet: true,
      tool: 'binflate',
    })
    expect(result).toEqual({ source: 'embedded', valid: false })
  })
})
