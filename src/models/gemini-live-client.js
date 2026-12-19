export const TARGET_LANGUAGES = [
  {
    code: 'en',
    name: 'English',
    label: '英语 (English)',
    accent: 'General American English as spoken by a native US news anchor',
  },
  {
    code: 'zh-CN',
    name: 'Simplified Chinese',
    label: '简体中文',
    accent:
      'Standard Mandarin (Putonghua) as spoken by a mainland China CCTV news anchor, 标准普通话，字正腔圆',
  },
  {
    code: 'ja',
    name: 'Japanese',
    label: '日语 (日本語)',
    accent: 'Standard Tokyo Japanese (標準語) as spoken by an NHK announcer',
  },
  {
    code: 'ko',
    name: 'Korean',
    label: '韩语 (한국어)',
    accent: 'Standard Seoul Korean (표준어) as spoken by a KBS news anchor',
  },
  {
    code: 'es',
    name: 'Spanish',
    label: '西班牙语 (Español)',
    accent: 'neutral native Spanish as spoken by a professional news anchor',
  },
  {
    code: 'fr',
    name: 'French',
    label: '法语 (Français)',
    accent: 'standard Parisian French as spoken by a native news anchor',
  },
  {
    code: 'de',
    name: 'German',
    label: '德语 (Deutsch)',
    accent: 'standard High German (Hochdeutsch) as spoken by a native news anchor',
  },
  {
    code: 'ru',
    name: 'Russian',
    label: '俄语 (Русский)',
    accent: 'standard Moscow Russian as spoken by a native news anchor',
  },
]

// Engine profiles shown in the model picker; "native" swaps the voice-preserving clone for a prebuilt native voice
export const ENGINE_PROFILES = {
  'gemini-4-live-translate': { model: 'gemini-4-live-translate', voice: null },
  'gemini-4-live-translate-native': { model: 'gemini-4-live-translate', voice: 'Charon' },
  'gemini-4-live': { model: 'gemini-4-live', voice: null },
}

function accentInstruction(lang) {
  if (!lang) return ''
  return (
    `Speak every translated sentence in ${lang.accent}. ` +
    `Use native pronunciation, tones and intonation of ${lang.name}; never carry over the source speaker's foreign accent, rhythm or stress patterns.`
  )
}

function int16ToBase64(int16Array) {
  const bytes = new Uint8Array(int16Array.buffer, int16Array.byteOffset, int16Array.byteLength)
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

function base64ToInt16(base64) {
  if (Uint8Array.fromBase64) {
    const bytes = Uint8Array.fromBase64(base64)
    return new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength >> 1)
  }
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return new Int16Array(bytes.buffer, 0, bytes.length >> 1)
}

const utf8 = new TextDecoder()

function parseSampleRate(mimeType) {
  const match = /rate=(\d+)/i.exec(mimeType ?? '')
  return match ? Number(match[1]) : 24000
}

export class GeminiLiveClient {
  #ws = null
  #url
  #model
  #targetLanguage
  #listeners = new Map()
  #ready = false

  constructor({ wsPath, model, targetLanguage }) {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:'
    this.#url = `${proto}//${location.host}${wsPath}`
    this.#model = model
    this.#targetLanguage = targetLanguage
  }

  on(event, fn) {
    if (!this.#listeners.has(event)) this.#listeners.set(event, [])
    this.#listeners.get(event).push(fn)
    return () => {
      const list = this.#listeners.get(event)
      if (!list) return
      const idx = list.indexOf(fn)
      if (idx >= 0) list.splice(idx, 1)
    }
  }

  #emit(event, payload) {
    for (const fn of this.#listeners.get(event) ?? []) fn(payload)
  }

  #buildSetup() {
    const profile = ENGINE_PROFILES[this.#model] ?? ENGINE_PROFILES['gemini-4-live-translate']
    const lang = TARGET_LANGUAGES.find((l) => l.code === this.#targetLanguage)
    const accent = accentInstruction(lang)
    const speechConfig = profile.voice
      ? { speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: profile.voice } } } }
      : {}

