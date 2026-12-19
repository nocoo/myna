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
  await evaluate(`localStorage.removeItem('gemini-live-yt-history-v1')`)
  await send('Page.reload', { ignoreCache: true })
  for (let i = 0; i < 40; i++) {
    const ready = await evaluate(
      `document.querySelectorAll('[data-preset-id]').length >= 5 && document.querySelector('[data-conn]').textContent.trim() === '就绪' && document.querySelector('[data-video-title]').textContent.includes('黄仁勋')`,
    )
    if (ready) break
    await sleep(250)
  }

  const presets = await evaluate(`document.querySelectorAll('[data-preset-id]').length`)
  if (presets < 5) throw new Error(`Expected >= 5 preset cards, got ${presets}`)
  const initial = await snapshot()
  console.log('Initial:', initial.title, '| width:', initial.studioWidth, '/', initial.winWidth)
  if (
    initial.studioWidth !== initial.winWidth ||
    !initial.title.includes('黄仁勋') ||
    initial.targetLang !== 'zh-CN' ||
    initial.posterHidden
  ) {
    throw new Error(`Initial state mismatch: ${JSON.stringify(initial)}`)
  }

  const prePlayBtn = await evaluate(`({
    miniPlayHidden: document.querySelector('[data-mini-play]').hidden,
    miniPauseHidden: document.querySelector('[data-mini-pause]').hidden,
    toggleLabel: document.querySelector('[data-toggle-label]').textContent.trim(),
    stagePauseHidden: document.querySelector('[data-stage-pause]').hidden,
  })`)
  if (
    prePlayBtn.miniPlayHidden ||
    !prePlayBtn.miniPauseHidden ||
    prePlayBtn.toggleLabel !== '开始同传播放' ||
    !prePlayBtn.stagePauseHidden
  ) {
    throw new Error(`Pre-play button state mismatch: ${JSON.stringify(prePlayBtn)}`)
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

  if (
    s1.readyState < 2 ||
    s1.played < 5 ||
    s1.frames < 40 ||
    s1.ttsSec <= 0 ||
    s1.hudHidden ||
    !s1.hudDst
  ) {
    throw new Error(`Jensen Huang hearing zh-CN assertion failed: ${JSON.stringify(s1)}`)
  }

  const playingBtn = await evaluate(`({
    miniPlayHidden: document.querySelector('[data-mini-play]').hidden,
    miniPauseHidden: document.querySelector('[data-mini-pause]').hidden,
    miniPlaying: document.querySelector('[data-action="toggle-mini"]').dataset.playing,
    toggleLabel: document.querySelector('[data-toggle-label]').textContent.trim(),
    stagePauseHidden: document.querySelector('[data-stage-pause]').hidden,
  })`)
  if (
    !playingBtn.miniPlayHidden ||
    playingBtn.miniPauseHidden ||
    playingBtn.miniPlaying !== '1' ||
    playingBtn.toggleLabel !== '暂停同传' ||
    !playingBtn.stagePauseHidden
  ) {
    throw new Error(`Active play button state mismatch: ${JSON.stringify(playingBtn)}`)
  }

  await evaluate(`document.querySelector('[data-action="toggle-mini"]').click()`)
  await sleep(250)
  const pausedBtn = await evaluate(`({
    paused: document.querySelector('[data-video]').paused,
    miniPlayHidden: document.querySelector('[data-mini-play]').hidden,
    miniPauseHidden: document.querySelector('[data-mini-pause]').hidden,
    miniPlaying: document.querySelector('[data-action="toggle-mini"]').dataset.playing,
    toggleLabel: document.querySelector('[data-toggle-label]').textContent.trim(),
    stagePauseHidden: document.querySelector('[data-stage-pause]').hidden,
  })`)
  console.log('Paused button sync:', JSON.stringify(pausedBtn))
  if (
    !pausedBtn.paused ||
    pausedBtn.miniPlayHidden ||
    !pausedBtn.miniPauseHidden ||
    pausedBtn.miniPlaying !== '0' ||
    pausedBtn.toggleLabel !== '继续同传' ||
    pausedBtn.stagePauseHidden
  ) {
    throw new Error(`Paused button sync failed: ${JSON.stringify(pausedBtn)}`)
  }

  await evaluate(`document.querySelector('[data-stage-pause]').click()`)
  await sleep(450)
  const resumedBtn = await evaluate(`({
    paused: document.querySelector('[data-video]').paused,
    miniPlayHidden: document.querySelector('[data-mini-play]').hidden,
    miniPauseHidden: document.querySelector('[data-mini-pause]').hidden,
    toggleLabel: document.querySelector('[data-toggle-label]').textContent.trim(),
    stagePauseHidden: document.querySelector('[data-stage-pause]').hidden,
  })`)
  console.log('Resumed button sync:', JSON.stringify(resumedBtn))
  if (
    resumedBtn.paused ||
    !resumedBtn.miniPlayHidden ||
    resumedBtn.miniPauseHidden ||
    resumedBtn.toggleLabel !== '暂停同传' ||
    !resumedBtn.stagePauseHidden
  ) {
    throw new Error(`Resume button sync failed: ${JSON.stringify(resumedBtn)}`)
  }

  const dragPreview = await evaluate(`(() => {
    const bar = document.querySelector('[data-progress-bar]')
    const rect = bar.getBoundingClientRect()
    const y = rect.top + rect.height / 2
    const xStart = rect.left + rect.width * 0.2
    const xEnd = rect.left + rect.width * 0.45
    bar.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 1, clientX: xStart, clientY: y }))
    bar.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 1, clientX: xEnd, clientY: y }))
    const tooltipHidden = document.querySelector('[data-scrub-tooltip]').hidden
    const tooltipText = document.querySelector('[data-scrub-tooltip]').textContent.trim()
    const timeText = document.querySelector('[data-time]').textContent.trim()
    bar.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1, clientX: xEnd, clientY: y }))
    return {
      tooltipHidden,
      tooltipText,
      timeText,
      duration: document.querySelector('[data-video]').duration,
    }
  })()`)
  console.log('Scrub drag preview:', JSON.stringify(dragPreview))
  if (
    dragPreview.tooltipHidden ||
    !dragPreview.tooltipText ||
    dragPreview.timeText !== dragPreview.tooltipText
  ) {
    throw new Error(`Scrub tooltip/time mismatch during drag: ${JSON.stringify(dragPreview)}`)
  }

  await sleep(1600)
  const afterDrag = await evaluate(`({
    currentTime: document.querySelector('[data-video]').currentTime,
    duration: document.querySelector('[data-video]').duration,
    paused: document.querySelector('[data-video]').paused,
    framesBefore: Number(document.querySelector('[data-stat-frames]').textContent),
  })`)
  await sleep(1000)
  const afterDragFrames = await evaluate(
    `Number(document.querySelector('[data-stat-frames]').textContent)`,
  )
  console.log('After drag seek:', JSON.stringify({ ...afterDrag, afterDragFrames }))
  const expectedTarget = 0.45 * afterDrag.duration
  if (
    afterDrag.paused ||
    Math.abs(afterDrag.currentTime - expectedTarget) > 6 ||
    afterDragFrames <= afterDrag.framesBefore
  ) {
    throw new Error(
      `Drag seek verification failed: ${JSON.stringify({ ...afterDrag, afterDragFrames, expectedTarget })}`,
    )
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

  if (
    s2.targetLang !== 'en' ||
    s2.readyState < 2 ||
    s2.played < 4 ||
    s2.frames < 30 ||
    s2.ttsSec <= 0 ||
    errors.length > 0
  ) {
    throw new Error(
      `Preset switch assertion failed: errors=${JSON.stringify(errors)} s2=${JSON.stringify(s2)}`,
    )
  }

  const liveHistory = await evaluate(`({
    items: JSON.parse(localStorage.getItem('gemini-live-yt-history-v1') || '[]').map(x => x.videoId),
    badge: document.querySelector('[data-history-count]').textContent.trim(),
  })`)
  console.log('Live history after 2 plays:', JSON.stringify(liveHistory))
  if (
    liveHistory.items.length !== 2 ||
    liveHistory.items[0] !== 'KRk_QW2vnlo' ||
    liveHistory.items[1] !== 'oFK5wiVn1oI' ||
    liveHistory.badge !== '2/50'
  ) {
    throw new Error(`Expected 2 recent items in order, got ${JSON.stringify(liveHistory)}`)
  }

  await evaluate(`(() => {
    const base = Date.now()
    const items = Array.from({ length: 53 }, (_, i) => {
      let videoId = 'vid_' + String(i).padStart(7, '0')
      let title = 'Archived Session #' + (i + 1)
      let channel = 'Channel ' + ((i % 7) + 1)
      let lang = i % 3 === 0 ? 'zh' : 'en'
      if (i === 30) {
        videoId = 'Ea6ajW5hcCY'
        title = 'Demis Hassabis 专访：DeepMind 与 AGI 路线'
        channel = 'Wall Street Journal'
        lang = 'en'
      } else if (i === 40) {
        videoId = 'oFK5wiVn1oI'
        title = '黄仁勋参议院听证：参议员当面激烈质询（完整交锋）'
        channel = 'Forbes Breaking News'
        lang = 'en'
      }
      return {
        videoId,
        title,
        subtitle: '',
        channel,
        tag: 'YouTube 视频',
        thumbnailUrl: 'https://i.ytimg.com/vi/oFK5wiVn1oI/mqdefault.jpg',
        watchUrl: 'https://www.youtube.com/watch?v=' + videoId,
        lang,
        playedAt: base - i * 60000,
      }
    })
    localStorage.setItem('gemini-live-yt-history-v1', JSON.stringify(items))
  })()`)

  await send('Page.reload', { ignoreCache: true })
  for (let i = 0; i < 40; i++) {
    const ready = await evaluate(
      `document.querySelector('[data-conn]').textContent.trim() === '就绪' && document.querySelector('[data-history-count]').textContent.trim() === '50/50'`,
    )
    if (ready) break
    await sleep(250)
  }

  const cappedCount = await evaluate(
    `JSON.parse(localStorage.getItem('gemini-live-yt-history-v1') || '[]').length`,
  )
  if (cappedCount !== 50) throw new Error(`Expected localStorage cap at 50, got ${cappedCount}`)

  await evaluate(`document.querySelector('[data-action="toggle-history"]').click()`)
  await sleep(150)

  const popCheck = await evaluate(`(() => {
    const pop = document.querySelector('[data-history-popover]')
    const rect = pop.getBoundingClientRect()
    return {
      hidden: pop.hidden,
      rows: document.querySelectorAll('[data-history-id]').length,
      inBounds: rect.left >= 0 && rect.top >= 0 && rect.right <= window.innerWidth && rect.bottom <= window.innerHeight,
    }
  })()`)
  console.log('History popover check:', JSON.stringify(popCheck))
  if (popCheck.hidden || popCheck.rows !== 50 || !popCheck.inBounds) {
    throw new Error(`History popover assertion failed: ${JSON.stringify(popCheck)}`)
  }

  await evaluate(`document.querySelector('[data-history-id="Ea6ajW5hcCY"]').click()`)
  for (let i = 0; i < 30; i++) {
    const picked = await evaluate(
      `document.querySelector('[data-video-title]').textContent.includes('Demis') || document.querySelector('[data-video-title]').textContent.includes('DeepMind')`,
    )
    if (picked) break
    await sleep(250)
  }

  const afterPick = await evaluate(`(() => {
    const arr = JSON.parse(localStorage.getItem('gemini-live-yt-history-v1') || '[]')
    return {
      popHidden: document.querySelector('[data-history-popover]').hidden,
      title: document.querySelector('[data-video-title]').textContent,
      topId: arr[0]?.videoId,
      len: arr.length,
      uniqueLen: new Set(arr.map(x => x.videoId)).size,
    }
  })()`)
  console.log('After picking history video:', JSON.stringify(afterPick))
  if (
    !afterPick.popHidden ||
    afterPick.topId !== 'Ea6ajW5hcCY' ||
    afterPick.len !== 50 ||
    afterPick.uniqueLen !== 50
  ) {
    throw new Error(`History pick promotion failed: ${JSON.stringify(afterPick)}`)
  }

  await evaluate(`document.querySelector('[data-media-tab="history"]').click()`)
  await sleep(150)
  const stripCheck = await evaluate(`(() => {
    const strip = document.querySelector('[data-history-strip]')
    const studioH = Math.round(document.querySelector('.studio').getBoundingClientRect().height)
    return {
      stripHidden: strip.hidden,
      cards: document.querySelectorAll('[data-history-card-id]').length,
      studioH,
      winH: window.innerHeight,
    }
  })()`)
  console.log('History strip check:', JSON.stringify(stripCheck))
  if (
    stripCheck.stripHidden ||
    stripCheck.cards !== 50 ||
    Math.abs(stripCheck.studioH - stripCheck.winH) > 2
  ) {
    throw new Error(`History strip assertion failed: ${JSON.stringify(stripCheck)}`)
  }

  if (errors.length > 0) {
    throw new Error(`Console errors detected: ${JSON.stringify(errors)}`)
  }

  console.log('browser-check PASSED')
} finally {
  ws.close()
  chrome.kill()
}
