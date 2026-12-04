const $ = (sel) => document.querySelector(sel)

export const el = {
  statusDot: $('[data-status-dot]'),
  conn: $('[data-conn]'),
  presetPicker: $('[data-preset]'),
  presetStrip: $('[data-preset-strip]'),
  ytForm: $('[data-yt-form]'),
  ytInput: $('[data-yt-input]'),
  targetLang: $('[data-target-lang]'),
  modelPicker: $('[data-model]'),
  video: $('[data-video]'),
  videoPoster: $('[data-video-poster]'),
  posterImg: $('[data-poster-img]'),
  posterTitle: $('[data-poster-title]'),
  posterSub: $('[data-poster-sub]'),
  posterChannel: $('[data-poster-channel]'),
  videoTag: $('[data-video-tag]'),
  heroPlay: $('[data-action="hero-play"]'),
  videoHud: $('[data-video-hud]'),
  hudSource: $('[data-hud-source]'),
  hudTranslated: $('[data-hud-translated]'),
  videoTitle: $('[data-video-title]'),
  videoChannel: $('[data-video-channel]'),
  videoLink: $('[data-video-link]'),
  streamScroll: $('[data-stream-scroll]'),
  liveTurn: $('[data-translated-card]'),
  liveSource: $('[data-live-source]'),
  liveTranslated: $('[data-live-translated]'),
  translatedLabel: $('[data-translated-label]'),
  sourceBadge: $('[data-source-badge]'),
  translatedBadge: $('[data-translated-badge]'),
  timelineEmpty: $('[data-timeline-empty]'),
  emptyRoute: $('[data-empty-route]'),
  segments: $('[data-segments]'),
  segCount: $('[data-seg-count]'),
  toggle: $('[data-action="toggle"]'),
  mini: $('[data-action="toggle-mini"]'),
  miniPlayIcon: $('[data-mini-play]'),
  miniPauseIcon: $('[data-mini-pause]'),
  restart: $('[data-action="restart"]'),
  mixButtons: [...document.querySelectorAll('[data-mix-mode] button')],
  rateButtons: [...document.querySelectorAll('[data-rate-pills] button')],
  duckBadge: $('[data-duck-badge]'),
  sourceVol: $('[data-source-vol]'),
  sourceVolVal: $('[data-source-vol-value]'),
  translatedVol: $('[data-translated-vol]'),
  translatedVolVal: $('[data-translated-vol-value]'),
  sourceDb: $('[data-source-db]'),
  sourceLevel: $('[data-source-level]'),
  translatedDb: $('[data-translated-db]'),
  translatedLevel: $('[data-translated-level]'),
  played: $('[data-stat-played]'),
  sent: $('[data-stat-sent]'),
  latency: $('[data-stat-latency]'),
  ttsSec: $('[data-stat-tts-sec]'),
  frames: $('[data-stat-frames]'),
  chunks: $('[data-stat-chunks]'),
  time: $('[data-time]'),
  duration: $('[data-duration]'),
  progressBar: $('[data-progress-bar]'),
  wave: $('[data-wave]'),
}

const PHASE_MAP = {
  idle: ['就绪', 'idle'],
  connecting: ['连接中…', 'busy'],
  ready: ['会话就绪', 'ok'],
  streaming: ['实时同传中', 'live'],
  paused: ['已暂停', 'busy'],
  stopping: ['收尾译音…', 'busy'],
  done: ['播放完成', 'ok'],
  closed: ['连接关闭', 'idle'],
  error: ['连接异常', 'error'],
}

const esc = (s) =>
  String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

