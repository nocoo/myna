export const UPLINK_RATE = 16000
export const DEFAULT_DOWNLINK_RATE = 24000
export const SPEECH_PEAK_THRESHOLD = 0.008 // ~260 in Int16; distinguishes translated speech from filler silence

function toInt16(channel) {
  const out = new Int16Array(channel.length)
  for (let i = 0; i < channel.length; i++) {
    const s = channel[i] < -1 ? -1 : channel[i] > 1 ? 1 : channel[i]
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff
  }
  return out
}

function computePeaks(pcm16, buckets) {
  const step = Math.max(1, Math.floor(pcm16.length / buckets))
  const peaks = new Float32Array(buckets * 2)
  for (let b = 0; b < buckets; b++) {
    let min = 1
    let max = -1
    const start = b * step
    const end = Math.min(pcm16.length, start + step)
    for (let i = start; i < end; i++) {
      const v = pcm16[i] / 32768
      if (v < min) min = v
      if (v > max) max = v
    }
    peaks[b * 2] = min
    peaks[b * 2 + 1] = max
  }
  return peaks
}

function measureRmsDb(int16Slice) {
  if (!int16Slice || int16Slice.length === 0) return -90
  let sumSq = 0
  for (let i = 0; i < int16Slice.length; i++) {
    const v = int16Slice[i] / 32768
    sumSq += v * v
  }
  const rms = Math.sqrt(sumSq / int16Slice.length)
  return rms > 1e-5 ? Math.max(-90, 20 * Math.log10(rms)) : -90
}

export async function decodeAudioDataBuffer(ctx, arrayBuffer, bucketCount = 900) {
  const decoded = await ctx.decodeAudioData(arrayBuffer)
  const frames = Math.max(1, Math.ceil(decoded.duration * UPLINK_RATE))
  const offline = new OfflineAudioContext(1, frames, UPLINK_RATE)
  const source = offline.createBufferSource()
  source.buffer = decoded
  source.connect(offline.destination)
  source.start()
  const rendered = await offline.startRendering()
  const pcm16 = toInt16(rendered.getChannelData(0))

  return {
    decoded,
    pcm16,
    duration: decoded.duration,
    peaks: computePeaks(pcm16, bucketCount),
  }
}

export class DualStreamAudioEngine {
  #ctx
  #sourceGain
  #translatedGain
  #track = null
  #sourceNode = null
  #startedAt = 0
  #offset = 0
  #rate = 1
  #playing = false

  #scheduledEnd = 0
  #activeTranslatedNodes = new Set()
  #speechIntervals = []
  #mixMode = 'duck'
  #sourceVolume = 0.85
  #translatedVolume = 1.0
  #isDucking = false

  constructor(ctx) {
    this.#ctx = ctx
    this.#sourceGain = ctx.createGain()
    this.#translatedGain = ctx.createGain()
    this.#sourceGain.gain.value = this.#sourceVolume
    this.#translatedGain.gain.value = this.#translatedVolume
    this.#sourceGain.connect(ctx.destination)
    this.#translatedGain.connect(ctx.destination)
  }

  get context() {
    return this.#ctx
  }

  get playing() {
    return this.#playing
  }

  get duration() {
    return this.#track?.duration ?? 0
  }

