import { decodeAudioDataBuffer, DualStreamAudioEngine, UPLINK_RATE } from '../models/audio-engine.js'
import { GeminiLiveClient, TARGET_LANGUAGES } from '../models/gemini-live-client.js'

const FRAME_SAMPLES = 1600 // 100 ms @ 16 kHz
const SENTENCE_END_RE = /[。？！.?!]\s*$/

function appendTranscript(prev, chunk) {
  if (!chunk) return prev
  if (!prev) return chunk
  const needsSpace = /[A-Za-z0-9,.;:!?)]$/.test(prev) && /^[A-Za-z0-9(]/.test(chunk)
  return needsSpace ? `${prev} ${chunk}` : `${prev}${chunk}`
}

export class TranslatorViewModel {
  #config = null
  #samples = []
  #selectedSampleId = ''
  #localTrackMeta = null
  #targetLanguage = 'en'
  #manualLanguageLocked = false
  #model = 'gemini-4-live-translate'

  #mixMode = 'duck'
  #sourceVolume = 0.85
  #translatedVolume = 1.0
  #rate = 1.0

  #ctx = null
  #audio = null
  #track = null
  #trackIdLoaded = ''
  #client = null
  #closingClient = false

  #phase = 'idle'
  #phaseDetail = ''
  #sentSamples = 0
  #firstStreamSentAt = 0
  #firstVoiceLatencyMs = null
  #uplinkFrames = 0
  #downlinkChunks = 0
  #translatedAudioSec = 0
  #lastSpeechAt = 0

  #sourceLive = ''
  #translatedLive = ''
  #segmentStartSec = 0
  #segments = []

  #raf = 0
  #subscribers = new Set()

  subscribe(fn) {
    this.#subscribers.add(fn)
    fn(this.snapshot())
    return () => this.#subscribers.delete(fn)
  }

  #notify() {
    const snap = this.snapshot()
    for (const fn of this.#subscribers) fn(snap)
  }

