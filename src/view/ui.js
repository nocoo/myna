const $ = (sel) => document.querySelector(sel)

export const el = {
  studio: $('[data-studio]'),
  statusDot: $('[data-status-dot]'),
  conn: $('[data-conn]'),
  presetPicker: $('[data-preset]'),
  presetStrip: $('[data-preset-strip]'),
  historyStrip: $('[data-history-strip]'),
  mediaTabBtns: [...document.querySelectorAll('[data-media-tab]')],
  tabPresetsCount: $('[data-tab-presets-count]'),
  tabHistoryCount: $('[data-tab-history-count]'),
  historyTrigger: $('[data-action="toggle-history"]'),
  historyCount: $('[data-history-count]'),
  historyPopover: $('[data-history-popover]'),
  historyCap: $('[data-history-cap]'),
  historyFilter: $('[data-history-filter]'),
  historyClear: $('[data-action="clear-history"]'),
  historyEmpty: $('[data-history-empty]'),
  historyList: $('[data-history-list]'),
  theaterToggle: $('[data-action="toggle-theater"]'),
  theaterExpandIcon: $('[data-action="toggle-theater"] .icon-expand'),
  theaterCollapseIcon: $('[data-action="toggle-theater"] .icon-collapse'),
  shortcutsTrigger: $('[data-action="toggle-shortcuts"]'),
  shortcutsPopover: $('[data-shortcuts-popover]'),
  telemetryToggle: $('[data-action="toggle-telemetry"]'),
  telemetryDrawer: $('[data-telemetry-drawer]'),
  scopeCanvas: $('[data-scope-canvas]'),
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
  stagePause: $('[data-stage-pause]'),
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
  togglePlayIcon: $('[data-toggle-play]'),
  togglePauseIcon: $('[data-toggle-pause]'),
  toggleLabel: $('[data-toggle-label]'),
  mini: $('[data-action="toggle-mini"]'),
  miniPlayIcon: $('[data-mini-play]'),
  miniPauseIcon: $('[data-mini-pause]'),
  seekBack: $('[data-action="seek-back"]'),
  seekFwd: $('[data-action="seek-fwd"]'),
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
  underruns: $('[data-stat-underruns]'),
  jitterStat: $('[data-stat-jitter]'),
  rateStat: $('[data-stat-rate]'),
  readyStat: $('[data-stat-ready]'),
  time: $('[data-time]'),
  duration: $('[data-duration]'),
  progressBar: $('[data-progress-bar]'),
  scrubTooltip: $('[data-scrub-tooltip]'),
  wave: $('[data-wave]'),
  channelPad: $('[data-channel-pad]'),
  floorKey: $('[data-floor-key]'),
  floorLang: $('[data-floor-lang]'),
  hudChannel: $('[data-hud-channel]'),
  channelStatus: $('[data-channel-status]'),
  dateline: $('[data-dateline]'),
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']

if (el.dateline) {
  const d = new Date()
  el.dateline.textContent = `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日 · 星期${WEEKDAYS[d.getDay()]}`
}

const INK = '#17150f'
const RED = '#c8321f'

function nativeName(lang) {
  const m = /\(([^)]+)\)/.exec(lang.label)
  return m ? m[1] : lang.label
}

function langCode(code) {
  return code.split('-')[0].toUpperCase()
}

function channelNo(state, code) {
  const idx = state.languages.findIndex((l) => l.code === code)
  return String(idx + 1).padStart(2, '0')
}

function programCard(attr, id, thumb, title, meta, langBadge, active) {
  return (
    `<button type="button" class="program${active ? ' active' : ''}" ${attr}="${esc(id)}">` +
    `<span class="program-thumb"><img src="${esc(thumb)}" alt="" loading="lazy" /><span class="program-lang">${langBadge}</span></span>` +
    `<span class="program-info">` +
    `<span class="program-title">${esc(title)}</span>` +
    `<span class="program-meta">${esc(meta)}</span>` +
    `</span>` +
    `</button>`
  )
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

const READY_LABELS = ['空载', '元数据', '首帧', '可播', '就绪']

function setText(node, value) {
  if (node && node.textContent !== value) node.textContent = value
}

const esc = (s) =>
  String(s).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
  )

