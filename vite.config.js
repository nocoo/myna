import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { defineConfig, loadEnv } from 'vite'
import WebSocket, { WebSocketServer } from 'ws'

const LOCAL_WS_PATH = '/gemini/live'
const UPSTREAM_HOST = 'generativelanguage.googleapis.com'
const UPSTREAM_PATH = '/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent'
const MODELS = ['gemini-4-live-translate', 'gemini-4-live']

function resolveApiKey(env) {
  const fromEnv = env.GEMINI_API_KEY || env.GOOGLE_API_KEY
  if (fromEnv) return { key: fromEnv, source: 'env' }

  const providersPath = join(homedir(), '.config/magpie/providers.json')
  try {
    const raw = JSON.parse(readFileSync(providersPath, 'utf8'))
    const google = raw?.providers?.find((p) => p.id === 'google')
    if (google?.key) return { key: google.key, source: 'magpie' }
  } catch {
    // Missing or unreadable providers.json falls through to missing state
  }
  return { key: '', source: 'missing' }
}

function parseWavDuration(filePath) {
  try {
    const fd = readFileSync(filePath)
    if (fd.length < 44) return 0
    const byteRate = fd.readUInt32LE(28)
    let offset = 12
    while (offset + 8 <= fd.length) {
      const id = fd.toString('ascii', offset, offset + 4)
      const size = fd.readUInt32LE(offset + 4)
      if (id === 'data' && byteRate > 0) return Number((size / byteRate).toFixed(1))
      offset += 8 + size
    }
  } catch {
    return 0
  }
  return 0
}

function buildSampleCatalog() {
  const samples = []
  const ttsSamples = [
    {
      id: 'zh-podcast-ai-v3',
      lang: 'zh',
      category: '播客',
      title: 'AI 新闻评论（李峥 v3）',
      filePath: '/Users/nocoo/workspace/references/tts/lizheng-v3.wav',
      mime: 'audio/wav',
    },
    {
      id: 'zh-podcast-ai-v1',
      lang: 'zh',
      category: '播客',
      title: 'AI 新闻评论（李峥 v1）',
      filePath: '/Users/nocoo/workspace/references/tts/lizheng.wav',
      mime: 'audio/wav',
    },
  ]

  for (const item of ttsSamples) {
    if (!existsSync(item.filePath)) continue
    samples.push({ ...item, duration: parseWavDuration(item.filePath) })
  }

  const sttBase = '/Users/nocoo/workspace/references/stt/evals'
  const manifestPath = join(sttBase, 'manifest.json')
  if (existsSync(manifestPath)) {
    try {
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
      for (const item of manifest.evals ?? []) {
        const filePath = join(sttBase, item.audio)
        if (!existsSync(filePath)) continue
        samples.push({
          id: item.id,
          lang: item.lang,
          category: item.subject,
          title: item.title,
          duration: item.duration ?? 0,
          filePath,
          mime: 'audio/mpeg',
        })
      }
    } catch {
      // Ignore malformed manifest
    }
  }

  return samples
}

function sendSampleFile(req, res, entry) {
  const stat = statSync(entry.filePath)
  const total = stat.size
  res.setHeader('content-type', entry.mime)
  res.setHeader('accept-ranges', 'bytes')
  res.setHeader('cache-control', 'no-cache')

  const range = req.headers.range
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range)
    if (!match) {
      res.statusCode = 416
      res.setHeader('content-range', `bytes */${total}`)
      res.end()
      return
    }
    const start = match[1] ? Number(match[1]) : 0
    const end = match[2] ? Math.min(total - 1, Number(match[2])) : total - 1
    if (start > end || start >= total) {
      res.statusCode = 416
      res.setHeader('content-range', `bytes */${total}`)
      res.end()
      return
    }
    res.statusCode = 206
    res.setHeader('content-range', `bytes ${start}-${end}/${total}`)
    res.setHeader('content-length', end - start + 1)
    createReadStream(entry.filePath, { start, end }).pipe(res)
    return
  }

  res.setHeader('content-length', total)
  createReadStream(entry.filePath).pipe(res)
}

