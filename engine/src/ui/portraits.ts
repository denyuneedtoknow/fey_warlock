import dionys from '../../../assets/runtime/portraits/dionys.webp'
import shyp from '../../../assets/runtime/portraits/shyp.webp'
import archer from '../../../assets/runtime/portraits/archer.webp'
import assassin from '../../../assets/runtime/portraits/cautious_fighter.webp'
import thug from '../../../assets/runtime/portraits/thug.webp'
import thugOrc from '../../../assets/runtime/portraits/thug_orc.png'
import assassinDwarf from '../../../assets/runtime/portraits/assassin_dwarf.png'
import archerElf from '../../../assets/runtime/portraits/archer_elf.png'
import { enemyPortraits } from '../content/portraitIds'

// Панелі показують повне зображення. На полі наближаємо його відносно вказаної точки.
export const paintedPortraits = new Map([
  ['dionys', { src: dionys, zoom: 1.25, anchorX: 0.54, anchorY: 0.2 }],
  ['shyp', { src: shyp, zoom: 1.1, anchorX: 1, anchorY: 0 }],
  ['archer', { src: archer, zoom: 1.15, anchorX: 0.83, anchorY: 0.06 }],
  ['cautious_fighter', { src: assassin, zoom: 1.35, anchorX: 0.91, anchorY: 0.21 }],
  ['thug', { src: thug, zoom: 1.15, anchorX: 0.68, anchorY: 0 }],
  ['thug_orc', { src: thugOrc, zoom: 1.15, anchorX: 0.5, anchorY: 0.2 }],
  ['assassin_dwarf', { src: assassinDwarf, zoom: 1.15, anchorX: 0.5, anchorY: 0.2 }],
  ['archer_elf', { src: archerElf, zoom: 1.15, anchorX: 0.5, anchorY: 0.2 }],
])

const portraitLabels: Record<string, string> = {
  thug: 'Головоріз', thug_orc: 'Орк',
  cautious_fighter: 'Вбивця', assassin_dwarf: 'Гном',
  archer: 'Стрілець', archer_elf: 'Ельфійка',
}

export function portraitOptions(profileId: string) {
  return (enemyPortraits[profileId] ?? []).map((id) => ({
    id, src: paintedPortraits.get(id)!.src, label: portraitLabels[id],
  }))
}
