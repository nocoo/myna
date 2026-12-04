import { execFileSync } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'
import WebSocket from 'ws'

const BASE_HTTP = process.argv[2] ?? 'http://localhost:5200'
const BASE_WS = BASE_HTTP.replace(/^http/, 'ws') + '/gemini/live'

const cfg = await fetch(`${BASE_HTTP}/api/config`).then((r) => r.json())
if (!cfg.ready) {
  throw new Error(`API key not configured (keySource=${cfg.keySource})`)
}

const { samples } = await fetch(`${BASE_HTTP}/api/samples`).then((r) => r.json())
if (!samples?.length) {
  throw new Error('No samples returned from /api/samples')
}
console.log('samples:', samples.length, 'first:', samples[0].id)

const sampleRes = await fetch(`${BASE_HTTP}${samples[0].url}`, { headers: { Range: 'bytes=0-1048575' } })
if (!sampleRes.ok && sampleRes.status !== 206) throw new Error(`Failed to fetch sample: ${sampleRes.status}`)
const audioBuf = Buffer.from(await sampleRes.arrayBuffer())

const speechPcm = execFileSync(
  'ffmpeg',
  ['-v', 'error', '-t', '5', '-i', `${BASE_HTTP}${samples[0].url}`, '-ar', '16000', '-ac', '1', '-f', 's16le', 'pipe:1'],
)
console.log('fetched range bytes:', audioBuf.length, 'decoded pcm bytes:', speechPcm.length)
const pcm = Buffer.concat([speechPcm, Buffer.alloc(16000 * 2 * 2)])

const ws = new WebSocket(BASE_WS)
let setupOk = false
let speechChunks = 0
let inTx = ''
let outTx = ''

await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('Proxy check timed out')), 20000)

  ws.on('open', () => {
    ws.send(
      JSON.stringify({
        setup: {
          model: 'models/gemini-4-live-translate',
          generationConfig: {
            responseModalities: ['AUDIO'],
            translationConfig: { targetLanguageCode: 'en', echoTargetLanguage: false },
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
              audio: { data: pcm.subarray(i, i + 3200).toString('base64'), mimeType: 'audio/pcm;rate=16000' },
            },
          }),
        )
        await sleep(50)
      }
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }))
      }
      await sleep(4500)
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
        for (let i = 0; i + 1 < b.length; i += 2) {
          peak = Math.max(peak, Math.abs(b.readInt16LE(i)))
        }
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
  throw new Error('Proxy check assertions failed')
}
console.log('proxy-check PASSED')
