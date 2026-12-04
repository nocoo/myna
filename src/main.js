import './style.css'
import {
  el,
  positionHistoryPopover,
  positionShortcutsPopover,
  renderView,
  setHoverScrubRatio,
  setShortcutsOpen,
  setTelemetryOpen,
  setTheaterMode,
  updateScrubTooltip,
} from './view/ui.js'
import { TranslatorViewModel } from './viewmodel/translator-vm.js'

const vm = new TranslatorViewModel(el.video)

let theaterMode = false
let shortcutsOpen = false
let telemetryOpen = false

vm.subscribe((snap) => renderView(snap))

el.toggle.addEventListener('click', () => vm.toggle())
el.mini.addEventListener('click', () => vm.toggle())
el.heroPlay.addEventListener('click', () => vm.toggle())
el.stagePause.addEventListener('click', () => vm.toggle())
el.video.addEventListener('click', () => vm.toggle())
el.seekBack.addEventListener('click', () => vm.seekByOffset(-10))
el.seekFwd.addEventListener('click', () => vm.seekByOffset(10))
el.restart.addEventListener('click', () => vm.restart())

el.presetPicker.addEventListener('change', () => {
  if (el.presetPicker.value) vm.selectPreset(el.presetPicker.value)
})

el.presetStrip.addEventListener('click', (ev) => {
  const card = ev.target.closest('[data-preset-id]')
  if (card?.dataset.presetId) vm.selectPreset(card.dataset.presetId)
})

el.ytForm.addEventListener('submit', (ev) => {
  ev.preventDefault()
  vm.loadYoutubeUrl(el.ytInput.value, { autoPlay: false, recordHistory: true })
})

el.historyTrigger.addEventListener('click', (ev) => {
  ev.stopPropagation()
  if (shortcutsOpen) {
    shortcutsOpen = false
    setShortcutsOpen(false)
  }
  vm.toggleHistoryPopover()
})

el.theaterToggle?.addEventListener('click', () => {
  theaterMode = !theaterMode
  setTheaterMode(theaterMode)
})

el.shortcutsTrigger?.addEventListener('click', (ev) => {
  ev.stopPropagation()
  vm.closeHistoryPopover()
  shortcutsOpen = !shortcutsOpen
  setShortcutsOpen(shortcutsOpen)
})

el.telemetryToggle?.addEventListener('click', () => {
  telemetryOpen = !telemetryOpen
  setTelemetryOpen(telemetryOpen)
})

el.historyFilter.addEventListener('input', () => {
  vm.setHistoryFilter(el.historyFilter.value)
})

el.historyClear.addEventListener('click', () => {
  vm.clearHistory()
})

el.historyList.addEventListener('click', (ev) => {
  const removeBtn = ev.target.closest('[data-remove-history]')
  if (removeBtn?.dataset.removeHistory) {
    ev.stopPropagation()
    vm.removeHistoryItem(removeBtn.dataset.removeHistory)
    return
  }
  const pickBtn = ev.target.closest('[data-history-id]')
  if (pickBtn?.dataset.historyId) {
    vm.selectHistoryVideo(pickBtn.dataset.historyId)
  }
})

for (const btn of el.mediaTabBtns) {
  btn.addEventListener('click', () => vm.setMediaTab(btn.dataset.mediaTab))
}

el.historyStrip.addEventListener('click', (ev) => {
  const card = ev.target.closest('[data-history-card-id]')
  if (card?.dataset.historyCardId) vm.selectHistoryVideo(card.dataset.historyCardId)
})

document.addEventListener('click', (ev) => {
  if (!el.historyPopover.hidden) {
    if (!el.historyPopover.contains(ev.target) && !el.historyTrigger.contains(ev.target)) {
      vm.closeHistoryPopover()
    }
  }
  if (shortcutsOpen && el.shortcutsPopover && el.shortcutsTrigger) {
    if (!el.shortcutsPopover.contains(ev.target) && !el.shortcutsTrigger.contains(ev.target)) {
      shortcutsOpen = false
      setShortcutsOpen(false)
    }
  }
})

document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') {
    vm.closeHistoryPopover()
    if (shortcutsOpen) {
      shortcutsOpen = false
      setShortcutsOpen(false)
    }
    return
  }
  if (ev.target.closest('input, select, textarea, button, a, [data-progress-bar]')) return
  if (ev.code === 'Space') {
    ev.preventDefault()
    void vm.toggle()
  } else if (ev.key === 'ArrowLeft') {
    ev.preventDefault()
    void vm.seekByOffset(-5)
  } else if (ev.key === 'ArrowRight') {
    ev.preventDefault()
    void vm.seekByOffset(5)
  } else if (ev.key === '/') {
    ev.preventDefault()
    el.ytInput.focus()
    el.ytInput.select()
  } else if (ev.key === 't' || ev.key === 'T') {
    ev.preventDefault()
    theaterMode = !theaterMode
    setTheaterMode(theaterMode)
  } else if (ev.key === '?') {
    ev.preventDefault()
    vm.closeHistoryPopover()
    shortcutsOpen = !shortcutsOpen
    setShortcutsOpen(shortcutsOpen)
  } else if (ev.key === 'm' || ev.key === 'M') {
    ev.preventDefault()
    const modes = ['duck', 'translated', 'balanced']
    const cur = vm.snapshot().mixMode
    const next = modes[(modes.indexOf(cur) + 1) % modes.length]
    vm.setMixMode(next)
  }
})

