export const HISTORY_STORAGE_KEY = 'gemini-live-yt-history-v1'
export const MAX_HISTORY_ITEMS = 50

const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/

function defaultThumbnail(videoId) {
  return `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/mqdefault.jpg`
}

function defaultWatchUrl(videoId) {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`
}

function normalizeEntry(raw, fallbackPlayedAt = Date.now()) {
  const videoId = String(raw?.videoId ?? '').trim()
  if (!VIDEO_ID_RE.test(videoId)) return null
  const playedAtNum = Number(raw?.playedAt)
  return {
    videoId,
    title: String(raw?.title || `YouTube (${videoId})`),
    subtitle: String(raw?.subtitle || ''),
    channel: String(raw?.channel || 'YouTube'),
    tag: String(raw?.tag || 'YouTube 视频'),
    thumbnailUrl: String(raw?.thumbnailUrl || defaultThumbnail(videoId)),
    watchUrl: String(raw?.watchUrl || defaultWatchUrl(videoId)),
    lang: String(raw?.lang || 'auto'),
    playedAt: Number.isFinite(playedAtNum) && playedAtNum > 0 ? playedAtNum : fallbackPlayedAt,
  }
}

function writeHistory(list) {
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(list))
  } catch {
    // Ignore storage quota or private browsing write failures
  }
}

export function loadHistory() {
  let rawText = null
  try {
    rawText = localStorage.getItem(HISTORY_STORAGE_KEY)
  } catch {
    return []
  }
  if (!rawText) return []

  let parsed
  try {
    parsed = JSON.parse(rawText)
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []

  const seen = new Set()
  const normalized = []
  let needsRewrite = false

  for (const item of parsed) {
    const entry = normalizeEntry(item)
    if (!entry || seen.has(entry.videoId)) {
      needsRewrite = true
      continue
    }
    seen.add(entry.videoId)
    normalized.push(entry)
    if (normalized.length >= MAX_HISTORY_ITEMS) {
      if (parsed.length > MAX_HISTORY_ITEMS) needsRewrite = true
      break
    }
  }

  if (needsRewrite) writeHistory(normalized)
  return normalized
}

export function recordHistoryVideo(video, currentList = loadHistory()) {
  const entry = normalizeEntry(video, Date.now())
  if (!entry) return currentList
  entry.playedAt = Date.now()
  const next = [entry, ...currentList.filter((item) => item.videoId !== entry.videoId)].slice(
    0,
    MAX_HISTORY_ITEMS,
  )
  writeHistory(next)
  return next
}

export function removeHistoryVideo(videoId, currentList = loadHistory()) {
  const target = String(videoId ?? '').trim()
  if (!target) return currentList
  const next = currentList.filter((item) => item.videoId !== target)
  writeHistory(next)
  return next
}

export function clearHistoryVideos() {
  try {
    localStorage.removeItem(HISTORY_STORAGE_KEY)
  } catch {
    // Ignore storage cleanup errors
  }
  return []
}
