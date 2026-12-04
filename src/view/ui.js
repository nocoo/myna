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
  videoTitle: $('[data-video-title]'),
  videoChannel: $('[data-video-channel]'),
  videoLink: $('[data-video-link]'),
  liveSource: $('[data-live-source]'),
  liveTranslated: $('[data-live-translated]'),
  translatedCard: $('[data-translated-card]'),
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
  duckBadge: $('[data-duck-badge]'),
  sourceVol: $('[data-source-vol]'),
  sourceVolVal: $('[data-source-vol-value]'),
  translatedVol: $('[data-translated-vol]'),
  translatedVolVal: $('[data-translated-vol-value]'),
  rate: $('[data-rate]'),
  rateVal: $('[data-rate-value]'),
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
  progressBuffered: $('[data-progress-buffered]'),
  progressPlayed: $('[data-progress-played]'),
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
          `<div class="preset-thumb"><img src="${thumb}" alt="" loading="lazy" /><span class="preset-lang">${langBadge}</span></div>` +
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
  el.translatedLabel.textContent = `同传输出 · ${langLabel}`
  const srcLangLabel = state.currentVideo?.lang === 'zh' ? '中文演讲' : 'English Speech'
  el.emptyRoute.textContent = `${srcLangLabel} → ${langLabel} · 24 kHz PCM`

  el.sourceBadge.textContent = state.playing ? '原音播放中' : '待机'
  el.sourceBadge.dataset.active = state.playing ? '1' : '0'
  el.translatedBadge.textContent = state.speechReceiving
    ? '正在配音'
    : state.playing
      ? '同传监听中'
      : '等待语音'
  el.translatedBadge.dataset.active = state.speechReceiving ? '1' : '0'
  el.translatedCard.dataset.speaking = state.speechReceiving ? '1' : '0'

  el.liveSource.innerHTML = state.sourceLive
    ? `<span>${esc(state.sourceLive)}</span><span class="caret"></span>`
    : '<span class="empty">等待视频播放并采集原声音频…</span>'

  el.liveTranslated.innerHTML = state.translatedLive
    ? `<span>${esc(state.translatedLive)}</span><span class="caret"></span>`
    : '<span class="empty">点击「开始同传播放」后，实时译文与目标语言配音将在此同步呈现…</span>'

  if (state.segments.length !== renderedSegCount) {
    renderedSegCount = state.segments.length
    el.segCount.textContent = `${state.segments.length} 段`
    el.timelineEmpty.hidden = state.segments.length > 0
    el.segments.hidden = state.segments.length === 0
    el.segments.innerHTML = state.segments
      .map(
        (seg) =>
          `<li><span class="seg-time">${fmtTime(seg.start)} – ${fmtTime(seg.end)}</span>` +
          `<span class="seg-src">${esc(seg.sourceText || '—')}</span>` +
          `<span class="seg-dst">${esc(seg.translatedText || '—')}</span></li>`,
      )
      .join('')
    el.segments.scrollTop = el.segments.scrollHeight
  }

  el.toggle.textContent = state.playing ? '暂停同传' : state.hasSession ? '继续同传' : '开始同传播放'
  el.miniPlayIcon.hidden = state.playing
  el.miniPauseIcon.hidden = !state.playing

  for (const btn of el.mixButtons) {
    btn.classList.toggle('active', btn.dataset.mode === state.mixMode)
  }
  el.duckBadge.hidden = !state.isDucking

  el.sourceVolVal.textContent = `${Math.round(state.sourceVolume * 100)}%`
  el.translatedVolVal.textContent = `${Math.round(state.translatedVolume * 100)}%`
  el.rateVal.textContent = `${state.rate.toFixed(2).replace(/0$/, '')}×`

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
  const playedPct = state.duration ? Math.min(100, (state.position / state.duration) * 100) : 0
  const bufferedPct = state.duration ? Math.min(100, (state.bufferedEnd / state.duration) * 100) : 0
  el.progressPlayed.style.width = `${playedPct.toFixed(2)}%`
  el.progressBuffered.style.width = `${bufferedPct.toFixed(2)}%`
}
