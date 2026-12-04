import './style.css'
import { el, renderView } from './view/ui.js'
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
  vm.loadYoutubeUrl(el.ytInput.value, { autoPlay: false })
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
