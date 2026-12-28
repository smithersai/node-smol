'use strict'

// Documentation: docs/additions/lib/internal/socketsecurity/http/client.js.md

const {
  ArrayPrototypePush,
  Error: ErrorCtor,
  JSONParse,
  ObjectFreeze,
  StringPrototypeStartsWith,
} = primordials

const {
  BufferConcat,
  BufferPrototypeToString,
} = require('internal/socketsecurity/safe-references')

const {
  DEFAULT_KEEP_ALIVE_MAX_TIMEOUT,
  DEFAULT_KEEP_ALIVE_TIMEOUT,
} = require('internal/socketsecurity/http/constants')

// Lazy module loading.
let _http, _https
function getHttp() {
  return _http || (_http = require('http'))
}
function getHttps() {
  return _https || (_https = require('https'))
}

// Shared agents with keep-alive for connection reuse.
let _httpAgent, _httpsAgent
let dispatcher

function getHttpAgent() {
  if (!_httpAgent) {
    _httpAgent = new (getHttp().Agent)({
      keepAlive: true,
      maxSockets: 64,
      maxFreeSockets: 16,
      timeout: 30_000,
    })
  }
  return _httpAgent
}

function getHttpsAgent() {
  if (!_httpsAgent) {
    _httpsAgent = new (getHttps().Agent)({
      keepAlive: true,
      maxSockets: 64,
      maxFreeSockets: 16,
      timeout: 30_000,
    })
  }
  return _httpsAgent
}

// Default response body cap. A misbehaving server can stream unbounded
// bytes; without a cap the client buffers all of it in memory and OOMs.
// 100 MB is generous for normal use; callers can override via maxBodyBytes.
const DEFAULT_MAX_BODY_BYTES = 100 * 1024 * 1024

// Both transports expose a readable byte stream. Leaving the async iterator
// on a size error destroys the stream without buffering the remaining body.
async function bufferResponse({ statusCode, headers }, stream, maxBodyBytes) {
  const chunks = []
  let received = 0
  for await (const chunk of stream) {
    received += chunk.length
    if (received > maxBodyBytes) {
      throw new ErrorCtor(`Response body exceeds maxBodyBytes (${maxBodyBytes})`)
    }
    ArrayPrototypePush(chunks, chunk)
  }
  const bytes = BufferConcat(chunks)
  const contentType = headers['content-type'] || ''
  const isText =
    StringPrototypeStartsWith(contentType, 'text/') ||
    StringPrototypeStartsWith(contentType, 'application/json')
  const body = isText ? BufferPrototypeToString(bytes, 'utf8') : bytes

  return ObjectFreeze({
    __proto__: null,
    status: statusCode,
    headers,
    body,
    json() {
      return JSONParse(isText ? body : BufferPrototypeToString(bytes, 'utf8'))
    },
  })
}

/**
 * Make an HTTP request. Returns a plain result with body already buffered.
 *
 * @param {string|URL} url The URL to request
 * @param {object} [options] Request options
 * @param {string} [options.method='GET'] HTTP method
 * @param {object} [options.headers] Request headers
 * @param {string|Buffer} [options.body] Request body
 * @param {number} [options.timeout=30_000] Request timeout in ms
 * @param {number} [options.maxBodyBytes=104857600] Reject responses larger than this
 * @param {AbortSignal} [options.signal] AbortSignal for cancellation
 * @returns {Promise<{status: number, headers: object, body: string|Buffer, json: function}>}
 */
function request(url, options) {
  const opts = options ? { __proto__: null, ...options } : { __proto__: null }
  const {
    method = 'GET',
    headers,
    body: reqBody,
    timeout = 30_000,
    maxBodyBytes = DEFAULT_MAX_BODY_BYTES,
    signal,
  } = opts

  const parsedUrl = typeof url === 'string' ? new URL(url) : url
  if (dispatcher) {
    return dispatcher
      .request({
        origin: parsedUrl.origin,
        path: parsedUrl.pathname + parsedUrl.search,
        method,
        // Undici otherwise waits for GET headers before dispatching the next request.
        blocking: method !== 'GET' && method !== 'HEAD',
        headers,
        body: reqBody,
        signal,
        headersTimeout: timeout,
        bodyTimeout: timeout,
      })
      .then(res => bufferResponse(res, res.body, maxBodyBytes))
      .catch(error => {
        if (
          error?.code === 'UND_ERR_HEADERS_TIMEOUT' ||
          error?.code === 'UND_ERR_BODY_TIMEOUT' ||
          error?.code === 'UND_ERR_CONNECT_TIMEOUT'
        ) {
          throw new ErrorCtor('Request timeout', { cause: error })
        }
        throw error
      })
  }

  const isHttps = parsedUrl.protocol === 'https:'
  const httpMod = isHttps ? getHttps() : getHttp()
  const agent = isHttps ? getHttpsAgent() : getHttpAgent()

  return new Promise((resolve, reject) => {
    const req = httpMod.request(
      parsedUrl,
      { method, headers, agent, timeout, signal },
      res => bufferResponse(res, res, maxBodyBytes).then(resolve, reject),
    )
    req.on('error', reject)
    req.on('timeout', () => {
      req.destroy(new ErrorCtor('Request timeout'))
    })

    if (reqBody) {
      req.write(reqBody)
    }
    req.end()
  })
}

/**
 * Configure pipelining for the HTTP client.
 *
 * Requires undici to be installed in the project's node_modules.
 * Without an absolute entry script or Undici, this is a no-op.
 *
 * @param {number} depth Pipelining depth (1 = serial, N > 1 = pipelined)
 * @param {object} [options] Agent options
 * @param {number} [options.connections] Max connections per origin
 */
function setPipelining(depth, options) {
  // Builtin require resolves only builtins. Resolve the optional dependency
  // from the application entry, never from a guessed working directory.
  const entry = process.argv[1]
  if (!entry || !require('path').isAbsolute(entry)) return
  let undici
  try {
    if (!require('fs').statSync(entry).isFile()) return
    undici = require('module').createRequire(entry)('undici')
  } catch {
    return
  }

  const previous = dispatcher
  dispatcher = new undici.Agent({
    pipelining: depth,
    connections: options?.connections,
    keepAliveTimeout: DEFAULT_KEEP_ALIVE_TIMEOUT,
    keepAliveMaxTimeout: DEFAULT_KEEP_ALIVE_MAX_TIMEOUT,
  })
  // Drain earlier requests without disturbing unrelated fetch/Undici callers.
  previous?.close().catch(error => process.emitWarning(error))
}

module.exports = {
  __proto__: null,
  request,
  setPipelining,
}