function clampCloseCode(code) {
  if (!code || code === 1005 || code === 1006 || code === 1015) return 1000
  if (code < 1000 || (code >= 1004 && code <= 1006) || code >= 5000) return 1011
  return code
}

function geminiLivePlugin(env) {
  const { key: apiKey, source: keySource } = resolveApiKey(env)
  const catalog = buildSampleCatalog()
  const byId = new Map(catalog.map((s) => [s.id, s]))

  return {
    name: 'gemini-live-translate-proxy',
    configureServer(server) {
      server.middlewares.use('/api/config', (_req, res) => {
        res.setHeader('content-type', 'application/json')
        res.end(
          JSON.stringify({
            ready: Boolean(apiKey),
            keySource,
            wsPath: LOCAL_WS_PATH,
            models: MODELS,
          }),
        )
      })

      server.middlewares.use('/api/samples', (_req, res) => {
        res.setHeader('content-type', 'application/json')
        res.end(
          JSON.stringify({
            samples: catalog.map(({ id, lang, category, title, duration }) => ({
              id,
              lang,
              category,
              title,
              duration,
              url: `/samples/${encodeURIComponent(id)}`,
            })),
          }),
        )
      })

      server.middlewares.use('/samples', (req, res, next) => {
        const id = decodeURIComponent((req.url ?? '/').split('?')[0]).replace(/^\/+/, '')
        const entry = byId.get(id)
        if (!entry) return next()
        sendSampleFile(req, res, entry)
      })

      const wss = new WebSocketServer({ noServer: true })

      wss.on('connection', (client) => {
        if (!apiKey) {
          client.close(1008, 'Gemini API key is not configured')
          return
        }

        const upstreamUrl = `wss://${UPSTREAM_HOST}${UPSTREAM_PATH}?key=${encodeURIComponent(apiKey)}`
        const upstream = new WebSocket(upstreamUrl)
        const backlog = []

        const forwardToUpstream = (data, isBinary) => {
          if (upstream.readyState === WebSocket.OPEN) {
            upstream.send(data, { binary: isBinary })
          } else if (upstream.readyState === WebSocket.CONNECTING) {
            backlog.push([data, isBinary])
          }
        }

        client.on('message', forwardToUpstream)

        upstream.on('open', () => {
          for (const [data, isBinary] of backlog.splice(0)) {
            upstream.send(data, { binary: isBinary })
          }
        })

        upstream.on('message', (data, isBinary) => {
          if (client.readyState === WebSocket.OPEN) {
            client.send(data, { binary: isBinary })
          }
        })

        upstream.on('error', (err) => {
          server.config.logger.error(`[gemini-live] upstream error: ${err.message}`)
          if (client.readyState === WebSocket.OPEN) {
            client.close(1011, err.message.slice(0, 120))
          }
        })

        upstream.on('close', (code, reason) => {
          if (client.readyState === WebSocket.OPEN) {
            client.close(clampCloseCode(code), reason?.toString().slice(0, 120) || '')
          }
        })

        client.on('close', () => {
          if (upstream.readyState === WebSocket.OPEN || upstream.readyState === WebSocket.CONNECTING) {
            upstream.close()
          }
        })

        client.on('error', () => {
          upstream.terminate()
        })
      })

      server.httpServer.on('upgrade', (req, socket, head) => {
        const { pathname } = new URL(req.url ?? '/', 'http://localhost')
        if (pathname !== LOCAL_WS_PATH) return
        wss.handleUpgrade(req, socket, head, (client) => wss.emit('connection', client))
      })

      server.httpServer.on('close', () => wss.close())
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    server: { port: 5200, strictPort: true },
    plugins: [geminiLivePlugin(env)],
  }
})