const fmtTime = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`

function dbToPct(db) {
  return Math.max(0, Math.min(100, ((db + 60) / 54) * 100))
}

let renderedPresetsKey = ''
let renderedLangKey = ''
let renderedSegCount = -1
let prevStreamTextKey = ''
let cachedEnvelopeId = ''
let cachedEnvelope = []

function getWaveEnvelope(seedId, count) {
  const key = `${seedId}:${count}`
  if (key === cachedEnvelopeId) return cachedEnvelope
  cachedEnvelopeId = key
  let h = 2166136261
  for (let i = 0; i < seedId.length; i++) {
    h ^= seedId.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  const bars = []
  for (let i = 0; i < count; i++) {
    h ^= h << 13
    h ^= h >>> 17
    h ^= h << 5
    const r = ((h >>> 0) % 1000) / 1000
    const wave = 0.32 + 0.48 * Math.abs(Math.sin(i * 0.27 + r * 1.4)) + 0.2 * r
    bars.push(Math.min(0.95, wave))
  }
  cachedEnvelope = bars
  return bars
}

function drawWaveformScrubber(state) {
  const canvas = el.wave
  if (!canvas) return
  const dpr = window.devicePixelRatio || 1
  const cssW = canvas.clientWidth || 360
  const cssH = canvas.clientHeight || 32
  if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
    canvas.width = Math.round(cssW * dpr)
    canvas.height = Math.round(cssH * dpr)
  }
  const ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, cssW, cssH)

  const barGap = 4.5
  const barW = 2
  const count = Math.max(24, Math.floor(cssW / barGap))
  const mid = cssH / 2
  const seed = state.currentVideo?.videoId || 'default'
  const env = getWaveEnvelope(seed, count)

  const playedRatio = state.duration ? Math.min(1, state.position / state.duration) : 0
  const bufferedRatio = state.duration ? Math.min(1, state.bufferedEnd / state.duration) : 0
  const playedX = playedRatio * cssW
  const liveWave = state.translatedWave || state.sourceWave

  for (let i = 0; i < count; i++) {
    const x = i * (cssW / count)
    const ratio = i / count
    let amp = env[i]

    // Blend live audio waveform near the playhead during active playback
    if (liveWave && Math.abs(ratio - playedRatio) < 0.14) {
      const idx = Math.min(liveWave.length - 1, Math.floor((i % 32) * (liveWave.length / 32)))
      const liveBoost = Math.min(0.45, Math.abs(liveWave[idx]) * 2.2)
      amp = Math.min(0.98, amp * 0.55 + 0.25 + liveBoost)
    }

    const h = Math.max(3, amp * (cssH - 6))
    if (x <= playedX) {
      ctx.fillStyle = state.speechReceiving ? 'rgba(102, 179, 149, 0.9)' : 'rgba(130, 173, 201, 0.9)'
    } else if (ratio <= bufferedRatio) {
      ctx.fillStyle = 'rgba(236, 238, 242, 0.26)'
    } else {
      ctx.fillStyle = 'rgba(236, 238, 242, 0.11)'
    }

    ctx.beginPath()
    ctx.roundRect(x, mid - h / 2, barW, h, 1)
    ctx.fill()
  }

  ctx.fillStyle = '#eceef2'
  ctx.fillRect(Math.max(0, Math.min(cssW - 2, playedX)), 2, 1.5, cssH - 4)
}

function scrollStreamToBottomIfPinned() {
  const box = el.streamScroll
  if (!box) return
  const dist = box.scrollHeight - box.scrollTop - box.clientHeight
  if (dist < 140) {
    box.scrollTop = box.scrollHeight
  }
}

export function renderView(state) {
  const [label, kind] = PHASE_MAP[state.phase] ?? PHASE_MAP.idle
  el.conn.textContent = state.phaseDetail || label
  el.conn.dataset.kind = kind
  el.statusDot.dataset.kind = kind

  const presetsKey = `${state.presets.map((p) => p.videoId).join('|')}@${state.selectedPresetId}`
  if (presetsKey !== renderedPresetsKey) {
    renderedPresetsKey = presetsKey
    el.presetPicker.innerHTML = state.presets
      .map(
        (p) =>
          `<option value="${esc(p.videoId)}"${p.videoId === state.selectedPresetId ? ' selected' : ''}>${esc(p.title)}</option>`,
      )
      .join('')

    el.presetStrip.innerHTML = state.presets
      .map((p) => {
        const active = p.videoId === state.selectedPresetId ? ' active' : ''
        const langBadge = p.lang === 'zh' ? '中文' : 'EN'
        const thumb = `https://i.ytimg.com/vi/${encodeURIComponent(p.videoId)}/mqdefault.jpg`
        return (
          `<button type="button" class="preset-card${active}" data-preset-id="${esc(p.videoId)}">` +
          `<div class="preset-thumb"><img src="${thumb}" alt="${esc(p.title)}" loading="lazy" /><span class="preset-lang">${langBadge}</span></div>` +
          `<span class="preset-title">${esc(p.title)}</span>` +
          `<span class="preset-meta">${esc(p.tag || p.channel)}</span>` +
          `</button>`
        )
      })
      .join('')
  }

  if (document.activeElement !== el.ytInput && state.youtubeInput && el.ytInput.value !== state.youtubeInput) {
    el.ytInput.value = state.youtubeInput
  }

  if (state.currentVideo) {
    el.videoTitle.textContent = state.currentVideo.title
    el.videoChannel.textContent = state.currentVideo.channel
    el.videoLink.href = state.currentVideo.watchUrl
    el.posterTitle.textContent = state.currentVideo.title
    el.posterSub.textContent = state.currentVideo.subtitle || ''
    el.posterChannel.textContent = state.currentVideo.channel
    el.videoTag.textContent = state.currentVideo.tag || 'YouTube 视频'
    if (el.posterImg.getAttribute('src') !== state.currentVideo.thumbnailUrl) {
      el.posterImg.src = state.currentVideo.thumbnailUrl
    }
  }

  const showPoster = !state.playing && state.position < 0.05 && state.videoReadyState < 2
  el.videoPoster.hidden = !showPoster

  const hasHud = !showPoster && Boolean(state.hudTranslatedText || state.hudSourceText)
  el.videoHud.hidden = !hasHud
  if (hasHud) {
    el.hudSource.hidden = !state.hudSourceText
    el.hudSource.textContent = state.hudSourceText
    el.hudTranslated.textContent = state.hudTranslatedText || '…'
  }

  const langKey = `${state.languages.map((l) => l.code).join('|')}@${state.targetLanguage}`
  if (langKey !== renderedLangKey) {
    renderedLangKey = langKey
    el.targetLang.innerHTML = state.languages
      .map(
        (l) =>
          `<option value="${esc(l.code)}"${l.code === state.targetLanguage ? ' selected' : ''}>${esc(l.label)}</option>`,
      )
      .join('')
  }

  if (el.modelPicker.value !== state.model) el.modelPicker.value = state.model

  const langObj = state.languages.find((l) => l.code === state.targetLanguage)
  const langLabel = langObj ? langObj.label : state.targetLanguage
  el.translatedLabel.textContent = langLabel
  const srcLangLabel = state.currentVideo?.lang === 'zh' ? '中文演讲' : 'English Speech'
  el.emptyRoute.textContent = `${srcLangLabel} → ${langLabel} · 实时双语声流`

  el.sourceBadge.textContent = state.speechReceiving ? '正在输出译音' : state.playing ? '实时同传中' : '当前段落'
  el.translatedBadge.textContent = state.speechReceiving
    ? '正在配音'
    : state.playing
      ? '监听中'
      : '等待语音'
  el.translatedBadge.dataset.active = state.speechReceiving ? '1' : '0'
  el.liveTurn.dataset.speaking = state.speechReceiving ? '1' : '0'

  const hasLiveTurn = Boolean(state.sourceLive || state.translatedLive)
  const hasAnyContent = state.segments.length > 0 || hasLiveTurn

  el.timelineEmpty.hidden = hasAnyContent
  el.segments.hidden = state.segments.length === 0
  el.liveTurn.hidden = !hasLiveTurn

  if (state.segments.length !== renderedSegCount) {
    renderedSegCount = state.segments.length
    el.segCount.textContent = `${state.segments.length} 段`
    el.segments.innerHTML = state.segments
      .map(
        (seg) =>
          `<li><span class="seg-time">${fmtTime(seg.start)} – ${fmtTime(seg.end)}</span>` +
          `<span class="seg-src">${esc(seg.sourceText || '—')}</span>` +
          `<span class="seg-dst">${esc(seg.translatedText || '—')}</span></li>`,
      )
      .join('')
  }

  if (hasLiveTurn) {
    el.liveSource.textContent = state.sourceLive || '…'
    el.liveTranslated.innerHTML = state.translatedLive
      ? `<span>${esc(state.translatedLive)}</span><span class="caret"></span>`
      : '<span class="caret"></span>'
  }

  const streamKey = `${state.segments.length}|${state.sourceLive.length}|${state.translatedLive.length}`
  if (streamKey !== prevStreamTextKey) {
    prevStreamTextKey = streamKey
    scrollStreamToBottomIfPinned()
  }

  el.toggle.textContent = state.playing ? '暂停同传' : state.hasSession ? '继续同传' : '开始同传播放'
  el.toggle.dataset.playing = state.playing ? '1' : '0'
  el.miniPlayIcon.hidden = state.playing
  el.miniPauseIcon.hidden = !state.playing

  for (const btn of el.mixButtons) {
    btn.classList.toggle('active', btn.dataset.mode === state.mixMode)
  }
  for (const btn of el.rateButtons) {
    btn.classList.toggle('active', Number(btn.dataset.rateVal) === state.rate)
  }
  el.duckBadge.hidden = !state.isDucking

  el.sourceVolVal.textContent = `${Math.round(state.sourceVolume * 100)}%`
  el.translatedVolVal.textContent = `${Math.round(state.translatedVolume * 100)}%`

  el.sourceDb.textContent = `${state.sourceDb.toFixed(0)} dB`
  el.sourceLevel.style.width = `${dbToPct(state.sourceDb).toFixed(1)}%`
  el.translatedDb.textContent = `${state.translatedDb.toFixed(0)} dB`
  el.translatedLevel.style.width = `${dbToPct(state.translatedDb).toFixed(1)}%`

  el.played.textContent = `${state.position.toFixed(1)}s`
  el.sent.textContent = `${state.sentSec.toFixed(1)}s`
  el.latency.textContent = state.firstVoiceLatencyMs == null ? '—' : `${state.firstVoiceLatencyMs} ms`
  el.ttsSec.textContent = `${state.translatedAudioSec.toFixed(1)}s`
  el.frames.textContent = String(state.uplinkFrames)
  el.chunks.textContent = String(state.downlinkChunks)

  el.time.textContent = fmtTime(state.position)
  el.duration.textContent = state.duration ? fmtTime(state.duration) : '--:--'
  drawWaveformScrubber(state)
}
