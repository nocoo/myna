import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import WebSocket from 'ws'

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const DEBUG_PORT = 9344
const URL = process.argv[2] ?? 'http://localhost:5200/'
const SHOT_OUT = process.argv[3] ?? ''

const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--user-data-dir=/tmp/chrome-gemini-live-translate',
    '--window-size=1920,1080',
    '--no-first-run',
    '--no-default-browser-check',
    '--autoplay-policy=no-user-gesture-required',
    '--disable-gpu',
    URL,
  ],
  { stdio: 'ignore' },
)

async function waitForTarget() {
  for (let i = 0; i < 40; i++) {
    try {
      const list = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`).then((r) => r.json())
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl)
      if (page) return page
    } catch {
      // Waiting for DevTools port
    }
    await sleep(250)
  }
  throw new Error('Chrome did not expose a page target')
}

const target = await waitForTarget()
const ws = new WebSocket(target.webSocketDebuggerUrl, { maxPayload: 64 * 1024 * 1024 })
await new Promise((r) => ws.on('open', r))

let msgId = 0
const pending = new Map()
const errors = []

ws.on('message', (raw) => {
  const msg = JSON.parse(raw)
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg)
    pending.delete(msg.id)
  } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    errors.push(msg.params.args.map((a) => a.value ?? a.description ?? '').join(' '))
  } else if (msg.method === 'Runtime.exceptionThrown') {
    errors.push(msg.params.exceptionDetails.text)
  }
})

const send = (method, params = {}) =>
  new Promise((resolve) => {
    const id = ++msgId
    pending.set(id, resolve)
    ws.send(JSON.stringify({ id, method, params }))
  })

const evaluate = async (expression) => {
  const res = await send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
    userGesture: true,
  })
  if (res.result?.exceptionDetails) {
    throw new Error(res.result.exceptionDetails.text)
  }
  return res.result?.result?.value
}

const snapshot = () =>
  evaluate(`JSON.stringify({
    studioWidth: Math.round(document.querySelector('.studio').getBoundingClientRect().width),
    winWidth: window.innerWidth,
    conn: document.querySelector('[data-conn]').textContent,
    title: document.querySelector('[data-video-title]').textContent,
    targetLang: document.querySelector('[data-target-lang]').value,
    posterHidden: document.querySelector('[data-video-poster]').hidden,
    hudHidden: document.querySelector('[data-video-hud]').hidden,
    hudDst: document.querySelector('[data-hud-translated]').textContent.trim(),
    readyState: document.querySelector('[data-video]').readyState,
    played: parseFloat(document.querySelector('[data-stat-played]').textContent),
    ttsSec: parseFloat(document.querySelector('[data-stat-tts-sec]').textContent),
    frames: Number(document.querySelector('[data-stat-frames]').textContent),
    segs: document.querySelectorAll('[data-segments] li').length,
    src: document.querySelector('[data-live-source]').innerText.trim(),
    dst: document.querySelector('[data-live-translated]').innerText.trim(),
  })`).then(JSON.parse)

try {
  await send('Runtime.enable')
  await send('Page.enable')
  for (let i = 0; i < 40; i++) {
    const ready = await evaluate(`document.querySelectorAll('[data-preset-id]').length >= 5 && document.querySelector('[data-conn]').textContent.trim() === '就绪' && document.querySelector('[data-video-title]').textContent.includes('黄仁勋')`)
    if (ready) break
    await sleep(250)
  }

  const presets = await evaluate(`document.querySelectorAll('[data-preset-id]').length`)
  if (presets < 5) throw new Error(`Expected >= 5 preset cards, got ${presets}`)
  const initial = await snapshot()
  console.log('Initial:', initial.title, '| width:', initial.studioWidth, '/', initial.winWidth)
  if (initial.studioWidth !== initial.winWidth || !initial.title.includes('黄仁勋') || initial.targetLang !== 'zh-CN' || initial.posterHidden) {
    throw new Error(`Initial state mismatch: ${JSON.stringify(initial)}`)
  }

  await evaluate(`document.querySelector('[data-action="hero-play"]').click()`)

  let s1
  for (let i = 0; i < 8; i++) {
    await sleep(2000)
    s1 = await snapshot()
    console.log(
      `[zh-CN ${(i + 1) * 2}s] ${s1.conn} | rs=${s1.readyState} played=${s1.played}s tts=${s1.ttsSec}s segs=${s1.segs} hud=${!s1.hudHidden} | hudDst=${s1.hudDst.slice(0, 42)}`,
    )
    if (i === 5 && SHOT_OUT) {
      const cap = await send('Page.captureScreenshot', { format: 'png' })
      if (cap.result?.data) writeFileSync(SHOT_OUT, Buffer.from(cap.result.data, 'base64'))
    }
  }

  if (s1.readyState < 2 || s1.played < 5 || s1.frames < 40 || s1.ttsSec <= 0 || s1.hudHidden || !s1.hudDst) {
    throw new Error(`Jensen Huang hearing zh-CN assertion failed: ${JSON.stringify(s1)}`)
  }

  console.log('Clicking preset card KRk_QW2vnlo (zh -> en)...')
  await evaluate(`document.querySelector('[data-preset-id="KRk_QW2vnlo"]').click()`)

  let s2
  for (let i = 0; i < 8; i++) {
    await sleep(2000)
    s2 = await snapshot()
    console.log(
      `[en ${(i + 1) * 2}s] ${s2.conn} | lang=${s2.targetLang} played=${s2.played}s tts=${s2.ttsSec}s segs=${s2.segs} | hudDst=${s2.hudDst.slice(0, 42)}`,
    )
  }

  if (s2.targetLang !== 'en' || s2.readyState < 2 || s2.played < 4 || s2.frames < 30 || s2.ttsSec <= 0 || errors.length > 0) {
    throw new Error(`Preset switch assertion failed: errors=${JSON.stringify(errors)} s2=${JSON.stringify(s2)}`)
  }

  console.log('browser-check PASSED')
} finally {
  ws.close()
  chrome.kill()
}