    if (profile.model === 'gemini-4-live') {
      const langDesc = lang ? `${lang.name} (${lang.code})` : this.#targetLanguage
      return {
        setup: {
          model: 'models/gemini-4-live',
          generationConfig: {
            responseModalities: ['AUDIO'],
            // gemini-4-live rejects thinkingBudget on v1beta; thinkingLevel MINIMAL keeps latency low
            thinkingConfig: { thinkingLevel: 'MINIMAL' },
            ...speechConfig,
          },
          systemInstruction: {
            parts: [
              {
                text: `You are a simultaneous speech interpreter. Translate everything the speaker says into ${langDesc} immediately and concisely. Output only the translated speech without commentary or answers. ${accent}`,
              },
            ],
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
        },
      }
    }

    return {
      setup: {
        model: 'models/gemini-4-live-translate',
        generationConfig: {
          responseModalities: ['AUDIO'],
          // v1beta requires translationConfig nested inside generationConfig
          translationConfig: {
            targetLanguageCode: this.#targetLanguage,
            echoTargetLanguage: false,
          },
          ...speechConfig,
        },
        systemInstruction: { parts: [{ text: accent }] },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
      },
    }
  }

  open() {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.#url)
      // Binary frames must decode synchronously: async Blob.text() can resolve out of order and shuffle audio chunks
      ws.binaryType = 'arraybuffer'
      this.#ws = ws
      let settled = false

      const fail = (err) => {
        if (settled) return
        settled = true
        reject(err)
      }

      ws.addEventListener('open', () => {
        ws.send(JSON.stringify(this.#buildSetup()))
      })

      ws.addEventListener('message', (ev) => {
        const raw = typeof ev.data === 'string' ? ev.data : utf8.decode(ev.data)

        let msg
        try {
          msg = JSON.parse(raw)
        } catch {
          return
        }

        if (msg.setupComplete) {
          this.#ready = true
          if (!settled) {
            settled = true
            resolve()
          }
          return
        }

        const sc = msg.serverContent
        if (!sc) return

        if (sc.inputTranscription?.text) {
          this.#emit('inputTranscript', {
            text: sc.inputTranscription.text,
            finished: Boolean(sc.inputTranscription.finished),
          })
        }

        if (sc.outputTranscription?.text) {
          this.#emit('outputTranscript', {
            text: sc.outputTranscription.text,
            finished: Boolean(sc.outputTranscription.finished),
          })
        }

        for (const part of sc.modelTurn?.parts ?? []) {
          if (part.inlineData?.data) {
            this.#emit('audio', {
              pcm16: base64ToInt16(part.inlineData.data),
              sampleRate: parseSampleRate(part.inlineData.mimeType),
            })
          }
        }

        if (sc.turnComplete) {
          this.#emit('turnComplete', {})
        }
      })

      ws.addEventListener('error', () => {
        const err = new Error('WebSocket connection error')
        fail(err)
        this.#emit('error', err)
      })

      ws.addEventListener('close', (ev) => {
        this.#ready = false
        if (!settled) {
          fail(new Error(`WebSocket closed (${ev.code}) ${ev.reason || ''}`.trim()))
        }
        this.#emit('closed', { code: ev.code, reason: ev.reason || '' })
      })
    })
  }

  sendPcm16(int16Slice) {
    if (!this.#ws || this.#ws.readyState !== WebSocket.OPEN || !this.#ready) return
    this.#ws.send(
      JSON.stringify({
        realtimeInput: {
          audio: {
            data: int16ToBase64(int16Slice),
            mimeType: 'audio/pcm;rate=16000',
          },
        },
      }),
    )
  }

  endAudioStream() {
    if (!this.#ws || this.#ws.readyState !== WebSocket.OPEN || !this.#ready) return
    this.#ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }))
  }

  close() {
    this.#ready = false
    if (!this.#ws) return
    try {
      this.#ws.close(1000, 'client closed')
    } catch {
      // Ignore close failure
    }
    this.#ws = null
  }
}