const fmtTime = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`

function dbToPct(db) {
  return Math.max(0, Math.min(100, ((db + 60) / 54) * 100))
}

let renderedPresetsKey = ''
let renderedHistoryListKey = ''
let renderedHistoryStripKey = ''
let renderedLangKey = ''
let renderedPadKey = ''
let renderedSegCount = -1
let prevStreamTextKey = ''
let cachedEnvelopeId = ''
let cachedEnvelope = []
let hoverScrubRatio = null
let lastRenderedState = null

export function setHoverScrubRatio(ratio) {
  hoverScrubRatio = ratio
  if (lastRenderedState) drawWaveformScrubber(lastRenderedState)
}

export function updateScrubTooltip(ratio, duration, visible) {
  if (!el.scrubTooltip || !el.progressBar) return
  if (!visible || !duration || ratio == null) {
    el.scrubTooltip.hidden = true
    return
  }
  const rect = el.progressBar.getBoundingClientRect()
  const clamped = Math.max(0, Math.min(1, ratio))
  const px = Math.max(24, Math.min(rect.width - 24, clamped * rect.width))
  el.scrubTooltip.style.left = `${Math.round(px)}px`
  el.scrubTooltip.textContent = fmtTime(clamped * duration)
  el.scrubTooltip.hidden = false
}

function fmtRelativeTime(ts) {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000))
  if (diffSec < 60) return '刚刚'
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小时前`
  const d = new Date(ts)
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  const hh = String(d.getHours()).padStart(2, '0')
  const mi = String(d.getMinutes()).padStart(2, '0')
  return `${mm}-${dd} ${hh}:${mi}`
}

export function positionHistoryPopover() {
  const trigger = el.historyTrigger
  const pop = el.historyPopover
  if (!trigger || !pop || pop.hidden) return
  const rect = trigger.getBoundingClientRect()
  const popWidth = Math.min(440, window.innerWidth - 20)
  const left = Math.max(10, Math.min(rect.right - popWidth, window.innerWidth - popWidth - 10))
  const top = Math.min(rect.bottom + 8, window.innerHeight - 160)
  pop.style.width = `${popWidth}px`
  pop.style.left = `${Math.round(left)}px`
  pop.style.top = `${Math.round(top)}px`
}

export function positionShortcutsPopover() {
  const trigger = el.shortcutsTrigger
  const pop = el.shortcutsPopover
  if (!trigger || !pop || pop.hidden) return
  const rect = trigger.getBoundingClientRect()
  const popWidth = 264
  const left = Math.max(10, Math.min(rect.right - popWidth, window.innerWidth - popWidth - 10))
  const top = Math.min(rect.bottom + 8, window.innerHeight - 220)
  pop.style.left = `${Math.round(left)}px`
  pop.style.top = `${Math.round(top)}px`
}

export function setTheaterMode(enabled) {
  if (!el.studio || !el.theaterToggle) return
  el.studio.classList.toggle('theater-mode', enabled)
  el.theaterToggle.setAttribute('aria-pressed', enabled ? 'true' : 'false')
  if (el.theaterExpandIcon) el.theaterExpandIcon.hidden = enabled
  if (el.theaterCollapseIcon) el.theaterCollapseIcon.hidden = !enabled
  if (lastRenderedState) {
    requestAnimationFrame(() => drawWaveformScrubber(lastRenderedState))
  }
}

export function setShortcutsOpen(open) {
  if (!el.shortcutsPopover || !el.shortcutsTrigger) return
  el.shortcutsPopover.hidden = !open
  el.shortcutsTrigger.setAttribute('aria-expanded', open ? 'true' : 'false')
  el.shortcutsTrigger.classList.toggle('open', open)
  if (open) positionShortcutsPopover()
}

