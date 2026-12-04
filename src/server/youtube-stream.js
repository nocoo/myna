import { spawn } from 'node:child_process'
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  renameSync,
  statSync,
  unlinkSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const CACHE_DIR = join(tmpdir(), 'gemini-live-yt-cache')
const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/

export const YOUTUBE_PRESETS = [
  {
    videoId: 'KRk_QW2vnlo',
    lang: 'zh',
    channel: '跟李沐学AI',
    title: '李沐：GPT时代AI怎么学？动手学就是了！',
  },
  {
    videoId: 'Ea6ajW5hcCY',
    lang: 'en',
    channel: 'The Wall Street Journal',
    title: 'Demis Hassabis on Why He Sold DeepMind to Google',
  },
  {
    videoId: 'qMAg8_yf9zA',
    lang: 'en',
    channel: 'The Tonight Show',
    title: 'Sam Altman on AI & Technology in Society',
  },
  {
    videoId: 'zjkBMFhNj_g',
    lang: 'en',
    channel: 'Andrej Karpathy',
    title: 'Intro to Large Language Models',
  },
]

const jobs = new Map()

function resolveUvxBin() {
  return existsSync('/opt/homebrew/bin/uvx') ? '/opt/homebrew/bin/uvx' : 'uvx'
}

function ensureCacheDir() {
  if (!existsSync(CACHE_DIR)) mkdirSync(CACHE_DIR, { recursive: true })
}

export function extractVideoId(raw) {
  const input = String(raw ?? '').trim()
  if (!input) return null
  if (VIDEO_ID_RE.test(input)) return input

  let parsed
  try {
    parsed = new URL(input.startsWith('http') ? input : `https://${input}`)
  } catch {
    return null
  }

  const host = parsed.hostname.replace(/^www\./, '')
  if (host === 'youtu.be') {
    const seg = parsed.pathname.split('/').filter(Boolean)[0] ?? ''
    return VIDEO_ID_RE.test(seg) ? seg : null
  }

  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
    const v = parsed.searchParams.get('v') ?? ''
    if (VIDEO_ID_RE.test(v)) return v
    const parts = parsed.pathname.split('/').filter(Boolean)
    if (parts.length >= 2 && ['shorts', 'live', 'embed', 'v'].includes(parts[0])) {
      return VIDEO_ID_RE.test(parts[1]) ? parts[1] : null
    }
  }

  return null
}

