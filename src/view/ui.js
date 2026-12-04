const $ = (sel) => document.querySelector(sel)

export const el = {
  statusDot: $('[data-status-dot]'),
  conn: $('[data-conn]'),
  samplePicker: $('[data-sample]'),
  uploadBtn: $('[data-action="upload"]'),
  fileInput: $('[data-file-input]'),
  targetLang: $('[data-target-lang]'),
  modelPicker: $('[data-model]'),
  liveSource: $('[data-live-source]'),
  liveTranslated: $('[data-live-translated]'),
  translatedCard: $('[data-translated-card]'),
  translatedLabel: $('[data-translated-label]'),
  sourceBadge: $('[data-source-badge]'),
  translatedBadge: $('[data-translated-badge]'),
  segments: $('[data-segments]'),
  segCount: $('[data-seg-count]'),
  toggle: $('[data-action="toggle"]'),
  mini: $('[data-action="toggle-mini"]'),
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
  wave: $('[data-wave]'),
}

const PHASE_MAP = {
  idle: ['就绪', 'idle'],
  connecting: ['连接 Gemini Live…', 'busy'],
  ready: ['会话已就绪', 'ok'],
  streaming: ['实时同传中', 'live'],
  paused: ['已暂停', 'busy'],
  stopping: ['收尾最后译音…', 'busy'],
  done: ['播放完成', 'ok'],
  closed: ['连接已关闭', 'idle'],
  error: ['连接异常', 'error'],
}

const esc = (s) =>
  String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

const fmtTime = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`

function dbToPct(db) {
  return Math.max(0, Math.min(100, ((db + 60) / 54) * 100))
}

let renderedSamplesKey = ''
let renderedLangKey = ''
let renderedSegCount = -1

function drawWave(peaks, progress) {
  const canvas = el.wave
  const dpr = window.devicePixelRatio || 1
  const cssW = canvas.clientWidth || 600
  const cssH = canvas.clientHeight || 36
  if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
    canvas.width = Math.round(cssW * dpr)
    canvas.height = Math.round(cssH * dpr)
  }
  const ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, cssW, cssH)

  if (!peaks) {
    ctx.fillStyle = 'rgba(125,135,148,0.25)'
    ctx.fillRect(0, cssH / 2 - 1, cssW, 2)
    return
  }

  const buckets = peaks.length / 2
  const mid = cssH / 2
  const stepW = cssW / buckets
  const playedX = progress * cssW

  for (let b = 0; b < buckets; b++) {
    const x = b * stepW
    const h = Math.max(1.5, (peaks[b * 2 + 1] - peaks[b * 2]) * mid * 0.9)
    ctx.fillStyle = x <= playedX ? 'rgba(78,161,255,0.88)' : 'rgba(125,135,148,0.35)'
    ctx.fillRect(x, mid - h / 2, Math.max(stepW - 0.6, 0.8), h)
  }

  ctx.fillStyle = '#e7ecf3'
  ctx.fillRect(playedX, 0, 1.5, cssH)
}

export function renderView(state) {
  const [label, kind] = PHASE_MAP[state.phase] ?? PHASE_MAP.idle
  el.conn.textContent = state.phaseDetail || label
  el.conn.dataset.kind = kind
  el.statusDot.dataset.kind = kind

  const allSamples = state.localTrackMeta
    ? [state.localTrackMeta, ...state.samples]
    : state.samples
  const samplesKey = `${allSamples.map((s) => `${s.id}:${s.duration}`).join('|')}@${state.selectedSampleId}`
  if (samplesKey !== renderedSamplesKey) {
    renderedSamplesKey = samplesKey
    el.samplePicker.innerHTML = allSamples
      .map((s) => {
        const tag = s.lang === 'zh' ? '中文' : s.lang === 'en' ? 'EN' : '音频'
        const dur = s.duration ? ` (${fmtTime(s.duration)})` : ''
        return `<option value="${esc(s.id)}"${s.id === state.selectedSampleId ? ' selected' : ''}>${tag} · ${esc(s.category)} · ${esc(s.title)}${dur}</option>`
      })
      .join('')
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
  el.translatedLabel.textContent = `目标语音输出 · ${langObj ? langObj.label : state.targetLanguage}`

  el.sourceBadge.textContent = state.playing ? '原音播放中' : '待机'
  el.sourceBadge.dataset.active = state.playing ? '1' : '0'
  el.translatedBadge.textContent = state.speechReceiving ? '正在配音输出' : state.playing ? '同传监听中' : '等待语音'
  el.translatedBadge.dataset.active = state.speechReceiving ? '1' : '0'
  el.translatedCard.dataset.speaking = state.speechReceiving ? '1' : '0'

  el.liveSource.innerHTML = state.sourceLive
    ? `<span>${esc(state.sourceLive)}</span><span class="caret"></span>`
    : '<span class="empty">点击「开始同传播放」后，一边听原音，一边实时收听目标语言配音…</span>'

  el.liveTranslated.innerHTML = state.translatedLive
    ? `<span>${esc(state.translatedLive)}</span><span class="caret"></span>`
    : '<span class="empty">正在等待目标语言语音流…</span>'

  if (state.segments.length !== renderedSegCount) {
    renderedSegCount = state.segments.length
    el.segCount.textContent = `${state.segments.length} 段`
    el.segments.innerHTML = state.segments
      .map(
        (seg) =>
          `<li><span class="seg-time">${seg.start.toFixed(1)}–${seg.end.toFixed(1)}s</span>` +
          `<span class="seg-src">${esc(seg.sourceText || '—')}</span>` +
          `<span class="seg-dst">${esc(seg.translatedText || '—')}</span></li>`,
      )
      .join('')
    el.segments.scrollTop = el.segments.scrollHeight
  }

  el.toggle.textContent = state.playing ? '暂停' : state.hasSession ? '继续同传' : '开始同传播放'
  el.mini.textContent = state.playing ? '❚❚' : '▶'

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
  el.duration.textContent = fmtTime(state.duration)
  drawWave(state.peaks, state.duration ? state.position / state.duration : 0)
}