export function setTelemetryOpen(open) {
  if (!el.telemetryDrawer || !el.telemetryToggle) return
  el.telemetryDrawer.hidden = !open
  el.telemetryToggle.setAttribute('aria-expanded', open ? 'true' : 'false')
  if (open && lastRenderedState) {
    drawLiveScope(lastRenderedState)
  }
}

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
    const wave = 0.28 + 0.5 * Math.abs(Math.sin(i * 0.27 + r * 1.4)) + 0.22 * r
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
  const cssH = canvas.clientHeight || 34
  if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
    canvas.width = Math.round(cssW * dpr)
    canvas.height = Math.round(cssH * dpr)
  }
  const ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, cssW, cssH)

  const barGap = 4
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

    if (liveWave && Math.abs(ratio - playedRatio) < 0.14) {
      const idx = Math.min(liveWave.length - 1, Math.floor((i % 32) * (liveWave.length / 32)))
      const liveBoost = Math.min(0.45, Math.abs(liveWave[idx]) * 2.2)
      amp = Math.min(0.98, amp * 0.55 + 0.25 + liveBoost)
    }

    const h = Math.max(3, amp * (cssH - 8))
    if (x <= playedX) {
      ctx.fillStyle = INK
    } else if (ratio <= bufferedRatio) {
      ctx.fillStyle = 'rgba(23, 21, 15, 0.3)'
    } else {
      ctx.fillStyle = 'rgba(23, 21, 15, 0.13)'
    }

    ctx.beginPath()
    ctx.roundRect(x, mid - h / 2, barW, h, 1)
    ctx.fill()
  }

  ctx.fillStyle = state.speechReceiving ? RED : INK
  ctx.fillRect(Math.max(0, Math.min(cssW - 2, playedX)), 1, 1.5, cssH - 2)

  if (hoverScrubRatio !== null && !state.scrubbing && state.duration > 0) {
    const hoverX = Math.max(1, Math.min(cssW - 2, hoverScrubRatio * cssW))
    ctx.fillStyle = 'rgba(23, 21, 15, 0.45)'
    ctx.fillRect(hoverX, 3, 1, cssH - 6)
  }

  if (state.duration > 0) {
    const knobX = Math.max(5, Math.min(cssW - 5, playedX))
    const activeScrub = state.scrubbing || hoverScrubRatio !== null
    const radius = state.scrubbing ? 5.5 : activeScrub ? 4.5 : 3.5
    ctx.save()
    ctx.beginPath()
    ctx.arc(knobX, mid, radius, 0, Math.PI * 2)
    ctx.fillStyle = state.speechReceiving ? RED : INK
    ctx.shadowColor = 'rgba(23, 21, 15, 0.25)'
    ctx.shadowBlur = activeScrub ? 6 : 2
    ctx.shadowOffsetY = 1
    ctx.fill()
    ctx.shadowColor = 'transparent'
    ctx.lineWidth = 1.5
    ctx.strokeStyle = '#faf8f3'
    ctx.stroke()
    ctx.restore()
  }
}

