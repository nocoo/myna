export const UPLINK_RATE = 16000
export const DEFAULT_DOWNLINK_RATE = 24000
export const SPEECH_PEAK_THRESHOLD = 0.008 // ~260 in Int16; distinguishes translated speech from filler silence

const WORKLET_CODE = `
class Pcm16DownsamplerProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / 16000;
    this.phase = 0;
    this.sum = 0;
    this.count = 0;
    this.out = new Int16Array(1600);
    this.outIdx = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const ch0 = input[0];
    const ch1 = input.length > 1 ? input[1] : null;
    if (!ch0) return true;

    for (let i = 0; i < ch0.length; i++) {
      const sample = ch1 ? (ch0[i] + ch1[i]) * 0.5 : ch0[i];
      this.sum += sample;
      this.count++;
      this.phase += 1;
      if (this.phase >= this.ratio) {
        this.phase -= this.ratio;
        const avg = this.sum / this.count;
        this.sum = 0;
        this.count = 0;
        const clamped = avg < -1 ? -1 : avg > 1 ? 1 : avg;
        this.out[this.outIdx++] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
        if (this.outIdx >= this.out.length) {
          const copy = this.out;
          this.port.postMessage(copy.buffer, [copy.buffer]);
          this.out = new Int16Array(1600);
          this.outIdx = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor('pcm16-downsampler', Pcm16DownsamplerProcessor);
`

export class DualStreamAudioEngine {
  #video
  #ctx = null
  #mediaSource = null
  #sourceGain = null
  #translatedGain = null
  #analyser = null
  #analyserBuf = null
  #workletNode = null
  #silentSink = null
  #initPromise = null

  #frameCallbacks = new Set()
  #scheduledEnd = 0
  #activeTranslatedNodes = new Set()
  #speechIntervals = []
  #mixMode = 'duck'
  #sourceVolume = 0.85
  #translatedVolume = 1.0
  #isDucking = false
  #rate = 1.0
  #pendingStreamUrl = ''

  constructor(videoEl) {
    this.#video = videoEl
  }

  get playing() {
    return !this.#video.paused && !this.#video.ended
  }

  get duration() {
    const d = this.#video.duration
    return Number.isFinite(d) ? d : 0
  }

  get position() {
    return Number.isFinite(this.#video.currentTime) ? this.#video.currentTime : 0
  }

  get bufferedEnd() {
    const b = this.#video.buffered
    return b && b.length > 0 ? b.end(b.length - 1) : 0
  }

  get readyState() {
    return this.#video.readyState
  }

  get isDucking() {
    return this.#isDucking
  }

  onUplinkFrame(fn) {
    this.#frameCallbacks.add(fn)
    return () => this.#frameCallbacks.delete(fn)
  }

  async ensureGraph() {
    if (!this.#initPromise) {
      this.#initPromise = this.#setupGraph()
    }
    await this.#initPromise
    if (this.#ctx.state === 'suspended') {
      await this.#ctx.resume()
    }
  }

  async #setupGraph() {
    const ctx = new AudioContext()
    this.#ctx = ctx

    const source = ctx.createMediaElementSource(this.#video)
    this.#mediaSource = source

    this.#sourceGain = ctx.createGain()
    this.#translatedGain = ctx.createGain()
    this.#sourceGain.gain.value = this.#sourceVolume
    this.#translatedGain.gain.value = this.#translatedVolume

    this.#analyser = ctx.createAnalyser()
    this.#analyser.fftSize = 1024
    this.#analyserBuf = new Float32Array(this.#analyser.fftSize)

    const blob = new Blob([WORKLET_CODE], { type: 'application/javascript' })
    const workletUrl = URL.createObjectURL(blob)
    try {
      await ctx.audioWorklet.addModule(workletUrl)
    } finally {
      URL.revokeObjectURL(workletUrl)
    }

    const worklet = new AudioWorkletNode(ctx, 'pcm16-downsampler')
    worklet.port.onmessage = (ev) => {
      if (this.#video.paused || this.#video.ended || this.#video.seeking) return
      const pcm16 = new Int16Array(ev.data)
      for (const fn of this.#frameCallbacks) fn({ pcm16 })
    }
    this.#workletNode = worklet

    // Silent sink keeps Chrome's pull-based graph driving the AudioWorklet even when sourceGain is 0
    this.#silentSink = ctx.createGain()
    this.#silentSink.gain.value = 0

    source.connect(this.#sourceGain)
    this.#sourceGain.connect(ctx.destination)

    source.connect(this.#analyser)
    source.connect(worklet)
    worklet.connect(this.#silentSink)
    this.#silentSink.connect(ctx.destination)

    this.#translatedGain.connect(ctx.destination)
    this.updateMix()
  }

  loadStream(streamUrl) {
    this.pause()
    this.#pendingStreamUrl = streamUrl
    this.#video.removeAttribute('src')
    this.#video.load()
    this.#video.playbackRate = this.#rate
  }

  async play(rate = this.#rate) {
    await this.ensureGraph()
    if (this.#pendingStreamUrl && !this.#video.getAttribute('src')) {
      this.#video.src = this.#pendingStreamUrl
      this.#video.load()
    }
    this.#rate = rate
    this.#video.playbackRate = rate
    await this.#video.play()
    this.updateMix()
  }

  pause() {
    if (!this.#video.paused) this.#video.pause()
    this.flushTranslated()
  }

  reset() {
    this.pause()
    this.#video.removeAttribute('src')
    this.#video.load()
    this.flushTranslated()
  }

  seekTo(seconds) {
    const dur = this.duration
    if (!dur) return
    const target = Math.max(0, Math.min(dur, seconds))
    this.flushTranslated()
    this.#video.currentTime = target
  }

  setRate(rate) {
    this.#rate = rate
    this.#video.playbackRate = rate
  }

  setMix({ mode, sourceVolume, translatedVolume }) {
    if (mode !== undefined) this.#mixMode = mode
    if (sourceVolume !== undefined) this.#sourceVolume = sourceVolume
    if (translatedVolume !== undefined) this.#translatedVolume = translatedVolume
    this.updateMix()
  }

  enqueueTranslatedPcm(int16Array, sampleRate = DEFAULT_DOWNLINK_RATE) {
    if (!this.#ctx || !int16Array || int16Array.length === 0) {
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
    if (!this.#ctx || !this.#sourceGain || !this.#translatedGain) return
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
    let sourceDb = -90
    if (this.playing && this.#analyser && this.#analyserBuf) {
      this.#analyser.getFloatTimeDomainData(this.#analyserBuf)
      let sumSq = 0
      for (let i = 0; i < this.#analyserBuf.length; i++) {
        const v = this.#analyserBuf[i]
        sumSq += v * v
      }
      const rms = Math.sqrt(sumSq / this.#analyserBuf.length)
      sourceDb = rms > 1e-5 ? Math.max(-90, 20 * Math.log10(rms)) : -90
    }

    let translatedDb = -90
    if (this.#ctx) {
      const now = this.#ctx.currentTime
      for (const it of this.#speechIntervals) {
        if (now >= it.start && now <= it.end) {
          translatedDb = Math.max(translatedDb, it.db)
        }
      }
    }

    return {
      sourceDb,
      translatedDb,
      isDucking: this.#isDucking,
    }
  }
}
