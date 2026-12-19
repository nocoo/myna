import { DualStreamAudioEngine } from '../models/audio-engine.js'
import { GeminiLiveClient, TARGET_LANGUAGES } from '../models/gemini-live-client.js'
import {
  HISTORY_STORAGE_KEY,
  MAX_HISTORY_ITEMS,
  clearHistoryVideos,
  loadHistory,
  recordHistoryVideo,
  removeHistoryVideo,
} from '../models/history-store.js'

const SENTENCE_END_RE = /[。？！.?!]\s*$/
const HUD_HOLD_MS = 3500

function appendTranscript(prev, chunk) {
  if (!chunk) return prev
  if (!prev) return chunk
  const needsSpace = /[A-Za-z0-9,.;:!?)]$/.test(prev) && /^[A-Za-z0-9(]/.test(chunk)
  return needsSpace ? `${prev} ${chunk}` : `${prev}${chunk}`
}

export class TranslatorViewModel {
  #videoEl
  #audio
  #config = null
  #presets = []
  #selectedPresetId = ''
  #youtubeInput = ''
  #currentVideo = null
  #loadingVideo = false
  #history = loadHistory()
  #mediaTab = 'presets'
  #historyPopoverOpen = false
  #historyFilter = ''

  #targetLanguage = 'zh-CN'
  #manualLanguageLocked = false
  #model = 'gemini-4-live-translate'

  #mixMode = 'duck'
  #sourceVolume = 0.85
  #translatedVolume = 1.0
  #rate = 1.0

  #client = null
  #closingClient = false
  #phase = 'idle'
  #phaseDetail = ''
  #firstStreamSentAt = 0
  #firstVoiceLatencyMs = null
  #uplinkFrames = 0
  #downlinkChunks = 0
  #translatedAudioSec = 0
  #lastSpeechAt = 0

  #sourceLive = ''
  #translatedLive = ''
  #hudHoldSource = ''
  #hudHoldTranslated = ''
  #hudHoldUntil = 0
  #segmentStartSec = 0
  #segments = []

  #raf = 0
  #notifyQueued = false
  #subscribers = new Set()
  #starting = false
  #hasPlayed = false
  #suppressMediaEvents = false
  #scrubbing = false
  #scrubRatio = 0
  #wasPlayingBeforeScrub = false
  #lastPreviewSeekAt = 0
  #seekSeq = 0

  constructor(videoEl) {
    this.#videoEl = videoEl
    this.#audio = new DualStreamAudioEngine(videoEl)
    this.#wireMediaEvents()
    window.addEventListener('storage', (ev) => {
      if (!ev.key || ev.key === HISTORY_STORAGE_KEY) {
        this.#history = loadHistory()
        this.#notify()
      }
    })
  }

  #wireMediaEvents() {
    this.#audio.onUplinkFrame(({ pcm16 }) => {
      if (!this.#client || this.#loadingVideo || !this.#audio.playing) return
      if (!this.#firstStreamSentAt) this.#firstStreamSentAt = performance.now()
      this.#client.sendPcm16(pcm16)
      this.#uplinkFrames++
    })