window.addEventListener('resize', () => {
  if (!el.historyPopover.hidden) positionHistoryPopover()
  if (shortcutsOpen) positionShortcutsPopover()
})

el.targetLang.addEventListener('change', () => vm.setTargetLanguage(el.targetLang.value))

el.channelPad.addEventListener('click', (ev) => {
  const key = ev.target.closest('[data-lang-code]')
  if (key) void vm.setTargetLanguage(key.dataset.langCode)
})

el.channelPad.addEventListener('keydown', (ev) => {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[ev.key]
  if (!step) return
  ev.preventDefault()
  const keys = [...el.channelPad.querySelectorAll('[data-lang-code]')]
  const cur = keys.findIndex((k) => k.getAttribute('aria-checked') === 'true')
  const next = keys[(cur + step + keys.length) % keys.length]
  next.focus()
  void vm.setTargetLanguage(next.dataset.langCode)
})
el.modelPicker.addEventListener('change', () => vm.setModel(el.modelPicker.value))

for (const btn of el.mixButtons) {
  btn.addEventListener('click', () => vm.setMixMode(btn.dataset.mode))
}

for (const btn of el.rateButtons) {
  btn.addEventListener('click', () => vm.setRate(Number(btn.dataset.rateVal)))
}

el.sourceVol.addEventListener('input', () => vm.setSourceVolume(Number(el.sourceVol.value) / 100))
el.translatedVol.addEventListener('input', () =>
  vm.setTranslatedVolume(Number(el.translatedVol.value) / 100),
)

function ratioFromPointer(ev) {
  const rect = el.progressBar.getBoundingClientRect()
  if (!rect.width) return 0
  return Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width))
}

let activePointerId = null

el.progressBar.addEventListener('pointerdown', (ev) => {
  if (ev.button !== 0 && ev.pointerType === 'mouse') return
  const snap = vm.snapshot()
  if (!snap.duration) return
  ev.preventDefault()
  activePointerId = ev.pointerId
  try {
    el.progressBar.setPointerCapture(ev.pointerId)
  } catch {
    // Ignore when triggered by synthetic PointerEvent without active hardware pointer
  }
  const r = ratioFromPointer(ev)
  vm.beginScrub(r)
  updateScrubTooltip(r, snap.duration, true)
})

const handlePointerMove = (ev) => {
  const snap = vm.snapshot()
  if (!snap.duration) return
  const r = ratioFromPointer(ev)
  if (ev.pointerId === activePointerId) {
    vm.updateScrub(r)
    updateScrubTooltip(r, snap.duration, true)
  } else if (activePointerId === null && el.progressBar.contains(ev.target)) {
    setHoverScrubRatio(r)
    updateScrubTooltip(r, snap.duration, true)
  }
}

const handlePointerEnd = (ev) => {
  if (ev.pointerId !== activePointerId) return
  const pid = activePointerId
  activePointerId = null
  try {
    if (el.progressBar.hasPointerCapture?.(pid)) {
      el.progressBar.releasePointerCapture(pid)
    }
  } catch {
    // Ignore capture release errors
  }
  const r = ratioFromPointer(ev)
  const rect = el.progressBar.getBoundingClientRect()
  const inside =
    ev.clientX >= rect.left &&
    ev.clientX <= rect.right &&
    ev.clientY >= rect.top &&
    ev.clientY <= rect.bottom
  if (!inside) setHoverScrubRatio(null)
  updateScrubTooltip(r, vm.snapshot().duration, inside)
  void vm.endScrub(r)
}

el.progressBar.addEventListener('pointermove', handlePointerMove)
window.addEventListener('pointermove', (ev) => {
  if (activePointerId !== null) handlePointerMove(ev)
})
el.progressBar.addEventListener('pointerup', handlePointerEnd)
el.progressBar.addEventListener('pointercancel', handlePointerEnd)
window.addEventListener('pointerup', handlePointerEnd)
window.addEventListener('pointercancel', handlePointerEnd)

el.progressBar.addEventListener('pointerleave', () => {
  if (activePointerId !== null) return
  setHoverScrubRatio(null)
  updateScrubTooltip(null, 0, false)
})

el.progressBar.addEventListener('keydown', (ev) => {
  if (ev.key === 'ArrowLeft') {
    ev.preventDefault()
    void vm.seekByOffset(-5)
  } else if (ev.key === 'ArrowRight') {
    ev.preventDefault()
    void vm.seekByOffset(5)
  } else if (ev.key === 'Home') {
    ev.preventDefault()
    void vm.seekByRatio(0)
  } else if (ev.key === 'End') {
    ev.preventDefault()
    void vm.seekByRatio(1)
  }
})

vm.boot()
