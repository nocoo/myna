import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { defineConfig, loadEnv } from 'vite'
import WebSocket, { WebSocketServer } from 'ws'
import {
  extractVideoId,
  fetchYoutubeInfo,
  serveYoutubeStream,
  YOUTUBE_PRESETS,
} from './src/server/youtube-stream.js'

const LOCAL_WS_PATH = '/gemini/live'
const UPSTREAM_HOST = 'generativelanguage.googleapis.com'
const UPSTREAM_PATH =
  '/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent'
const MODELS = ['gemini-4-live-translate', 'gemini-4-live-translate-native', 'gemini-4-live']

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

function clampCloseCode(code) {
  if (!code || code === 1005 || code === 1006 || code === 1015) return 1000
  if (code < 1000 || (code >= 1004 && code <= 1006) || code >= 5000) return 1011
  return code
}

function sendJson(res, status, data) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json')
  res.end(JSON.stringify(data))
}

function geminiLivePlugin(env) {
  const { key: apiKey, source: keySource } = resolveApiKey(env)

  return {
    name: 'gemini-live-translate-proxy',
    configureServer(server) {
      server.middlewares.use('/api/config', (_req, res) => {
        sendJson(res, 200, {
          ready: Boolean(apiKey),
          keySource,
          wsPath: LOCAL_WS_PATH,
          models: MODELS,
        })
      })

      server.middlewares.use('/api/youtube/presets', (_req, res) => {
        sendJson(res, 200, { presets: YOUTUBE_PRESETS })
      })

      server.middlewares.use('/api/youtube/info', async (req, res) => {
        const url = new URL(req.url ?? '/', 'http://localhost')
        const videoId = extractVideoId(url.searchParams.get('url'))
        if (!videoId) {
          sendJson(res, 400, { error: '请输入有效的 YouTube 链接或 11 位 Video ID' })
          return
        }
        try {
          const info = await fetchYoutubeInfo(videoId)
          sendJson(res, 200, info)
        } catch (err) {
          sendJson(res, 500, { error: err.message })
        }
      })

      server.middlewares.use('/api/youtube/stream', (req, res) => {
        const url = new URL(req.url ?? '/', 'http://localhost')
        const videoId = extractVideoId(url.searchParams.get('v'))
        if (!videoId) {
          res.statusCode = 400
          res.end('Invalid YouTube video ID')
          return
        }
        serveYoutubeStream(req, res, videoId)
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
          if (
            upstream.readyState === WebSocket.OPEN ||
            upstream.readyState === WebSocket.CONNECTING
          ) {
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
