export const UPLINK_RATE = 16000
export const DEFAULT_DOWNLINK_RATE = 24000
export const VOICED_PEAK_THRESHOLD = 0.008 // ~260 in Int16; telemetry & ducking threshold
const IDLE_FILLER_INT16_MAX = 3 // True zero-amplitude idle padding from Gemini

const CAPTURE_WORKLET_CODE = `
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

const PLAYER_WORKLET_CODE = `
class PcmStreamPlayerProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.streamRate = 24000;
    this.capacity = 24000 * 45;
    this.ring = new Float32Array(this.capacity);
    this.writePos = 0;
    this.readPos = 0;
    this.available = 0;

    this.frac = 0;
    this.curr = 0;
    this.next = 0;
    this.hasPrimed = false;
    this.playing = false;
    this.gainRamp = 0;
    this.holdSample = 0;
    this.underruns = 0;
    this.reportTick = 0;

    this.jitterTarget = Math.round(this.streamRate * 0.28); // 280ms absorbs network jitter
    this.rampStep = 1 / Math.max(1, Math.round(sampleRate * 0.006)); // 6ms de-click

    this.port.onmessage = (ev) => {
      const msg = ev.data;
      if (msg.type === 'push') {
        if (msg.rate && msg.rate !== this.streamRate) {
          this.streamRate = msg.rate;
          this.jitterTarget = Math.round(this.streamRate * 0.28);
        }
        const samples = new Float32Array(msg.buffer);
        this.enqueue(samples);
      } else if (msg.type === 'flush') {
        this.flush();
      }
    };
  }

  flush() {
    this.writePos = 0;
    this.readPos = 0;
    this.available = 0;
    this.frac = 0;
    this.curr = 0;
    this.next = 0;
    this.hasPrimed = false;
    this.playing = false;
    this.gainRamp = 0;
    this.holdSample = 0;
  }

  enqueue(samples) {
    const n = samples.length;
    if (n >= this.capacity) {
      this.flush();
    } else if (this.available + n > this.capacity) {
      const drop = this.available + n - this.capacity;
      this.readPos = (this.readPos + drop) % this.capacity;
      this.available -= drop;
    }
    for (let i = 0; i < n; i++) {
      this.ring[this.writePos] = samples[i];
      this.writePos = (this.writePos + 1) % this.capacity;
    }
    this.available += n;
  }

  popSample() {
    if (this.available <= 0) return null;
    const s = this.ring[this.readPos];
    this.readPos = (this.readPos + 1) % this.capacity;
    this.available--;
    return s;
  }

  process(_inputs, outputs) {
    const out = outputs[0]?.[0];
    if (!out) return true;

    const step = this.streamRate / sampleRate;
    let sumSq = 0;

    if (!this.playing && this.available >= this.jitterTarget) {
      this.playing = true;
      this.gainRamp = 0;
      if (!this.hasPrimed && this.available >= 2) {
        this.curr = this.popSample();
        this.next = this.popSample();
        this.frac = 0;
        this.hasPrimed = true;
      }
    }

    for (let i = 0; i < out.length; i++) {
      let y = 0;
      if (this.playing) {
        while (this.frac >= 1) {
          this.frac -= 1;
          this.curr = this.next;
          const s = this.popSample();
          if (s === null) {
            this.playing = false;
            this.hasPrimed = false;
            this.underruns++;
            this.holdSample = this.curr * this.gainRamp;
            break;
          }
          this.next = s;
        }

        if (this.playing) {
          const raw = this.curr + (this.next - this.curr) * this.frac;
          this.frac += step;
          if (this.gainRamp < 1) {
            this.gainRamp = Math.min(1, this.gainRamp + this.rampStep);
          }
          y = raw * this.gainRamp;
          this.holdSample = y;
        } else {
          this.holdSample *= 0.96;
          y = this.holdSample;
        }
      } else if (Math.abs(this.holdSample) > 1e-5) {
        this.holdSample *= 0.96;
        y = this.holdSample;
      }

      out[i] = y;
      sumSq += y * y;
    }

    // Mirror mono to additional channels if output is stereo
    for (let ch = 1; ch < (outputs[0]?.length ?? 1); ch++) {
      outputs[0][ch].set(out);
    }

    this.reportTick++;
    if (this.reportTick >= 18) {
      this.reportTick = 0;
      const rms = Math.sqrt(sumSq / out.length);
      const rmsDb = rms > 1e-5 ? Math.max(-90, 20 * Math.log10(rms)) : -90;
      this.port.postMessage({
        type: 'status',
        bufferedMs: Math.round((this.available / this.streamRate) * 1000),
        playing: this.playing,
        rmsDb,
        underruns: this.underruns,
      });
    }

    return true;
  }
}
registerProcessor('pcm-stream-player', PcmStreamPlayerProcessor);
`

function loadWorkletCode(ctx, code) {
  const blob = new Blob([code], { type: 'application/javascript' })
  const url = URL.createObjectURL(blob)
  return ctx.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url))
}

export class DualStreamAudioEngine {
  #video
  #ctx = null
  #mediaSource = null
  #sourceGain = null
  #translatedGain = null
  #analyser = null
  #analyserBuf = null
  #translatedAnalyser = null
  #translatedAnalyserBuf = null
  #captureWorklet = null
  #playerWorklet = null
  #silentSink = null
  #initPromise = null

  #frameCallbacks = new Set()
  #mixMode = 'duck'
  #sourceVolume = 0.85
  #translatedVolume = 1.0
  #isDucking = false
  #rate = 1.0
  #streamUrl = ''

  #playerBufferedMs = 0
  #playerActive = false
  #playerRmsDb = -90
  #playerUnderruns = 0
  #lastVoicedAudioAt = 0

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

  get underruns() {
    return this.#playerUnderruns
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
    this.#analyser.fftSize = 256
    this.#analyserBuf = new Float32Array(this.#analyser.fftSize)

    this.#translatedAnalyser = ctx.createAnalyser()
    this.#translatedAnalyser.fftSize = 256
    this.#translatedAnalyserBuf = new Float32Array(this.#translatedAnalyser.fftSize)

    await Promise.all([
      loadWorkletCode(ctx, CAPTURE_WORKLET_CODE),
      loadWorkletCode(ctx, PLAYER_WORKLET_CODE),
    ])

    const capture = new AudioWorkletNode(ctx, 'pcm16-downsampler')
    capture.port.onmessage = (ev) => {
      if (this.#video.paused || this.#video.ended || this.#video.seeking) return
      const pcm16 = new Int16Array(ev.data)
      for (const fn of this.#frameCallbacks) fn({ pcm16 })
    }
    this.#captureWorklet = capture

    const player = new AudioWorkletNode(ctx, 'pcm-stream-player', {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [2],
    })
    player.port.onmessage = (ev) => {
      const msg = ev.data
      if (msg.type === 'status') {
        this.#playerBufferedMs = msg.bufferedMs
        this.#playerActive = msg.playing
        this.#playerRmsDb = msg.rmsDb
        this.#playerUnderruns = msg.underruns
        if (msg.playing && msg.rmsDb > -48) {
          this.#lastVoicedAudioAt = performance.now()
        }
      }
    }
    this.#playerWorklet = player

    // Silent sink keeps Chrome's pull-based graph driving the capture worklet even when sourceGain is 0
    this.#silentSink = ctx.createGain()
    this.#silentSink.gain.value = 0

    source.connect(this.#sourceGain)
    this.#sourceGain.connect(ctx.destination)

    source.connect(this.#analyser)
    source.connect(capture)
    capture.connect(this.#silentSink)
    this.#silentSink.connect(ctx.destination)

    player.connect(this.#translatedAnalyser)
    this.#translatedAnalyser.connect(this.#translatedGain)
    this.#translatedGain.connect(ctx.destination)
    this.updateMix()
  }

  loadStream(streamUrl) {
    this.pause()
    this.#streamUrl = streamUrl
    this.#video.preload = 'metadata'
    this.#video.src = streamUrl
    this.#video.load()
    this.#video.playbackRate = this.#rate
  }

  async play(rate = this.#rate) {
    await this.ensureGraph()
    if (this.#streamUrl && !this.#video.getAttribute('src')) {
      this.#video.src = this.#streamUrl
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
    this.#streamUrl = ''
    this.#video.removeAttribute('src')
    this.#video.load()
    this.flushTranslated()
  }

  #maxSeekableEnd() {
    const s = this.#video.seekable
    let maxEnd = this.bufferedEnd
    for (let i = 0; i < s.length; i++) {
      if (s.end(i) > maxEnd) maxEnd = s.end(i)
    }
    return maxEnd
  }

  #isTimeSeekable(targetSec) {
    const s = this.#video.seekable
    for (let i = 0; i < s.length; i++) {
      if (targetSec >= s.start(i) - 0.5 && targetSec <= s.end(i) + 0.5) return true
    }
    return false
  }

  #waitMetadataLoaded(timeoutMs = 3000) {
    if (this.#video.readyState >= 1) return Promise.resolve(true)
    return new Promise((resolve) => {
      const done = (ok) => {
        clearTimeout(timer)
        this.#video.removeEventListener('loadedmetadata', onReady)
        this.#video.removeEventListener('error', onErr)
        resolve(ok)
      }
      const onReady = () => done(true)
      const onErr = () => done(false)
      const timer = setTimeout(() => done(false), timeoutMs)
      this.#video.addEventListener('loadedmetadata', onReady, { once: true })
      this.#video.addEventListener('error', onErr, { once: true })
    })
  }

  async seekTo(seconds, { allowReload = true } = {}) {
    const dur = this.duration
    if (!dur) return 0
    const target = Math.max(0, Math.min(dur, seconds))
    this.flushTranslated()

    if (this.#isTimeSeekable(target) || !allowReload || !this.#streamUrl) {
      const hasSeekable = this.#video.seekable.length > 0
      const safeTarget =
        hasSeekable && !this.#isTimeSeekable(target)
          ? Math.min(target, this.#maxSeekableEnd())
          : target
      this.#video.currentTime = safeTarget
      return safeTarget
    }

    // Re-request stream URL so cached MP4 serves 206 Partial Content with full Range support
    const sep = this.#streamUrl.includes('?') ? '&' : '?'
    this.#video.src = `${this.#streamUrl}${sep}r=${Date.now()}`
    this.#video.load()
    await this.#waitMetadataLoaded(3000)
    this.#video.playbackRate = this.#rate

    const finalTarget = this.#isTimeSeekable(target)
      ? target
      : Math.min(target, this.#maxSeekableEnd() || target)
    this.#video.currentTime = finalTarget
    return finalTarget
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
    if (!this.#playerWorklet || !int16Array || int16Array.length === 0) {
      return { scheduled: false, isSpeech: false, duration: 0, peak: 0 }
    }

    let maxInt16 = 0
    for (let i = 0; i < int16Array.length; i++) {
      const av = int16Array[i] < 0 ? -int16Array[i] : int16Array[i]
      if (av > maxInt16) maxInt16 = av
    }

    const peak = maxInt16 / 32768
    const isSpeech = peak > VOICED_PEAK_THRESHOLD
    const isIdlePadding = maxInt16 <= IDLE_FILLER_INT16_MAX

    // Drop pure zero idle padding when not actively outputting speech or buffer > 350ms
    if (isIdlePadding && (!this.#playerActive || this.#playerBufferedMs > 350)) {
      return { scheduled: false, isSpeech: false, duration: 0, peak }
    }

    const floatData = new Float32Array(int16Array.length)
    for (let i = 0; i < int16Array.length; i++) {
      floatData[i] = int16Array[i] / 32768
    }

    this.#playerWorklet.port.postMessage(
      { type: 'push', buffer: floatData.buffer, rate: sampleRate },
      [floatData.buffer],
    )

    if (isSpeech) {
      this.#lastVoicedAudioAt = performance.now()
    }

    return {
      scheduled: true,
      isSpeech,
      duration: isSpeech ? int16Array.length / sampleRate : 0,
      peak,
    }
  }

  flushTranslated() {
    this.#playerWorklet?.port.postMessage({ type: 'flush' })
    this.#playerBufferedMs = 0
    this.#playerActive = false
    this.#playerRmsDb = -90
    this.#lastVoicedAudioAt = 0
    this.#isDucking = false
    this.updateMix()
  }

  updateMix() {
    if (!this.#ctx || !this.#sourceGain || !this.#translatedGain) return
    const now = this.#ctx.currentTime
    const speechRecent =
      this.#lastVoicedAudioAt > 0 && performance.now() - this.#lastVoicedAudioAt < 700
    const nextDuck = this.#mixMode === 'duck' && (speechRecent || (this.#playerActive && this.#playerRmsDb > -48))
    this.#isDucking = nextDuck

    let targetSource = this.#sourceVolume
    if (this.#mixMode === 'translated') targetSource = 0
    else if (nextDuck) targetSource = this.#sourceVolume * 0.22

    const timeConstant = nextDuck ? 0.06 : 0.3
    this.#sourceGain.gain.setTargetAtTime(targetSource, now, timeConstant)
    this.#translatedGain.gain.setTargetAtTime(this.#translatedVolume, now, 0.05)
  }

  sampleLevels() {
    this.updateMix()
    let sourceDb = -90
    let sourceWave = null
    if (this.playing && this.#analyser && this.#analyserBuf) {
      this.#analyser.getFloatTimeDomainData(this.#analyserBuf)
      sourceWave = this.#analyserBuf
      let sumSq = 0
      for (let i = 0; i < this.#analyserBuf.length; i++) {
        const v = this.#analyserBuf[i]
        sumSq += v * v
      }
      const rms = Math.sqrt(sumSq / this.#analyserBuf.length)
      sourceDb = rms > 1e-5 ? Math.max(-90, 20 * Math.log10(rms)) : -90
    }

    let translatedWave = null
    if (this.#playerActive && this.#translatedAnalyser && this.#translatedAnalyserBuf) {
      this.#translatedAnalyser.getFloatTimeDomainData(this.#translatedAnalyserBuf)
      translatedWave = this.#translatedAnalyserBuf
    }

    return {
      sourceDb,
      translatedDb: this.#playerActive ? this.#playerRmsDb : -90,
      isDucking: this.#isDucking,
      sourceWave,
      translatedWave,
    }
  }
}