    this.#videoEl.addEventListener('waiting', () => {
      if (this.#phase === 'streaming') {
        this.#setPhase('streaming', '缓冲 YouTube 流中…')
      }
    })

    this.#videoEl.addEventListener('play', () => {
      if (this.#suppressMediaEvents || this.#loadingVideo || this.#scrubbing) {
        this.#notify()
        return
      }
      this.#hasPlayed = true
      if (
        this.#phase === 'paused' ||
        this.#phase === 'idle' ||
        this.#phase === 'ready' ||
        this.#phase === 'streaming'
      ) {
        this.#phase = 'streaming'
        this.#phaseDetail = ''
      }
      if (!this.#raf) this.#raf = requestAnimationFrame(this.#loop)
      this.#notify()
    })

    this.#videoEl.addEventListener('playing', () => {
      if (this.#suppressMediaEvents || this.#loadingVideo || this.#scrubbing) {
        this.#notify()
        return
      }
      this.#hasPlayed = true
      if (
        this.#phase === 'streaming' ||
        this.#phase === 'ready' ||
        this.#phase === 'paused' ||
        this.#phase === 'idle'
      ) {
        this.#phase = 'streaming'
        this.#phaseDetail = ''
      }
      if (!this.#raf) this.#raf = requestAnimationFrame(this.#loop)
      this.#notify()
    })

    this.#videoEl.addEventListener('pause', () => {
      if (
        this.#suppressMediaEvents ||
        this.#loadingVideo ||
        this.#scrubbing ||
        this.#videoEl.ended
      ) {
        this.#notify()
        return
      }
      cancelAnimationFrame(this.#raf)
      this.#raf = 0
      this.#audio.flushTranslated()
      this.#commitCurrentSegment(this.#audio.position)
      if (this.#phase === 'streaming' || this.#phase === 'ready') {
        this.#phase = 'paused'
        this.#phaseDetail = ''
      }
      this.#notify()
    })

    this.#videoEl.addEventListener('loadedmetadata', () => this.#notify())
    this.#videoEl.addEventListener('durationchange', () => this.#notify())
    this.#videoEl.addEventListener('progress', () => this.#scheduleNotify())
    this.#videoEl.addEventListener('timeupdate', () => this.#scheduleNotify())
    this.#videoEl.addEventListener('seeked', () => this.#notify())

    this.#videoEl.addEventListener('ended', () => {
      this.#endOfTrack()
    })

    this.#videoEl.addEventListener('error', () => {
      if (!this.#videoEl.getAttribute('src')) return
      this.#closeSession()
      cancelAnimationFrame(this.#raf)
      this.#raf = 0
      this.#setPhase('error', 'YouTube 视频流加载失败，请重试或换一个链接')
    })
  }

  subscribe(fn) {
    this.#subscribers.add(fn)
    fn(this.snapshot())
    return () => this.#subscribers.delete(fn)
  }

  // High-frequency sources (audio chunks, transcripts, media progress) render at most once per frame
  #scheduleNotify() {
    if (this.#raf || this.#notifyQueued) return
    this.#notifyQueued = true
    requestAnimationFrame(() => {
      this.#notifyQueued = false
      this.#notify()
    })
  }

  #notify() {
    const snap = this.snapshot()
    for (const fn of this.#subscribers) fn(snap)
  }

  snapshot() {
    const levels = this.#audio.sampleLevels()
    const duration = this.#audio.duration
    const position = this.#audio.position
    const effectivePosition =
      this.#scrubbing && duration > 0 ? this.#scrubRatio * duration : position
    const bufferedEnd = this.#audio.bufferedEnd
    const now = performance.now()
    const holdActive = now < this.#hudHoldUntil

    const hudTranslatedText = this.#translatedLive || (holdActive ? this.#hudHoldTranslated : '')
    const hudSourceText = this.#sourceLive || (holdActive ? this.#hudHoldSource : '')

    return {
      config: this.#config,
      presets: this.#presets,
      selectedPresetId: this.#selectedPresetId,
      youtubeInput: this.#youtubeInput,
      currentVideo: this.#currentVideo,
      loadingVideo: this.#loadingVideo,
      history: this.#history,
      historyMax: MAX_HISTORY_ITEMS,
      mediaTab: this.#mediaTab,
      historyPopoverOpen: this.#historyPopoverOpen,
      historyFilter: this.#historyFilter,
      videoReadyState: this.#audio.readyState,
      languages: TARGET_LANGUAGES,
      targetLanguage: this.#targetLanguage,
      model: this.#model,
      mixMode: this.#mixMode,
      sourceVolume: this.#sourceVolume,
      translatedVolume: this.#translatedVolume,
      rate: this.#rate,
      phase: this.#phase,
      phaseDetail: this.#phaseDetail,
      playing: this.#audio.playing,
      starting: this.#starting,
      hasPlayed: this.#hasPlayed,
      scrubbing: this.#scrubbing,
      scrubRatio: this.#scrubRatio,
      hasSession: Boolean(this.#client),
      position: effectivePosition,
      duration,
      bufferedEnd,
      sentSec: this.#uplinkFrames * 0.1,
      firstVoiceLatencyMs: this.#firstVoiceLatencyMs,
      translatedAudioSec: this.#translatedAudioSec,
      uplinkFrames: this.#uplinkFrames,
      downlinkChunks: this.#downlinkChunks,
      underruns: this.#audio.underruns,
      jitterBuffer: this.#audio.jitterBuffer,
      speechReceiving: this.#lastSpeechAt > 0 && now - this.#lastSpeechAt < 900,
      sourceDb: levels.sourceDb,
      translatedDb: levels.translatedDb,
      isDucking: levels.isDucking,
      sourceWave: levels.sourceWave,
      translatedWave: levels.translatedWave,
      sourceLive: this.#sourceLive,
      translatedLive: this.#translatedLive,
      hudSourceText,
      hudTranslatedText,
      segments: this.#segments,
    }
  }

  async boot() {
    const [config, presetsRes] = await Promise.all([
      fetch('/api/config').then((r) => r.json()),
      fetch('/api/youtube/presets').then((r) => r.json()),
    ])
    this.#config = config
    this.#presets = presetsRes.presets ?? []
    this.#history = loadHistory()
    if (!config.ready) {
      this.#setPhase('error', '未检测到 GEMINI_API_KEY 或 GOOGLE_API_KEY 环境变量')
      return
    }
    const first = this.#presets[0]
    if (first) {
      await this.loadYoutubeUrl(first.videoId, { autoPlay: false, recordHistory: false })
    } else {
      this.#setPhase('idle')
    }
  }

  #setPhase(phase, detail = '') {
    this.#phase = phase
    this.#phaseDetail = detail
    this.#notify()
  }

  #closeSession() {
    if (!this.#client) return
    this.#closingClient = true
    this.#client.close()
    this.#client = null
    this.#closingClient = false
  }

  #resetTelemetryAndTranscripts() {
    this.#firstStreamSentAt = 0
    this.#firstVoiceLatencyMs = null
    this.#uplinkFrames = 0
    this.#downlinkChunks = 0
    this.#translatedAudioSec = 0
    this.#lastSpeechAt = 0
    this.#sourceLive = ''
    this.#translatedLive = ''
    this.#hudHoldSource = ''
    this.#hudHoldTranslated = ''
    this.#hudHoldUntil = 0
    this.#segmentStartSec = 0
    this.#segments = []
  }

  #commitCurrentSegment(endSec) {
    const src = this.#sourceLive.trim()
    const dst = this.#translatedLive.trim()
    if (!src && !dst) return

    this.#hudHoldSource = src
    this.#hudHoldTranslated = dst
    this.#hudHoldUntil = performance.now() + HUD_HOLD_MS

    this.#segments = [
      ...this.#segments,
      {
        start: this.#segmentStartSec,
        end: Math.max(this.#segmentStartSec, endSec),
        sourceText: src,
        translatedText: dst,
      },
    ]
    this.#sourceLive = ''
    this.#translatedLive = ''
    this.#segmentStartSec = endSec
  }

  #maybeCommitSegment(nowSec) {
    const readyByLen = this.#sourceLive.length >= 28 && this.#translatedLive.length >= 24
    const endsSentence = SENTENCE_END_RE.test(this.#translatedLive)
    const tooLong = this.#translatedLive.length >= 160 || nowSec - this.#segmentStartSec >= 14
    if ((readyByLen && endsSentence) || tooLong) {
      this.#commitCurrentSegment(nowSec)
    }
  }

  async #openSession() {
    this.#closeSession()
    const client = new GeminiLiveClient({
      wsPath: this.#config?.wsPath ?? '/gemini/live',
      model: this.#model,
      targetLanguage: this.#targetLanguage,
    })
    this.#client = client
    this.#firstStreamSentAt = 0

    client.on('inputTranscript', ({ text }) => {
      if (this.#client !== client) return
      this.#sourceLive = appendTranscript(this.#sourceLive, text)
      this.#scheduleNotify()
    })

    client.on('outputTranscript', ({ text }) => {
      if (this.#client !== client) return
      this.#translatedLive = appendTranscript(this.#translatedLive, text)
      this.#maybeCommitSegment(this.#audio.position)
      this.#scheduleNotify()
    })

    client.on('audio', ({ pcm16, sampleRate }) => {
      if (this.#client !== client) return
      const res = this.#audio.enqueueTranslatedPcm(pcm16, sampleRate)
      if (res.scheduled) this.#downlinkChunks++
      if (res.isSpeech) {
        this.#lastSpeechAt = performance.now()
        this.#translatedAudioSec += res.duration
        if (this.#firstVoiceLatencyMs === null && this.#firstStreamSentAt > 0) {
          this.#firstVoiceLatencyMs = Math.round(performance.now() - this.#firstStreamSentAt)
        }
      }
      this.#scheduleNotify()
    })

    client.on('turnComplete', () => {
      if (this.#client !== client) return
      this.#commitCurrentSegment(this.#audio.position)
      if (this.#phase === 'stopping') {
        this.#finish()
        return
      }
      this.#notify()
    })

    client.on('error', (err) => {
      if (this.#client !== client) return
      this.#setPhase('error', err.message || '连接错误')
    })

    client.on('closed', ({ code, reason }) => {
      if (this.#client !== client) return
      this.#client = null
      if (this.#closingClient) return
      this.#audio.pause()
      cancelAnimationFrame(this.#raf)
      this.#raf = 0
      this.#setPhase('closed', `连接已关闭 (${code}) ${reason}`.trim())
    })

    this.#setPhase('connecting')
    await client.open()
    this.#setPhase('ready')
  }

  #loop = () => {
    this.#notify()
    if (!this.#audio.playing) {
      this.#raf = 0
      return
    }
    this.#raf = requestAnimationFrame(this.#loop)
  }

  #endOfTrack() {
    cancelAnimationFrame(this.#raf)
    this.#raf = 0
    this.#client?.endAudioStream()
    this.#commitCurrentSegment(this.#audio.duration)
    this.#setPhase('stopping')
    setTimeout(() => {
      if (this.#phase === 'stopping') this.#finish()
    }, 3500)
  }

  #finish() {
    this.#closeSession()
    this.#setPhase('done')
  }

  async restart() {
    cancelAnimationFrame(this.#raf)
    this.#raf = 0
    this.#starting = false
    this.#scrubbing = false
    this.#closeSession()
    this.#suppressMediaEvents = true
    try {
      this.#audio.pause()
      await this.#audio.seekTo(0, { allowReload: false })
    } finally {
      this.#suppressMediaEvents = false
    }
    this.#resetTelemetryAndTranscripts()
    await this.start()
  }

  #recordVideo(video = this.#currentVideo) {
    if (!video?.videoId) return
    this.#history = recordHistoryVideo(video, this.#history)
  }

  async loadYoutubeUrl(rawInput, { autoPlay = false, recordHistory = false } = {}) {
    const input = String(rawInput ?? '').trim()
    if (!input) return
    const wasPlaying = this.#audio.playing || this.#starting

    cancelAnimationFrame(this.#raf)
    this.#raf = 0
    this.#starting = false
    this.#hasPlayed = false
    this.#scrubbing = false
    this.#closeSession()
    this.#suppressMediaEvents = true
    try {
      this.#audio.reset()
    } finally {
      this.#suppressMediaEvents = false
    }
    this.#resetTelemetryAndTranscripts()

    this.#loadingVideo = true
    this.#setPhase('connecting', '正在解析 YouTube 视频流…')

    try {
      const res = await fetch(`/api/youtube/info?url=${encodeURIComponent(input)}`)
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || `解析失败 (${res.status})`)

      this.#currentVideo = data
      this.#youtubeInput = data.watchUrl
      this.#selectedPresetId = this.#presets.some((p) => p.videoId === data.videoId)
        ? data.videoId
        : ''

      if (!this.#manualLanguageLocked) {
        if (data.lang === 'en') this.#targetLanguage = 'zh-CN'
        else if (data.lang === 'zh') this.#targetLanguage = 'en'
      }

      this.#hudHoldSource = ''
      this.#hudHoldTranslated = ''
      this.#hudHoldUntil = 0

      this.#suppressMediaEvents = true
      try {
        this.#audio.loadStream(data.streamUrl)
      } finally {
        this.#suppressMediaEvents = false
      }
      if (recordHistory) this.#recordVideo(data)
      this.#loadingVideo = false
      this.#setPhase('idle')

      if (autoPlay || wasPlaying) {
        await this.start()
      }
    } catch (err) {
      this.#loadingVideo = false
      this.#setPhase('error', err.message)
    }
  }

  async selectPreset(videoId) {
    if (!videoId) return
    const wasPlaying = this.#audio.playing || this.#starting
    await this.loadYoutubeUrl(videoId, { autoPlay: wasPlaying })
  }

  async start() {
    if (this.#starting || this.#audio.playing) return
    if (!this.#config?.ready) {
      this.#setPhase('error', '未检测到可用的 Gemini API Key')
      return
    }
    if (!this.#currentVideo) {
      this.#setPhase('error', '请先加载一个 YouTube 视频')
      return
    }

    this.#starting = true
    this.#hasPlayed = true
    this.#notify()

    try {
      if (!this.#client) {
        try {
          await this.#openSession()
        } catch (err) {
          this.#setPhase('error', `握手失败: ${err.message}`)
          return
        }
      }

      if (!this.#starting) {
        this.#closeSession()
        return
      }

      this.#segmentStartSec = this.#audio.position
      try {
        await this.#audio.play(this.#rate)
      } catch (err) {
        this.#setPhase('error', `视频播放启动失败: ${err.message}`)
        return
      }
      this.#recordVideo(this.#currentVideo)
      this.#setPhase('streaming')
      cancelAnimationFrame(this.#raf)
      this.#raf = requestAnimationFrame(this.#loop)
    } finally {
      this.#starting = false
      this.#notify()
    }
  }

  pause() {
    const wasStarting = this.#starting
    this.#starting = false
    if (!this.#audio.playing) {
      if (wasStarting) {
        if (this.#phase === 'connecting' || this.#phase === 'ready') {
          this.#closeSession()
        }
        this.#setPhase(this.#hasPlayed && this.#audio.position > 0.05 ? 'paused' : 'idle')
      } else {
        this.#notify()
      }
      return
    }
    this.#suppressMediaEvents = true
    try {
      this.#audio.pause()
    } finally {
      this.#suppressMediaEvents = false
    }
    cancelAnimationFrame(this.#raf)
    this.#raf = 0
    this.#commitCurrentSegment(this.#audio.position)
    this.#setPhase('paused')
  }

  async toggle() {
    if (this.#loadingVideo) return
    if (this.#phase === 'done' || this.#phase === 'error' || this.#phase === 'closed') {
      await this.restart()
      return
    }
    if (this.#audio.playing || this.#starting) {
      this.pause()
    } else {
      await this.start()
    }
  }

  async setTargetLanguage(code) {
    if (code === this.#targetLanguage) return
    this.#manualLanguageLocked = true
    this.#targetLanguage = code
    await this.#hotSwapSession()
  }

  async setModel(model) {
    if (model === this.#model) return
    this.#model = model
    await this.#hotSwapSession()
  }

  async #hotSwapSession() {
    const wasPlaying = this.#audio.playing
    const hasSession = Boolean(this.#client)
    if (!wasPlaying && !hasSession) {
      this.#notify()
      return
    }
    this.#commitCurrentSegment(this.#audio.position)
    this.#audio.flushTranslated()
    this.#firstVoiceLatencyMs = null
    this.#firstStreamSentAt = 0
    this.#closeSession()

    if (!wasPlaying) {
      this.#setPhase('paused')
      return
    }

    try {
      await this.#openSession()
      this.#setPhase('streaming')
    } catch (err) {
      this.#audio.pause()
      this.#setPhase('error', `切换重连失败: ${err.message}`)
    }
  }

  beginScrub(ratio) {
    const dur = this.#audio.duration
    if (!dur || this.#loadingVideo) return
    const clamped = Math.max(0, Math.min(1, ratio))
    this.#wasPlayingBeforeScrub = this.#audio.playing || this.#starting
    this.#starting = false
    this.#scrubbing = true
    this.#scrubRatio = clamped
    this.#hasPlayed = this.#hasPlayed || clamped * dur > 0.05
    this.#commitCurrentSegment(this.#audio.position)
    this.#sourceLive = ''
    this.#translatedLive = ''
    this.#hudHoldSource = ''
    this.#hudHoldTranslated = ''
    this.#hudHoldUntil = 0
    cancelAnimationFrame(this.#raf)
    this.#raf = 0
    this.#suppressMediaEvents = true
    try {
      this.#audio.pause()
    } finally {
      this.#suppressMediaEvents = false
    }
    this.#notify()
  }

  updateScrub(ratio) {
    const dur = this.#audio.duration
    if (!this.#scrubbing || !dur) return
    const clamped = Math.max(0, Math.min(1, ratio))
    this.#scrubRatio = clamped
    const targetSec = clamped * dur
    if (targetSec > 0.05) this.#hasPlayed = true
    const now = performance.now()
    if (now - this.#lastPreviewSeekAt > 90) {
      this.#lastPreviewSeekAt = now
      void this.#audio.seekTo(targetSec, { allowReload: false })
    }
    this.#notify()
  }

  async endScrub(ratio) {
    if (!this.#scrubbing) return
    const dur = this.#audio.duration
    const clamped = Math.max(0, Math.min(1, ratio ?? this.#scrubRatio))
    this.#scrubbing = false
    const resumeAfter = this.#wasPlayingBeforeScrub
    this.#wasPlayingBeforeScrub = false
    if (!dur) {
      this.#notify()
      return
    }
    await this.#applySeek(clamped * dur, { resumeAfter })
  }

  async seekByRatio(ratio) {
    const dur = this.#audio.duration
    if (!dur || this.#loadingVideo) return
    const clamped = Math.max(0, Math.min(1, ratio))
    await this.#applySeek(clamped * dur, { resumeAfter: this.#audio.playing || this.#starting })
  }

  async seekByOffset(deltaSec) {
    const dur = this.#audio.duration
    if (!dur || this.#loadingVideo) return
    const basePos = this.#scrubbing ? this.#scrubRatio * dur : this.#audio.position
    const target = Math.max(0, Math.min(dur, basePos + deltaSec))
    await this.#applySeek(target, { resumeAfter: this.#audio.playing || this.#starting })
  }

  async #applySeek(targetSec, { resumeAfter }) {
    const seq = ++this.#seekSeq
    this.#commitCurrentSegment(this.#audio.position)
    this.#sourceLive = ''
    this.#translatedLive = ''
    this.#hudHoldSource = ''
    this.#hudHoldTranslated = ''
    this.#hudHoldUntil = 0
    this.#firstVoiceLatencyMs = null
    this.#firstStreamSentAt = 0
    this.#closeSession()

    let actualSec
    this.#suppressMediaEvents = true
    try {
      actualSec = await this.#audio.seekTo(targetSec, { allowReload: true })
    } finally {
      this.#suppressMediaEvents = false
    }
    if (seq !== this.#seekSeq) return

    this.#segmentStartSec = actualSec
    if (actualSec > 0.05) this.#hasPlayed = true

    if (resumeAfter) {
      try {
        await this.#audio.play(this.#rate)
      } catch (err) {
        this.#setPhase('error', `视频播放启动失败: ${err.message}`)
        return
      }
      if (seq !== this.#seekSeq) return
      this.#recordVideo(this.#currentVideo)
      this.#setPhase('streaming')
      cancelAnimationFrame(this.#raf)
      this.#raf = requestAnimationFrame(this.#loop)
      try {
        await this.#openSession()
        if (seq === this.#seekSeq && this.#audio.playing) {
          this.#setPhase('streaming')
        }
      } catch (err) {
        if (seq === this.#seekSeq) {
          this.#audio.pause()
          this.#setPhase('error', `跳转重连失败: ${err.message}`)
        }
      }
      return
    }

    this.#setPhase(actualSec > 0.05 || this.#hasPlayed ? 'paused' : 'idle')
  }

  setMixMode(mode) {
    this.#mixMode = mode
    this.#audio.setMix({ mode })
    this.#notify()
  }

  setSourceVolume(vol) {
    this.#sourceVolume = vol
    this.#audio.setMix({ sourceVolume: vol })
    this.#notify()
  }

  setTranslatedVolume(vol) {
    this.#translatedVolume = vol
    this.#audio.setMix({ translatedVolume: vol })
    this.#notify()
  }

  setRate(rate) {
    this.#rate = rate
    this.#audio.setRate(rate)
    this.#notify()
  }

  setMediaTab(tab) {
    const next = tab === 'history' ? 'history' : 'presets'
    if (next === this.#mediaTab) return
    this.#mediaTab = next
    this.#notify()
  }

  toggleHistoryPopover(force) {
    const next = typeof force === 'boolean' ? force : !this.#historyPopoverOpen
    if (next === this.#historyPopoverOpen) return
    this.#historyPopoverOpen = next
    if (!next) this.#historyFilter = ''
    this.#notify()
  }

  closeHistoryPopover() {
    if (!this.#historyPopoverOpen) return
    this.#historyPopoverOpen = false
    this.#historyFilter = ''
    this.#notify()
  }

  setHistoryFilter(query) {
    this.#historyFilter = String(query ?? '')
    this.#notify()
  }

  async selectHistoryVideo(videoId) {
    if (!videoId) return
    this.#historyPopoverOpen = false
    this.#historyFilter = ''
    const wasPlaying = this.#audio.playing
    await this.loadYoutubeUrl(videoId, { autoPlay: wasPlaying, recordHistory: true })
  }

  removeHistoryItem(videoId) {
    this.#history = removeHistoryVideo(videoId, this.#history)
    this.#notify()
  }

  clearHistory() {
    this.#history = clearHistoryVideos()
    this.#notify()
  }
}
