import { spawn } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'
import WebSocket from 'ws'

const BASE_HTTP = process.argv[2] ?? 'http://localhost:5200'
const BASE_WS = BASE_HTTP.replace(/^http/, 'ws') + '/gemini/live'
const TEST_VIDEO = 'https://www.youtube.com/watch?v=oFK5wiVn1oI'

const cfg = await fetch(`${BASE_HTTP}/api/config`).then((r) => r.json())
if (!cfg.ready) throw new Error(`API key not configured (keySource=${cfg.keySource})`)

const { presets } = await fetch(`${BASE_HTTP}/api/youtube/presets`).then((r) => r.json())
if (!presets?.length || presets[0].videoId !== 'oFK5wiVn1oI') {
  throw new Error(`Unexpected default preset: ${JSON.stringify(presets?.[0])}`)
}

const info = await fetch(
  `${BASE_HTTP}/api/youtube/info?url=${encodeURIComponent(TEST_VIDEO)}`,
).then((r) => r.json())
if (!info.streamUrl) throw new Error(`Failed to resolve YouTube info: ${JSON.stringify(info)}`)
console.log('YouTube video:', info.videoId, '|', info.title)

const pcmChunks = []
await new Promise((resolve, reject) => {
  const ff = spawn('ffmpeg', [
    '-v',
    'error',
    '-t',
    '6',
    '-i',
    `${BASE_HTTP}${info.streamUrl}`,
    '-ar',
    '16000',
    '-ac',
    '1',
    '-f',
    's16le',
    'pipe:1',
  ])
  let stderr = ''
  ff.stdout.on('data', (c) => pcmChunks.push(c))
  ff.stderr.on('data', (c) => {
    stderr += c.toString()
  })
  ff.on('close', (code) => {
    if (code === 0 && pcmChunks.length > 0) resolve()
    else reject(new Error(`ffmpeg failed (${code}): ${stderr}`))
  })
})

const pcm = Buffer.concat([...pcmChunks, Buffer.alloc(16000 * 2 * 2)])
console.log('Decoded YouTube PCM bytes:', pcm.length)

const ws = new WebSocket(BASE_WS)
let setupOk = false
let speechChunks = 0
let inTx = ''
let outTx = ''

await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('Proxy check timed out')), 25000)

  ws.on('open', () => {
    ws.send(
      JSON.stringify({
        setup: {
          model: 'models/gemini-4-live-translate',
          generationConfig: {
            responseModalities: ['AUDIO'],
            translationConfig: { targetLanguageCode: 'zh-CN', echoTargetLanguage: false },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
        },
      }),
    )
  })

  ws.on('message', async (raw) => {
    const msg = JSON.parse(raw.toString('utf8'))
    if (msg.setupComplete) {
      setupOk = true
      for (let i = 0; i < pcm.length; i += 3200) {
        if (ws.readyState !== WebSocket.OPEN) break
        ws.send(
          JSON.stringify({
            realtimeInput: {
              audio: {
                data: pcm.subarray(i, i + 3200).toString('base64'),
                mimeType: 'audio/pcm;rate=16000',
              },
            },
          }),
        )
        await sleep(50)
      }
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }))
      }
      await sleep(5000)
      clearTimeout(timer)
      ws.close(1000)
      resolve()
      return
    }

    const sc = msg.serverContent
    if (!sc) return
    if (sc.inputTranscription?.text) inTx += sc.inputTranscription.text
    if (sc.outputTranscription?.text) outTx += sc.outputTranscription.text
    for (const part of sc.modelTurn?.parts ?? []) {
      if (part.inlineData?.data) {
        const b = Buffer.from(part.inlineData.data, 'base64')
        let peak = 0
        for (let i = 0; i + 1 < b.length; i += 2) peak = Math.max(peak, Math.abs(b.readInt16LE(i)))
        if (peak > 260) speechChunks++
      }
    }
  })

  ws.on('error', (err) => {
    clearTimeout(timer)
    reject(err)
  })
})

console.log({ setupOk, speechChunks, inTx: inTx.trim(), outTx: outTx.trim() })
if (!setupOk || speechChunks === 0 || !inTx.trim() || !outTx.trim()) {
  throw new Error('YouTube proxy check assertions failed')
}
console.log('proxy-check PASSED')
