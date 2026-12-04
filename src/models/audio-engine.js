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
const MIN_TARGET_MS = 400;
const START_TARGET_MS = 520;
const MAX_TARGET_MS = 1600;
const UNDERRUN_STEP_MS = 300;
const RELAX_AFTER_S = 15;
const RELAX_STEP_MS = 40;
const LOW_WATER = 0.3;
const STRETCH_SPEED = 0.96;
const EXCESS_MS = 300;
const SILENCE_SPEED = 2;
const SILENCE_LEVEL = 0.006;
const CATCHUP_MS = 1200;
const CATCHUP_MAX = 0.1;

class PcmStreamPlayerProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.streamRate = 24000;
    this.capacity = 24000 * 60;
    this.ring = new Float32Array(this.capacity);
    this.writePos = 0;
    this.readPos = 0;
    this.available = 0;

    this.targetMs = START_TARGET_MS;
    this.playing = false;
    this.s0 = 0;
    this.s1 = 0;
    this.s2 = 0;
    this.s3 = 0;
    this.frac = 0;
    this.speed = 1;
    this.gain = 0;
    this.tail = 0;
    this.env = 0;
    this.stableQuanta = 0;
    this.underruns = 0;

    this.reportTick = 0;
    this.sumSq = 0;
    this.sumN = 0;

    this.fadeInStep = 1 / Math.round(sampleRate * 0.008);
    this.tailDecay = Math.exp(-1 / (sampleRate * 0.006));
    this.envDecay = Math.exp(-1 / (sampleRate * 0.08));

    this.port.onmessage = (ev) => {
      const msg = ev.data;
      if (msg.type === 'push') {
        if (msg.rate && msg.rate !== this.streamRate) this.streamRate = msg.rate;
        this.enqueue(new Float32Array(msg.buffer));
      } else if (msg.type === 'flush') {
        this.flush();
      }
    };
  }

  flush() {
    this.writePos = 0;
    this.readPos = 0;
    this.available = 0;
    this.playing = false;
    this.s0 = this.s1 = this.s2 = this.s3 = 0;
    this.frac = 0;
    this.speed = 1;
    this.gain = 0;
    this.tail = 0;
    this.env = 0;
  }

  enqueue(samples) {
    const n = samples.length;
    if (n >= this.capacity) return;
    if (this.available + n > this.capacity) {
      const drop = this.available + n - this.capacity;
      this.readPos = (this.readPos + drop) % this.capacity;
      this.available -= drop;
    }
    const first = Math.min(n, this.capacity - this.writePos);
    this.ring.set(samples.subarray(0, first), this.writePos);
    if (first < n) this.ring.set(samples.subarray(first), 0);
    this.writePos = (this.writePos + n) % this.capacity;
    this.available += n;
  }

  pop() {
    const s = this.ring[this.readPos];
    this.readPos = this.readPos + 1 === this.capacity ? 0 : this.readPos + 1;
    this.available--;
    return s;
  }

  targetSamples() {
    return (this.targetMs / 1000) * this.streamRate;
  }

  start() {
    this.s0 = this.tail;
    this.s1 = this.pop();
    this.s2 = this.pop();
    this.s3 = this.pop();
    this.frac = 0;
    this.gain = 0;
    this.speed = 1;
    this.playing = true;
  }

  underrun() {
    this.playing = false;
    this.underruns++;
    this.stableQuanta = 0;
    this.targetMs = Math.min(MAX_TARGET_MS, this.targetMs + UNDERRUN_STEP_MS);
  }

  process(_inputs, outputs) {
    const channels = outputs[0];
    const out = channels?.[0];
    if (!out) return true;

    if (!this.playing && this.available >= Math.max(4, this.targetSamples())) this.start();

    if (this.playing) {
      const bufferedMs = (this.available / this.streamRate) * 1000;
      const excessMs = bufferedMs - this.targetMs;
      let desired = 1;
      if (bufferedMs < this.targetMs * LOW_WATER) {
        desired = STRETCH_SPEED;
      } else if (excessMs > Math.max(EXCESS_MS, this.targetMs * 0.75)) {
        if (this.env < SILENCE_LEVEL) desired = SILENCE_SPEED;
        else if (excessMs > CATCHUP_MS) desired = 1 + Math.min(CATCHUP_MAX, 0.04 + (excessMs - CATCHUP_MS) / 25000);
      }
      this.speed += (desired - this.speed) * 0.15;

      this.stableQuanta++;
      if (this.stableQuanta * out.length > RELAX_AFTER_S * sampleRate) {
        this.stableQuanta = 0;
        this.targetMs = Math.max(MIN_TARGET_MS, this.targetMs - RELAX_STEP_MS);
      }
    }

    const step = (this.streamRate / sampleRate) * this.speed;

    for (let i = 0; i < out.length; i++) {
      let y;
      if (this.playing) {
        while (this.frac >= 1) {
          if (this.available <= 0) {
            this.underrun();
            break;
          }
          this.frac -= 1;
          this.s0 = this.s1;
          this.s1 = this.s2;
          this.s2 = this.s3;
          this.s3 = this.pop();
        }
      }

      if (this.playing) {
        const t = this.frac;
        const c1 = 0.5 * (this.s2 - this.s0);
        const c2 = this.s0 - 2.5 * this.s1 + 2 * this.s2 - 0.5 * this.s3;
        const c3 = 0.5 * (this.s3 - this.s0) + 1.5 * (this.s1 - this.s2);
        const raw = ((c3 * t + c2) * t + c1) * t + this.s1;
        this.frac += step;
        if (this.gain < 1) this.gain = Math.min(1, this.gain + this.fadeInStep);
        y = raw * this.gain;
        this.tail = y;
        const a = raw < 0 ? -raw : raw;
        this.env = a > this.env ? a : this.env * this.envDecay;
      } else {
        this.tail *= this.tailDecay;
        if (this.tail < 1e-6 && this.tail > -1e-6) this.tail = 0;
        y = this.tail;
      }

      out[i] = y;
      this.sumSq += y * y;
    }
    this.sumN += out.length;

    for (let ch = 1; ch < channels.length; ch++) channels[ch].set(out);

    if (++this.reportTick >= 16) {
      this.reportTick = 0;
      const rms = Math.sqrt(this.sumSq / Math.max(1, this.sumN));
      this.sumSq = 0;
      this.sumN = 0;
      this.port.postMessage({
        type: 'status',
        bufferedMs: Math.round((this.available / this.streamRate) * 1000),
        targetMs: Math.round(this.targetMs),
        speed: this.speed,
        playing: this.playing,
        rmsDb: rms > 1e-5 ? Math.max(-90, 20 * Math.log10(rms)) : -90,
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
  #playerTargetMs = 440
  #playerActive = false
  #playerRmsDb = -90
  #playerUnderruns = 0
  #lastVoicedAudioAt = 0
  #appliedSource = -1
  #appliedTranslated = -1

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

  get jitterBuffer() {
    return { bufferedMs: this.#playerBufferedMs, targetMs: this.#playerTargetMs }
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
        this.#playerTargetMs = msg.targetMs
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

    // Pure-zero padding only adds latency once the jitter buffer is primed or already deep
    if (isIdlePadding && (!this.#playerActive || this.#playerBufferedMs > this.#playerTargetMs + 200)) {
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
      this.#lastVoicedAudioAt > 0 && performance.now() - this.#lastVoicedAudioAt < 650
    const nextDuck = this.#mixMode === 'duck' && speechRecent
    this.#isDucking = nextDuck

    let targetSource = this.#sourceVolume
    if (this.#mixMode === 'translated') targetSource = 0
    else if (nextDuck) targetSource = this.#sourceVolume * 0.22

    if (targetSource !== this.#appliedSource) {
      const timeConstant = targetSource < this.#appliedSource ? 0.06 : 0.35
      this.#sourceGain.gain.cancelScheduledValues(now)
      this.#sourceGain.gain.setValueAtTime(this.#sourceGain.gain.value, now)
      this.#sourceGain.gain.setTargetAtTime(targetSource, now, timeConstant)
      this.#appliedSource = targetSource
    }
    if (this.#translatedVolume !== this.#appliedTranslated) {
      this.#translatedGain.gain.cancelScheduledValues(now)
      this.#translatedGain.gain.setValueAtTime(this.#translatedGain.gain.value, now)
      this.#translatedGain.gain.setTargetAtTime(this.#translatedVolume, now, 0.05)
      this.#appliedTranslated = this.#translatedVolume
    }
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