function drawWaveTrace(ctx, samples, cssW, cssH, color, gain = 1) {
  if (!samples || samples.length === 0) return
  ctx.beginPath()
  ctx.strokeStyle = color
  ctx.lineWidth = 1.5
  const mid = cssH / 2
  const len = samples.length
  for (let i = 0; i < len; i++) {
    const x = (i / (len - 1)) * cssW
    const y = mid - Math.max(-1, Math.min(1, samples[i] * gain)) * (mid - 5)
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.stroke()
}

function drawLiveScope(state) {
  const canvas = el.scopeCanvas
  if (!canvas || el.telemetryDrawer?.hidden) return
  const dpr = window.devicePixelRatio || 1
  const cssW = canvas.clientWidth || 380
  const cssH = canvas.clientHeight || 54
  if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
    canvas.width = Math.round(cssW * dpr)
    canvas.height = Math.round(cssH * dpr)
  }
  const ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, cssW, cssH)

  ctx.strokeStyle = 'rgba(23, 21, 15, 0.08)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(0, cssH * 0.5)
  ctx.lineTo(cssW, cssH * 0.5)
  ctx.moveTo(0, cssH * 0.25)
  ctx.lineTo(cssW, cssH * 0.25)
  ctx.moveTo(0, cssH * 0.75)
  ctx.lineTo(cssW, cssH * 0.75)
  ctx.stroke()

  drawWaveTrace(ctx, state.sourceWave, cssW, cssH, 'rgba(72, 68, 58, 0.75)', 1.8)
  drawWaveTrace(ctx, state.translatedWave, cssW, cssH, 'rgba(200, 50, 31, 0.92)', 1.8)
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
  lastRenderedState = state
  const [label, kind] = PHASE_MAP[state.phase] ?? PHASE_MAP.idle
  setText(el.conn, state.phaseDetail || label)
  el.conn.dataset.kind = kind
  el.statusDot.dataset.kind = kind

  const voiceEnergy = state.speechReceiving
    ? Math.max(0.25, Math.min(1, (state.translatedDb + 55) / 45))
    : 0
  if (el.studio) {
    el.studio.style.setProperty('--voice-energy', voiceEnergy.toFixed(2))
  }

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
      .map((p) =>
        programCard(
          'data-preset-id',
          p.videoId,
          `https://i.ytimg.com/vi/${encodeURIComponent(p.videoId)}/mqdefault.jpg`,
          p.title,
          [p.channel, p.tag].filter(Boolean).join(' · '),
          p.lang === 'zh' ? '中文' : 'EN',
          p.videoId === state.selectedPresetId,
        ),
      )
      .join('')
  }

  const history = state.history ?? []
  const historyMax = state.historyMax ?? 50
  const currentId = state.currentVideo?.videoId ?? ''

  setText(el.tabPresetsCount, String(state.presets.length))
  setText(el.tabHistoryCount, String(history.length))
  setText(el.historyCount, `${history.length}/${historyMax}`)
  el.historyTrigger.setAttribute('aria-expanded', state.historyPopoverOpen ? 'true' : 'false')
  el.historyTrigger.classList.toggle('open', state.historyPopoverOpen)

  const isHistoryTab = state.mediaTab === 'history'
  for (const btn of el.mediaTabBtns) {
    const active = btn.dataset.mediaTab === state.mediaTab
    btn.classList.toggle('active', active)
    btn.setAttribute('aria-selected', active ? 'true' : 'false')
  }
  el.presetStrip.hidden = isHistoryTab
  el.historyStrip.hidden = !isHistoryTab

  const stripKey = `${history.map((h) => `${h.videoId}:${h.playedAt}`).join('|')}@${currentId}@${isHistoryTab ? 1 : 0}`
  if (stripKey !== renderedHistoryStripKey) {
    renderedHistoryStripKey = stripKey
    if (history.length === 0) {
      el.historyStrip.innerHTML = `<p class="program-empty">暂无最近播放记录，开始播放任意视频后将自动收录（最多保留 ${historyMax} 条）。</p>`
    } else {
      el.historyStrip.innerHTML = history
        .map((item) =>
          programCard(
            'data-history-card-id',
            item.videoId,
            item.thumbnailUrl ||
              `https://i.ytimg.com/vi/${encodeURIComponent(item.videoId)}/mqdefault.jpg`,
            item.title,
            `${item.channel} · ${fmtRelativeTime(item.playedAt)}`,
            item.lang === 'zh' ? '中文' : item.lang === 'en' ? 'EN' : 'YT',
            item.videoId === currentId,
          ),
        )
        .join('')
    }
  }

  el.historyPopover.hidden = !state.historyPopoverOpen
  if (state.historyPopoverOpen) {
    positionHistoryPopover()
    if (
      document.activeElement !== el.historyFilter &&
      el.historyFilter.value !== state.historyFilter
    ) {
      el.historyFilter.value = state.historyFilter
    }
    setText(el.historyCap, `${history.length} / ${historyMax}`)
    el.historyClear.hidden = history.length === 0

    const filterText = (state.historyFilter || '').trim().toLowerCase()
    const filtered = filterText
      ? history.filter(
          (item) =>
            item.title.toLowerCase().includes(filterText) ||
            item.channel.toLowerCase().includes(filterText) ||
            item.videoId.toLowerCase().includes(filterText),
        )
      : history

    el.historyEmpty.hidden = filtered.length > 0
    el.historyList.hidden = filtered.length === 0
    if (filtered.length === 0) {
      el.historyEmpty.textContent =
        history.length === 0
          ? `暂无播放记录。播放或载入任意 YouTube 视频后会自动保存在本地（上限 ${historyMax} 条）。`
          : '没有匹配的最近播放记录。'
    }

    const listKey = `${history.map((h) => `${h.videoId}:${h.playedAt}`).join('|')}@${currentId}@${filterText}`
    if (listKey !== renderedHistoryListKey) {
      renderedHistoryListKey = listKey
      el.historyList.innerHTML = filtered
        .map((item) => {
          const active = item.videoId === currentId ? ' active' : ''
          const langBadge = item.lang === 'zh' ? '中文' : item.lang === 'en' ? 'EN' : 'YT'
          const thumb =
            item.thumbnailUrl ||
            `https://i.ytimg.com/vi/${encodeURIComponent(item.videoId)}/mqdefault.jpg`
          return (
            `<div class="history-row${active}">` +
            `<button type="button" class="history-pick" data-history-id="${esc(item.videoId)}">` +
            `<div class="history-thumb"><img src="${esc(thumb)}" alt="" loading="lazy" /></div>` +
            `<div class="history-info">` +
            `<span class="history-item-title">${esc(item.title)}</span>` +
            `<span class="history-item-meta">${esc(item.channel)} · ${esc(fmtRelativeTime(item.playedAt))}</span>` +
            `</div>` +
            `<span class="history-lang">${langBadge}</span>` +
            `</button>` +
            `<button type="button" class="history-remove" data-remove-history="${esc(item.videoId)}" aria-label="移除记录">` +
            `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">` +
            `<path d="M18 6 6 18M6 6l12 12" />` +
            `</svg>` +
            `</button>` +
            `</div>`
          )
        })
        .join('')
    }
  }

  if (
    document.activeElement !== el.ytInput &&
    state.youtubeInput &&
    el.ytInput.value !== state.youtubeInput
  ) {
    el.ytInput.value = state.youtubeInput
  }

  if (state.currentVideo) {
    setText(el.videoTitle, state.currentVideo.title)
    setText(el.videoChannel, state.currentVideo.channel)
    el.videoLink.href = state.currentVideo.watchUrl
    setText(el.posterTitle, state.currentVideo.title)
    setText(el.posterSub, state.currentVideo.subtitle || '')
    setText(el.posterChannel, state.currentVideo.channel)
    setText(el.videoTag, state.currentVideo.tag || 'YouTube 视频')
    const posterSrc = state.currentVideo.thumbnailUrl
    if (el.posterImg.dataset.base !== posterSrc) {
      el.posterImg.dataset.base = posterSrc
      const hi = posterSrc.replace(/\/(?:hq|mq|sd)default\.jpg$/, '/maxresdefault.jpg')
      el.posterImg.onload = () => {
        if (el.posterImg.naturalWidth <= 120 && el.posterImg.src !== posterSrc)
          el.posterImg.src = posterSrc
      }
      el.posterImg.onerror = () => {
        if (el.posterImg.src !== posterSrc) el.posterImg.src = posterSrc
      }
      el.posterImg.src = hi
    }
  }

  const isPlayingOrStarting = state.playing || state.starting
  const showPoster = !state.hasPlayed && !isPlayingOrStarting && state.position < 0.05
  el.videoPoster.hidden = !showPoster
  el.stagePause.hidden = showPoster || isPlayingOrStarting

  const hasHud = !showPoster && Boolean(state.hudTranslatedText || state.hudSourceText)
  el.videoHud.hidden = !hasHud
  if (hasHud) {
    el.hudSource.hidden = !state.hudSourceText
    setText(el.hudSource, state.hudSourceText)
    setText(el.hudTranslated, state.hudTranslatedText || '…')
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
  const chNo = channelNo(state, state.targetLanguage)
  const chName = langObj ? nativeName(langObj) : state.targetLanguage
  setText(el.translatedLabel, chName)

  const padKey = `${state.languages.map((l) => l.code).join('|')}`
  if (padKey !== renderedPadKey) {
    renderedPadKey = padKey
    el.channelPad.innerHTML = state.languages
      .map(
        (l, i) =>
          `<button type="button" class="lang-key" role="radio" aria-checked="false" data-lang-code="${esc(l.code)}" title="${esc(l.label)}">` +
          `<span class="ck-num">${String(i + 1).padStart(2, '0')}</span>` +
          `<span class="ck-name">${esc(nativeName(l))}</span>` +
          `<span class="ck-code">${esc(langCode(l.code))}</span>` +
          `<i class="ck-led" aria-hidden="true"></i>` +
          `</button>`,
      )
      .join('')
  }
  for (const btn of el.channelPad.children) {
    const on = btn.dataset.langCode === state.targetLanguage
    btn.setAttribute('aria-checked', on ? 'true' : 'false')
    btn.tabIndex = on ? 0 : -1
    btn.dataset.speaking = on && state.speechReceiving ? '1' : '0'
  }
  setText(el.floorLang, state.currentVideo?.lang === 'zh' ? 'ZH' : 'EN')
  el.floorKey.dataset.live = state.playing && state.sourceDb > -55 ? '1' : '0'
  setText(el.channelStatus, `CH ${chNo} · ${chName}${state.speechReceiving ? ' · 播出中' : ''}`)
  el.channelStatus.dataset.live = state.speechReceiving ? '1' : '0'
  setText(el.hudChannel, `CH ${chNo} · ${chName}`)
  const srcLangLabel = state.currentVideo?.lang === 'zh' ? '中文演讲' : 'English Speech'
  setText(el.emptyRoute, `${srcLangLabel} → ${langLabel} · 实时双语声流`)

  setText(
    el.sourceBadge,
    state.speechReceiving ? '正在输出译音' : state.playing ? '实时同传中' : '当前段落',
  )
  setText(
    el.translatedBadge,
    state.speechReceiving ? '正在配音' : state.playing ? '监听中' : '等待语音',
  )
  el.translatedBadge.dataset.active = state.speechReceiving ? '1' : '0'
  el.liveTurn.dataset.speaking = state.speechReceiving ? '1' : '0'

  const hasLiveTurn = Boolean(state.sourceLive || state.translatedLive)
  const hasAnyContent = state.segments.length > 0 || hasLiveTurn

  el.timelineEmpty.hidden = hasAnyContent
  el.segments.hidden = state.segments.length === 0
  el.liveTurn.hidden = !hasLiveTurn

  if (state.segments.length !== renderedSegCount) {
    renderedSegCount = state.segments.length
    setText(el.segCount, `${state.segments.length} 段`)
    el.segments.innerHTML = state.segments
      .map(
        (seg) =>
          `<li><span class="seg-time"><b>${fmtTime(seg.start)}</b>${fmtTime(seg.end)}</span>` +
          `<span class="seg-src">${esc(seg.sourceText || '—')}</span>` +
          `<span class="seg-dst">${esc(seg.translatedText || '—')}</span></li>`,
      )
      .join('')
  }

  if (hasLiveTurn) {
    setText(el.liveSource, state.sourceLive || '…')
    if (el.liveTranslated.dataset.text !== state.translatedLive || !el.liveTranslated.firstChild) {
      el.liveTranslated.dataset.text = state.translatedLive
      el.liveTranslated.innerHTML = state.translatedLive
        ? `<span>${esc(state.translatedLive)}</span><span class="caret"></span>`
        : '<span class="caret"></span>'
    }
  }

  const streamKey = `${state.segments.length}|${state.sourceLive.length}|${state.translatedLive.length}`
  if (streamKey !== prevStreamTextKey) {
    prevStreamTextKey = streamKey
    scrollStreamToBottomIfPinned()
  }

  el.toggle.dataset.playing = isPlayingOrStarting ? '1' : '0'
  el.togglePlayIcon.hidden = isPlayingOrStarting
  el.togglePauseIcon.hidden = !isPlayingOrStarting
  setText(
    el.toggleLabel,
    state.starting
      ? '连接同传中…'
      : state.playing
        ? '暂停同传'
        : state.phase === 'done'
          ? '重新播放'
          : state.hasSession || state.hasPlayed
            ? '继续同传'
            : '开始同传播放',
  )

  el.mini.dataset.playing = isPlayingOrStarting ? '1' : '0'
  el.mini.setAttribute('aria-label', isPlayingOrStarting ? '暂停' : '播放')
  el.miniPlayIcon.hidden = isPlayingOrStarting
  el.miniPauseIcon.hidden = !isPlayingOrStarting

  for (const btn of el.mixButtons) {
    btn.classList.toggle('active', btn.dataset.mode === state.mixMode)
  }
  for (const btn of el.rateButtons) {
    btn.classList.toggle('active', Number(btn.dataset.rateVal) === state.rate)
  }
  el.duckBadge.hidden = !state.isDucking

  const sourcePct = Math.round(state.sourceVolume * 100)
  const translatedPct = Math.round(state.translatedVolume * 100)
  setText(el.sourceVolVal, `${sourcePct}%`)
  setText(el.translatedVolVal, `${translatedPct}%`)
  el.sourceVol.style.setProperty('--fill', `${Math.max(0, Math.min(100, sourcePct))}%`)
  el.translatedVol.style.setProperty(
    '--fill',
    `${Math.max(0, Math.min(100, (translatedPct / 150) * 100))}%`,
  )

  setText(el.sourceDb, `${state.sourceDb.toFixed(0)} dB`)
  el.sourceLevel.style.width = `${dbToPct(state.sourceDb).toFixed(1)}%`
  setText(el.translatedDb, `${state.translatedDb.toFixed(0)} dB`)
  el.translatedLevel.style.width = `${dbToPct(state.translatedDb).toFixed(1)}%`

  setText(el.played, `${state.position.toFixed(1)}s`)
  setText(el.sent, `${state.sentSec.toFixed(1)}s`)
  setText(el.latency, state.firstVoiceLatencyMs == null ? '—' : `${state.firstVoiceLatencyMs} ms`)
  setText(el.ttsSec, `${state.translatedAudioSec.toFixed(1)}s`)
  setText(el.frames, String(state.uplinkFrames))
  setText(el.chunks, String(state.downlinkChunks))

  if (el.underruns) setText(el.underruns, String(state.underruns ?? 0))
  if (el.jitterStat && state.jitterBuffer) {
    setText(el.jitterStat, `${state.jitterBuffer.bufferedMs} / ${state.jitterBuffer.targetMs} ms`)
  }
  if (el.rateStat) setText(el.rateStat, `${state.rate}×`)
  if (el.readyStat)
    setText(el.readyStat, READY_LABELS[state.videoReadyState] ?? String(state.videoReadyState))

  setText(el.time, fmtTime(state.position))
  setText(el.duration, state.duration ? fmtTime(state.duration) : '--:--')
  el.progressBar.classList.toggle('scrubbing', Boolean(state.scrubbing))
  const durInt = Math.round(state.duration || 0)
  const posInt = Math.round(state.position || 0)
  el.progressBar.setAttribute('aria-valuemax', String(durInt || 100))
  el.progressBar.setAttribute('aria-valuenow', String(durInt ? posInt : 0))
  el.progressBar.setAttribute(
    'aria-valuetext',
    `${fmtTime(state.position)} / ${state.duration ? fmtTime(state.duration) : '--:--'}`,
  )
  drawWaveformScrubber(state)
  drawLiveScope(state)
}
