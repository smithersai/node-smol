/**
 * The fleet core looks for release-assets.json beside its own nearest
 * package.json. This workspace owns its manifest under packages/build-infra,
 * so keep the manifest-dependent functions here and share the file helpers.
 */

import { readFileSync } from 'node:fs'

import type { Hash } from '@socketsecurity/lib/integrity'
import { equalHashes, parseHash } from '@socketsecurity/lib/integrity'
import { getDefaultLogger } from '@socketsecurity/lib/logger/default'

import {
  computeFileHash,
  type EmbeddedChecksums,
  type VerifyConfig,
  type VerifyResult,
} from '../../../../scripts/fleet/build-infra/lib/release-checksums/core.mts'

export {
  computeFileHash,
  parseChecksums,
  type EmbeddedChecksums,
  type ToolConfig,
  type VerifyConfig,
  type VerifyResult,
} from '../../../../scripts/fleet/build-infra/lib/release-checksums/core.mts'

const logger = getDefaultLogger()
let embeddedChecksums: EmbeddedChecksums | undefined

export function getEmbeddedChecksums(): EmbeddedChecksums | undefined {
  if (!embeddedChecksums) {
    try {
      const manifest = new URL('../../release-assets.json', import.meta.url)
      embeddedChecksums = JSON.parse(readFileSync(manifest, 'utf8'))
    } catch {
      return undefined
    }
  }
  return embeddedChecksums
}

export function getEmbeddedChecksum(
  tool: string,
  assetName: string,
): { checksum: string; tag: string } | undefined {
  const config = getEmbeddedChecksums()?.[tool]
  const checksum = config?.checksums?.[assetName]
  return config && checksum ? { checksum, tag: config.tag } : undefined
}

// Keep the verification policy in sync with the fleet core.
export async function verifyReleaseChecksum(
  config: VerifyConfig,
): Promise<VerifyResult> {
  const {
    assetName,
    filePath,
    quiet = false,
    tool,
  } = { __proto__: null, ...config } as typeof config

  const embedded = getEmbeddedChecksum(tool, assetName)
  if (embedded) {
    let expectedHash: Hash
    try {
      expectedHash = parseHash(embedded.checksum)
    } catch {
      if (!quiet) {
        logger.fail(
          `Malformed checksum pin for ${assetName} in release-assets.json (tool: ${tool})`,
        )
        logger.fail(
          `Saw "${embedded.checksum}" — wanted a sha256/384/512 SRI string or hex digest. Fix the pin in release-assets.json.`,
        )
      }
      return {
        expected: embedded.checksum,
        source: 'embedded',
        valid: false,
      }
    }
    const actual = await computeFileHash(filePath, expectedHash.algorithm)
    return {
      actual,
      expected: embedded.checksum,
      source: 'embedded',
      valid: equalHashes(actual, expectedHash),
    }
  }

  const embeddedData = getEmbeddedChecksums()
  const toolBlock = embeddedData?.[tool]
  if (toolBlock?.checksums && Object.keys(toolBlock.checksums).length > 0) {
    if (!quiet) {
      logger.fail(
        `No embedded checksum for ${assetName} in release-assets.json (tool: ${tool})`,
      )
      logger.fail(`Bump the tag + checksums in release-assets.json to update`)
    }
    return { source: 'embedded', valid: false }
  }

  if (config.allowUnlisted) {
    if (!quiet) {
      logger.warn(
        `No checksums found for ${tool}; allowUnlisted set, skipping verification`,
      )
    }
    return { skipped: true, valid: true }
  }
  // Fail closed: an untracked tool is unverified, so it must not pass.
  if (!quiet) {
    logger.fail(
      `No checksums found for ${tool} in release-assets.json — refusing to ` +
        `treat the download as verified. Add ${tool} to release-assets.json, ` +
        `or pass allowUnlisted to skip intentionally.`,
    )
  }
  return { skipped: true, valid: false }
}
