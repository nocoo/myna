import './style.css'
import { el, positionHistoryPopover, renderView } from './view/ui.js'
import { TranslatorViewModel } from './viewmodel/translator-vm.js'

const vm = new TranslatorViewModel(el.video)

vm.subscribe((snap) => renderView(snap))

el.toggle.addEventListener('click', () => vm.toggle())
el.mini.addEventListener('click', () => vm.toggle())
el.heroPlay.addEventListener('click', () => vm.toggle())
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
  vm.toggleHistoryPopover()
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
  if (el.historyPopover.hidden) return
  if (el.historyPopover.contains(ev.target) || el.historyTrigger.contains(ev.target)) return
  vm.closeHistoryPopover()
})

document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') vm.closeHistoryPopover()
})

window.addEventListener('resize', () => {
  if (!el.historyPopover.hidden) positionHistoryPopover()
})

el.targetLang.addEventListener('change', () => vm.setTargetLanguage(el.targetLang.value))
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

el.progressBar.addEventListener('click', (ev) => {
  const rect = el.progressBar.getBoundingClientRect()
  if (!rect.width) return
  vm.seekByRatio((ev.clientX - rect.left) / rect.width)
})

vm.boot()
