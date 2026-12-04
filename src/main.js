import './style.css'
import { el, renderView } from './view/ui.js'
import { TranslatorViewModel } from './viewmodel/translator-vm.js'

const vm = new TranslatorViewModel()

vm.subscribe((snap) => renderView(snap))

el.toggle.addEventListener('click', () => vm.toggle())
el.mini.addEventListener('click', () => vm.toggle())
el.restart.addEventListener('click', () => vm.restart())

el.samplePicker.addEventListener('change', () => vm.selectSample(el.samplePicker.value))
el.targetLang.addEventListener('change', () => vm.setTargetLanguage(el.targetLang.value))
el.modelPicker.addEventListener('change', () => vm.setModel(el.modelPicker.value))

el.uploadBtn.addEventListener('click', () => el.fileInput.click())
el.fileInput.addEventListener('change', async () => {
  const file = el.fileInput.files?.[0]
  if (file) await vm.loadLocalFile(file)
  el.fileInput.value = ''
})

for (const btn of el.mixButtons) {
  btn.addEventListener('click', () => vm.setMixMode(btn.dataset.mode))
}

el.sourceVol.addEventListener('input', () => vm.setSourceVolume(Number(el.sourceVol.value) / 100))
el.translatedVol.addEventListener('input', () =>
  vm.setTranslatedVolume(Number(el.translatedVol.value) / 100),
)
el.rate.addEventListener('input', () => vm.setRate(Number(el.rate.value)))

el.wave.addEventListener('click', (ev) => {
  const rect = el.wave.getBoundingClientRect()
  if (!rect.width) return
  vm.seekByRatio((ev.clientX - rect.left) / rect.width)
})

window.addEventListener('resize', () => renderView(vm.snapshot()))

vm.boot()