export function ensureStreamJob(videoId) {
  if (!VIDEO_ID_RE.test(videoId)) {
    throw new Error('Invalid YouTube video ID')
  }
  ensureCacheDir()

  const finalPath = join(CACHE_DIR, `${videoId}.mp4`)
  if (existsSync(finalPath)) {
    return { finalPath, done: true }
  }

  const existing = jobs.get(videoId)
  if (existing && !existing.error) {
    return existing
  }

  const partPath = join(CACHE_DIR, `${videoId}.part`)
  try {
    if (existsSync(partPath)) unlinkSync(partPath)
  } catch {
    // Ignore stale part cleanup error
  }

  const writer = createWriteStream(partPath)
  const uvxBin = resolveUvxBin()
  // yt-dlp -o - streams progressive faststart MP4 cleanly without googlevideo 403s
  const proc = spawn(
    uvxBin,
    [
      '--with',
      'yt-dlp-ejs',
      'yt-dlp',
      '--js-runtimes',
      'node',
      '--no-playlist',
      '-q',
      '-f',
      '18/best[ext=mp4][acodec!=none][vcodec!=none]/best[acodec!=none][vcodec!=none]',
      '-o',
      '-',
      `https://www.youtube.com/watch?v=${videoId}`,
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  )

  const job = {
    videoId,
    partPath,
    finalPath,
    proc,
    writer,
    bytesWritten: 0,
    done: false,
    error: null,
    subscribers: new Set(),
    stderrTail: '',
  }
  jobs.set(videoId, job)

  proc.stdout.on('data', (chunk) => {
    job.bytesWritten += chunk.length
    writer.write(chunk)
    for (const sub of job.subscribers) {
      sub.onChunk(chunk)
    }
  })

  proc.stderr.on('data', (chunk) => {
    job.stderrTail = (job.stderrTail + chunk.toString('utf8')).slice(-600)
  })

  proc.on('error', (err) => {
    job.error = err
    writer.destroy()
    for (const sub of job.subscribers) sub.onError(err)
    job.subscribers.clear()
    jobs.delete(videoId)
  })

  proc.on('close', (code) => {
    writer.end(() => {
      if (code === 0 && job.bytesWritten > 0 && existsSync(partPath)) {
        try {
          renameSync(partPath, finalPath)
        } catch (err) {
          job.error = err
        }
        job.done = true
        for (const sub of job.subscribers) sub.onEnd()
      } else {
        try {
          if (existsSync(partPath)) unlinkSync(partPath)
        } catch {
          // Ignore cleanup error
        }
        const err = new Error(job.stderrTail.trim() || `yt-dlp exited with code ${code}`)
        job.error = err
        for (const sub of job.subscribers) sub.onError(err)
      }
      job.subscribers.clear()
      jobs.delete(videoId)
    })
  })

  return job
}

export async function fetchYoutubeInfo(videoId) {
  if (!VIDEO_ID_RE.test(videoId)) {
    throw new Error('Invalid YouTube video ID')
  }

  ensureStreamJob(videoId)

  const preset = YOUTUBE_PRESETS.find((p) => p.videoId === videoId)
  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`
  let title = preset?.title ?? `YouTube (${videoId})`
  let channel = preset?.channel ?? 'YouTube'
  let thumbnailUrl = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`

  try {
    const res = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`,
      { signal: AbortSignal.timeout(5000) },
    )
    if (res.ok) {
      const data = await res.json()
      title = data.title || title
      channel = data.author_name || channel
      thumbnailUrl = data.thumbnail_url || thumbnailUrl
    }
  } catch {
    // oEmbed is best-effort metadata; stream continues regardless
  }

  return {
    videoId,
    title,
    channel,
    thumbnailUrl,
    watchUrl,
    streamUrl: `/api/youtube/stream?v=${encodeURIComponent(videoId)}`,
    lang: preset?.lang ?? 'auto',
  }
}

function serveRangeFile(req, res, filePath) {
  const stat = statSync(filePath)
  const total = stat.size
  res.setHeader('content-type', 'video/mp4')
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
    createReadStream(filePath, { start, end }).pipe(res)
    return
  }

  res.setHeader('content-length', total)
  createReadStream(filePath).pipe(res)
}

export function serveYoutubeStream(req, res, videoId) {
  if (!VIDEO_ID_RE.test(videoId)) {
    res.statusCode = 400
    res.end('Invalid videoId')
    return
  }

  const job = ensureStreamJob(videoId)
  if (job.done && existsSync(job.finalPath)) {
    serveRangeFile(req, res, job.finalPath)
    return
  }

  res.statusCode = 200
  res.setHeader('content-type', 'video/mp4')
  res.setHeader('cache-control', 'no-store')

  let closed = false
  const buffered = []
  let prefixDone = false

  const sub = {
    onChunk(chunk) {
      if (closed || res.writableEnded) return
      if (!prefixDone) buffered.push(chunk)
      else res.write(chunk)
    },
    onEnd() {
      if (closed || res.writableEnded) return
      for (const chunk of buffered.splice(0)) res.write(chunk)
      res.end()
    },
    onError() {
      if (!closed && !res.writableEnded) res.destroy()
    },
  }

  job.subscribers.add(sub)
  req.on('close', () => {
    closed = true
    job.subscribers.delete(sub)
  })

  const alreadyWritten = job.bytesWritten
  if (alreadyWritten > 0 && existsSync(job.partPath)) {
    const prefix = createReadStream(job.partPath, { start: 0, end: alreadyWritten - 1 })
    prefix.on('data', (chunk) => {
      if (!closed && !res.writableEnded) res.write(chunk)
    })
    prefix.on('end', () => {
      prefixDone = true
      if (closed || res.writableEnded) return
      for (const chunk of buffered.splice(0)) res.write(chunk)
      if (job.done) res.end()
    })
    prefix.on('error', () => {
      prefixDone = true
      if (!closed && !res.writableEnded) res.destroy()
    })
  } else {
    prefixDone = true
  }
}
