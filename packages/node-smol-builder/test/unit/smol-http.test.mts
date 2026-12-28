/**
 * @file Unit tests for node:smol-http (system Node baseline).
 *   On system Node, `node:smol-http` is NOT a builtin. The integration
 *   suite asserts the inverse on the built smol binary.
 */

import { describe, expect, it, vi } from 'vitest'

import '../helpers/primordials-shim.mts'

import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { builtinModules, createRequire, isBuiltin } from 'node:module'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import { compileFunction } from 'node:vm'

describe('node:smol-http (system Node)', () => {
  it('isBuiltin() reports false on system Node', () => {
    expect(isBuiltin('node:smol-http')).toBe(false)
    expect(isBuiltin('smol-http')).toBe(false)
  })

  it('builtinModules does not include smol-http on system Node', () => {
    expect(builtinModules).not.toContain('smol-http')
    expect(builtinModules).not.toContain('node:smol-http')
  })
})

// Run the builtin source with the same require boundary it has inside Node.
// Only a project require can see the optional Undici dependency.
function loadClient(undici?: object, entry = fileURLToPath(import.meta.url)) {
  const source = new URL(
    '../../additions/source-patched/lib/internal/socketsecurity/http/client.js',
    import.meta.url,
  )
  const require = createRequire(import.meta.url)
  const internalRequire = (name: string) => {
    switch (name) {
      case 'internal/socketsecurity/http/constants':
        return {
          DEFAULT_KEEP_ALIVE_MAX_TIMEOUT: 600_000,
          DEFAULT_KEEP_ALIVE_TIMEOUT: 10_000,
        }
      case 'internal/socketsecurity/safe-references':
        return {
          BufferConcat: Buffer.concat,
          BufferPrototypeToString: (buf: Buffer) => buf.toString('utf8'),
        }
      case 'https':
        throw new Error('Unexpected native HTTPS request')
      case 'module':
        return {
          createRequire: (from: string) => (id: string) => {
            if (from === entry && id === 'undici' && undici) return undici
            throw new Error(`Unavailable project dependency: ${id}`)
          },
        }
      default:
        if (!isBuiltin(name)) throw new Error(`Not a builtin: ${name}`)
        return require(name)
    }
  }
  const module = { exports: {} }
  const load = compileFunction(readFileSync(source, 'utf8'), [
    'module',
    'require',
    'process',
  ])
  load(module, internalRequire, { argv: [process.execPath, entry] })
  return module.exports as {
    request: (url: string, options?: object) => Promise<{
      body: Buffer | string
      json: () => unknown
      status: number
    }>
    setPipelining: (depth: number, options?: object) => void
  }
}

describe('node:smol-http client', () => {
  it('keeps the native transport when the entry script or Undici is missing', async () => {
    const server = createServer((_req, res) => {
      res.setHeader('content-type', 'text/plain')
      res.end('native')
    })
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    try {
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('No port')
      const url = `http://127.0.0.1:${address.port}/`
      const Agent = vi.fn()
      for (const client of [
        loadClient(),
        loadClient({ Agent }, ''),
        loadClient({ Agent }, fileURLToPath(new URL('.', import.meta.url))),
      ]) {
        expect((await client.request(url)).body).toBe('native')
        client.setPipelining(3)
        expect((await client.request(url)).body).toBe('native')
        await expect(client.request(url, { maxBodyBytes: 3 })).rejects.toThrow(
          'Response body exceeds maxBodyBytes (3)',
        )
      }
      expect(Agent).not.toHaveBeenCalled()
    } finally {
      server.closeAllConnections()
      server.close()
    }
  })

  it('scopes pipelining to one client and drains the previous agent', async () => {
    const setGlobalDispatcher = vi.fn()
    const close = vi.fn(async () => {})
    const request = vi.fn(async () => ({
      body: Readable.from([Buffer.from('{"ok":true}')]),
      headers: { 'content-type': 'application/json' },
      statusCode: 201,
    }))
    const options: object[] = []
    class Agent {
      close = close
      request = request
      constructor(config: object) {
        options.push(config)
      }
    }
    const client = loadClient({ Agent, setGlobalDispatcher })
    expect(options).toEqual([])
    client.setPipelining(4, { connections: 2 })
    expect(options[0]).toMatchObject({ connections: 2, pipelining: 4 })
    const origin = 'https://example.invalid'
    const url = `${origin}/items?page=1`
    const signal = new AbortController().signal
    const result = await client.request(url, {
      body: 'data',
      headers: { 'x-test': 'ok' },
      method: 'POST',
      signal,
      timeout: 500,
    })
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        blocking: true,
        body: 'data',
        bodyTimeout: 500,
        headers: { 'x-test': 'ok' },
        headersTimeout: 500,
        method: 'POST',
        origin,
        path: '/items?page=1',
        signal,
      }),
    )
    expect(result.status).toBe(201)
    expect(result.json()).toEqual({ ok: true })
    await expect(client.request(url, { maxBodyBytes: 3 })).rejects.toThrow(
      'Response body exceeds maxBodyBytes (3)',
    )
    expect(request).toHaveBeenLastCalledWith(
      expect.objectContaining({ blocking: false, method: 'GET' }),
    )
    request.mockRejectedValueOnce({ code: 'UND_ERR_HEADERS_TIMEOUT' })
    await expect(client.request(url)).rejects.toThrow('Request timeout')
    client.setPipelining(2)
    expect(close).toHaveBeenCalledTimes(1)
    expect(setGlobalDispatcher).not.toHaveBeenCalled()
  })
})