  snapshot() {
    const activeSample = this.currentSample()
    const levels = this.#audio
      ? this.#audio.sampleLevels()
      : { sourceDb: -90, translatedDb: -90, isDucking: false }
    const duration = this.#track?.duration ?? activeSample?.duration ?? 0
    const position = this.#audio?.position ?? 0

    return {
      config: this.#config,
      samples: this.#samples,
      selectedSampleId: this.#selectedSampleId,
      localTrackMeta: this.#localTrackMeta,
      activeSample,
      languages: TARGET_LANGUAGES,
      targetLanguage: this.#targetLanguage,
      model: this.#model,
      mixMode: this.#mixMode,
      sourceVolume: this.#sourceVolume,
      translatedVolume: this.#translatedVolume,
      rate: this.#rate,
      phase: this.#phase,
      phaseDetail: this.#phaseDetail,
      playing: Boolean(this.#audio?.playing),
      hasSession: Boolean(this.#client),
      position,
      duration,
      peaks: this.#track?.peaks ?? null,
      sentSec: this.#sentSamples / UPLINK_RATE,
      firstVoiceLatencyMs: this.#firstVoiceLatencyMs,
      translatedAudioSec: this.#translatedAudioSec,
      uplinkFrames: this.#uplinkFrames,
      downlinkChunks: this.#downlinkChunks,
      speechReceiving: performance.now() - this.#lastSpeechAt < 900,
      sourceDb: levels.sourceDb,
      translatedDb: levels.translatedDb,
      isDucking: levels.isDucking,
      sourceLive: this.#sourceLive,
      translatedLive: this.#translatedLive,
      segments: this.#segments,
    }
  }

  currentSample() {
    if (this.#localTrackMeta && this.#selectedSampleId === this.#localTrackMeta.id) {
      return this.#localTrackMeta
    }
    return this.#samples.find((s) => s.id === this.#selectedSampleId) ?? this.#samples[0] ?? null
  }

  async boot() {
    const [config, samplesRes] = await Promise.all([
      fetch('/api/config').then((r) => r.json()),
      fetch('/api/samples').then((r) => r.json()),
    ])
    this.#config = config
    this.#samples = samplesRes.samples ?? []
    this.#selectedSampleId = this.#samples[0]?.id ?? ''
    if (!config.ready) {
      this.#setPhase('error', '未检测到 GEMINI_API_KEY 或 ~/.config/magpie/providers.json')
      return
    }
    this.#setPhase('idle')
  }

  #setPhase(phase, detail = '') {
    this.#phase = phase
    this.#phaseDetail = detail
    this.#notify()
  }

  async #ensureAudioContext() {
    if (!this.#ctx) {
      this.#ctx = new AudioContext()
      this.#audio = new DualStreamAudioEngine(this.#ctx)
      this.#audio.setMix({
        mode: this.#mixMode,
        sourceVolume: this.#sourceVolume,
        translatedVolume: this.#translatedVolume,
      })
    }
    if (this.#ctx.state === 'suspended') {
      await this.#ctx.resume()
    }
  }

  async #ensureTrackLoaded() {
    await this.#ensureAudioContext()
    const sample = this.currentSample()
    if (!sample) throw new Error('没有可用的音频样本')
    if (this.#track && this.#trackIdLoaded === sample.id) return

    let buffer
    if (sample.arrayBuffer) {
      buffer = sample.arrayBuffer.slice(0)
    } else {
      const res = await fetch(sample.url)
      if (!res.ok) throw new Error(`音频加载失败: ${res.status}`)
      buffer = await res.arrayBuffer()
    }

    const decoded = await decodeAudioDataBuffer(this.#ctx, buffer)
    this.#track = decoded
    this.#trackIdLoaded = sample.id
    if (this.#localTrackMeta && sample.id === this.#localTrackMeta.id) {
      this.#localTrackMeta.duration = decoded.duration
    }
    this.#audio.loadTrack(decoded)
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
    this.#sentSamples = 0
    this.#firstStreamSentAt = 0
    this.#firstVoiceLatencyMs = null
    this.#uplinkFrames = 0
    this.#downlinkChunks = 0
    this.#translatedAudioSec = 0
    this.#lastSpeechAt = 0
    this.#sourceLive = ''
    this.#translatedLive = ''
    this.#segmentStartSec = 0
    this.#segments = []
  }

  #commitCurrentSegment(endSec) {
    const src = this.#sourceLive.trim()
    const dst = this.#translatedLive.trim()
    if (!src && !dst) return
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
      this.#notify()
    })

    client.on('outputTranscript', ({ text }) => {
      if (this.#client !== client) return
      this.#translatedLive = appendTranscript(this.#translatedLive, text)
      this.#maybeCommitSegment(this.#audio?.position ?? 0)
      this.#notify()
    })

    client.on('audio', ({ pcm16, sampleRate }) => {
      if (this.#client !== client || !this.#audio) return
      const res = this.#audio.enqueueTranslatedPcm(pcm16, sampleRate)
      if (res.scheduled) this.#downlinkChunks++
      if (res.isSpeech) {
        this.#lastSpeechAt = performance.now()
        this.#translatedAudioSec += res.duration
        if (this.#firstVoiceLatencyMs === null && this.#firstStreamSentAt > 0) {
          this.#firstVoiceLatencyMs = Math.round(performance.now() - this.#firstStreamSentAt)
        }
      }
      this.#notify()
    })

    client.on('turnComplete', () => {
      if (this.#client !== client) return
      this.#commitCurrentSegment(this.#audio?.position ?? 0)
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
      this.#audio?.pause()
      cancelAnimationFrame(this.#raf)
      this.#raf = 0
      this.#setPhase('closed', `连接已关闭 (${code}) ${reason}`.trim())
    })

    this.#setPhase('connecting')
    await client.open()
    this.#setPhase('ready')
  }

  #sendUpTo(seconds) {
    if (!this.#client || !this.#track?.pcm16) return
    const target = Math.min(this.#track.pcm16.length, Math.floor(seconds * UPLINK_RATE))
    while (target - this.#sentSamples >= FRAME_SAMPLES) {
      const slice = this.#track.pcm16.subarray(this.#sentSamples, this.#sentSamples + FRAME_SAMPLES)
      if (!this.#firstStreamSentAt) this.#firstStreamSentAt = performance.now()
      this.#client.sendPcm16(slice)
      this.#sentSamples += FRAME_SAMPLES
      this.#uplinkFrames++
    }
  }

  #loop = () => {
    if (!this.#audio?.playing) return
    const pos = this.#audio.position
    this.#sendUpTo(pos)
    this.#notify()

    if (pos >= this.#track.duration - 0.03) {
      this.#endOfTrack()
      return
    }
    this.#raf = requestAnimationFrame(this.#loop)
  }

  #endOfTrack() {
    this.#audio.pause()
    this.#audio.seekTo(this.#track.duration)
    cancelAnimationFrame(this.#raf)
    this.#raf = 0
    if (this.#track?.pcm16 && this.#sentSamples < this.#track.pcm16.length) {
      this.#client?.sendPcm16(this.#track.pcm16.subarray(this.#sentSamples))
      this.#sentSamples = this.#track.pcm16.length
      this.#uplinkFrames++
    }
    this.#client?.endAudioStream()
    this.#commitCurrentSegment(this.#track.duration)
    this.#setPhase('stopping')
    setTimeout(() => {
      if (this.#phase === 'stopping') this.#finish()
    }, 3500)
  }

  #finish() {
    this.#closeSession()
    this.#setPhase('done')
  }

  async start() {
    if (!this.#config?.ready) {
      this.#setPhase('error', '未检测到可用的 Gemini API Key')
      return
    }
    try {
      await this.#ensureTrackLoaded()
    } catch (err) {
      this.#setPhase('error', err.message)
      return
    }

    if (!this.#client) {
      try {
        await this.#openSession()
      } catch (err) {
        this.#setPhase('error', `握手失败: ${err.message}`)
        return
      }
    }

    this.#sentSamples = Math.floor(this.#audio.position * UPLINK_RATE)
    this.#segmentStartSec = this.#audio.position
    this.#audio.play(this.#rate)
    this.#setPhase('streaming')
    cancelAnimationFrame(this.#raf)
    this.#raf = requestAnimationFrame(this.#loop)
  }

  pause() {
    if (!this.#audio?.playing) return
    this.#audio.pause()
    cancelAnimationFrame(this.#raf)
    this.#raf = 0
    this.#commitCurrentSegment(this.#audio.position)
    this.#setPhase('paused')
  }

  async toggle() {
    if (this.#phase === 'done' || this.#phase === 'error' || this.#phase === 'closed') {
      await this.restart()
      return
    }
    if (this.#audio?.playing) {
      this.pause()
    } else {
      await this.start()
    }
  }

  async restart() {
    cancelAnimationFrame(this.#raf)
    this.#raf = 0
    this.#closeSession()
    this.#audio?.reset()
    this.#resetTelemetryAndTranscripts()
    await this.start()
  }

  async selectSample(id) {
    const wasPlaying = Boolean(this.#audio?.playing)
    cancelAnimationFrame(this.#raf)
    this.#raf = 0
    this.#closeSession()
    this.#audio?.reset()
    this.#track = null
    this.#trackIdLoaded = ''
    this.#selectedSampleId = id
    this.#resetTelemetryAndTranscripts()

    const next = this.currentSample()
    if (!this.#manualLanguageLocked && next) {
      if (next.lang === 'en' && this.#targetLanguage === 'en') this.#targetLanguage = 'zh-CN'
      else if (next.lang === 'zh' && this.#targetLanguage === 'zh-CN') this.#targetLanguage = 'en'
    }

    this.#setPhase('idle')
    if (wasPlaying) await this.start()
  }

  async loadLocalFile(file) {
    if (!file) return
    const wasPlaying = Boolean(this.#audio?.playing)
    cancelAnimationFrame(this.#raf)
    this.#raf = 0
    this.#closeSession()
    this.#audio?.reset()
    this.#track = null
    this.#trackIdLoaded = ''
    this.#resetTelemetryAndTranscripts()

    const arrayBuffer = await file.arrayBuffer()
    const id = `local-${Date.now()}`
    this.#localTrackMeta = {
      id,
      lang: 'auto',
      category: '本地文件',
      title: file.name,
      duration: 0,
      arrayBuffer,
    }
    this.#selectedSampleId = id
    await this.#ensureTrackLoaded()
    this.#setPhase('idle')
    if (wasPlaying) await this.start()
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
    const wasPlaying = Boolean(this.#audio?.playing)
    const hasSession = Boolean(this.#client)
    if (!wasPlaying && !hasSession) {
      this.#notify()
      return
    }
    this.#commitCurrentSegment(this.#audio?.position ?? 0)
    this.#audio?.flushTranslated()
    this.#firstVoiceLatencyMs = null
    this.#firstStreamSentAt = 0
    this.#closeSession()

    if (!wasPlaying) {
      this.#setPhase('paused')
      return
    }

    try {
      await this.#openSession()
      this.#sentSamples = Math.floor(this.#audio.position * UPLINK_RATE)
      this.#setPhase('streaming')
    } catch (err) {
      this.#audio?.pause()
      this.#setPhase('error', `切换重连失败: ${err.message}`)
    }
  }

  seekByRatio(ratio) {
    if (!this.#track || !this.#audio) return
    const clamped = Math.max(0, Math.min(1, ratio))
    const targetSec = clamped * this.#track.duration
    this.#commitCurrentSegment(this.#audio.position)
    this.#audio.seekTo(targetSec)
    this.#sentSamples = Math.floor(targetSec * UPLINK_RATE)
    this.#segmentStartSec = targetSec
    this.#notify()
  }

  setMixMode(mode) {
    this.#mixMode = mode
    this.#audio?.setMix({ mode })
    this.#notify()
  }

  setSourceVolume(vol) {
    this.#sourceVolume = vol
    this.#audio?.setMix({ sourceVolume: vol })
    this.#notify()
  }

  setTranslatedVolume(vol) {
    this.#translatedVolume = vol
    this.#audio?.setMix({ translatedVolume: vol })
    this.#notify()
  }

  setRate(rate) {
    this.#rate = rate
    this.#audio?.setRate(rate)
    this.#notify()
  }
}