  get position() {
    if (!this.#track) return 0
    if (!this.#playing) return this.#offset
    const elapsed = (this.#ctx.currentTime - this.#startedAt) * this.#rate
    return Math.min(this.#track.duration, this.#offset + elapsed)
  }

  get pcm16() {
    return this.#track?.pcm16 ?? null
  }

  get peaks() {
    return this.#track?.peaks ?? null
  }

  get isDucking() {
    return this.#isDucking
  }

  loadTrack(track) {
    this.reset()
    this.#track = track
    this.updateMix()
  }

  play(rate = this.#rate) {
    if (!this.#track) return
    if (this.#playing) this.pause()
    const node = this.#ctx.createBufferSource()
    node.buffer = this.#track.decoded
    node.playbackRate.value = rate
    node.connect(this.#sourceGain)
    this.#rate = rate
    this.#startedAt = this.#ctx.currentTime
    node.start(0, this.#offset)
    this.#sourceNode = node
    this.#playing = true
    this.updateMix()
  }

  pause() {
    if (!this.#playing) return
    this.#offset = this.position
    this.#playing = false
    const node = this.#sourceNode
    this.#sourceNode = null
    if (node) {
      try {
        node.stop()
      } catch {
        // Ignore already-stopped source
      }
      node.disconnect()
    }
    this.flushTranslated()
  }

  reset() {
    this.pause()
    this.#offset = 0
    this.flushTranslated()
  }

  seekTo(seconds) {
    if (!this.#track) return
    const target = Math.max(0, Math.min(this.#track.duration, seconds))
    const wasPlaying = this.#playing
    if (wasPlaying) this.pause()
    else this.flushTranslated()
    this.#offset = target
    if (wasPlaying) this.play(this.#rate)
  }

  setRate(rate) {
    this.#rate = rate
    if (this.#playing) {
      const pos = this.position
      this.pause()
      this.#offset = pos
      this.play(rate)
    }
  }

  setMix({ mode, sourceVolume, translatedVolume }) {
    if (mode !== undefined) this.#mixMode = mode
    if (sourceVolume !== undefined) this.#sourceVolume = sourceVolume
    if (translatedVolume !== undefined) this.#translatedVolume = translatedVolume
    this.updateMix()
  }

  enqueueTranslatedPcm(int16Array, sampleRate = DEFAULT_DOWNLINK_RATE) {
    if (!int16Array || int16Array.length === 0) {
      return { scheduled: false, isSpeech: false, duration: 0, peak: 0 }
    }

    let maxAbs = 0
    let sumSq = 0
    const floatData = new Float32Array(int16Array.length)
    for (let i = 0; i < int16Array.length; i++) {
      const v = int16Array[i] / 32768
      floatData[i] = v
      const av = v < 0 ? -v : v
      if (av > maxAbs) maxAbs = av
      sumSq += v * v
    }

    const isSpeech = maxAbs > SPEECH_PEAK_THRESHOLD
    const now = this.#ctx.currentTime
    // Drop filler silence when queue ahead already exceeds 150ms so latency does not drift
    if (!isSpeech && this.#scheduledEnd - now > 0.15) {
      return { scheduled: false, isSpeech: false, duration: 0, peak: maxAbs }
    }

    const buffer = this.#ctx.createBuffer(1, floatData.length, sampleRate)
    buffer.copyToChannel(floatData, 0)

    const source = this.#ctx.createBufferSource()
    source.buffer = buffer
    source.connect(this.#translatedGain)

    const startAt = Math.max(now + 0.03, this.#scheduledEnd)
    const endAt = startAt + buffer.duration
    this.#scheduledEnd = endAt

    this.#activeTranslatedNodes.add(source)
    source.onended = () => {
      this.#activeTranslatedNodes.delete(source)
      source.disconnect()
    }
    source.start(startAt)

    const rms = Math.sqrt(sumSq / floatData.length)
    const db = rms > 1e-5 ? Math.max(-90, 20 * Math.log10(rms)) : -90
    if (isSpeech) {
      this.#speechIntervals.push({ start: startAt, end: endAt, db })
    }

    return {
      scheduled: true,
      isSpeech,
      duration: isSpeech ? buffer.duration : 0,
      peak: maxAbs,
      db,
    }
  }

  flushTranslated() {
    for (const node of this.#activeTranslatedNodes) {
      try {
        node.stop()
      } catch {
        // Ignore stopped node
      }
      node.disconnect()
    }
    this.#activeTranslatedNodes.clear()
    this.#scheduledEnd = 0
    this.#speechIntervals = []
    this.#isDucking = false
    this.updateMix()
  }

  updateMix() {
    const now = this.#ctx.currentTime
    this.#speechIntervals = this.#speechIntervals.filter((it) => it.end + 0.35 > now)
    const speechActive = this.#speechIntervals.some((it) => now >= it.start - 0.02 && now <= it.end + 0.28)
    this.#isDucking = this.#mixMode === 'duck' && speechActive

    let targetSource = this.#sourceVolume
    if (this.#mixMode === 'translated') targetSource = 0
    else if (this.#isDucking) targetSource = this.#sourceVolume * 0.2

    const targetTranslated = this.#translatedVolume
    this.#sourceGain.gain.setTargetAtTime(targetSource, now, 0.04)
    this.#translatedGain.gain.setTargetAtTime(targetTranslated, now, 0.04)
  }

  sampleLevels() {
    this.updateMix()
    const now = this.#ctx.currentTime

    let sourceDb = -90
    if (this.#playing && this.#track?.pcm16) {
      const idx = Math.floor(this.position * UPLINK_RATE)
      const win = Math.min(800, this.#track.pcm16.length - idx)
      if (win > 0) sourceDb = measureRmsDb(this.#track.pcm16.subarray(idx, idx + win))
    }

    let translatedDb = -90
    for (const it of this.#speechIntervals) {
      if (now >= it.start && now <= it.end) {
        translatedDb = Math.max(translatedDb, it.db)
      }
    }

    return {
      sourceDb,
      translatedDb,
      isDucking: this.#isDucking,
    }
  }
}
