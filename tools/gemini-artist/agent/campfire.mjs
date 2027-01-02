import { readFileSync, writeFileSync } from 'node:fs'
import { PNG } from 'pngjs'

// Нижні краї трьох язиків полум’я мають збігатися над полінами.
export function cutCampfire(bytes) {
  const atlas = PNG.sync.read(bytes)
  if (atlas.width !== 1024 || atlas.height !== 1024) throw Error('Для цього аркуша потрібні інші координати.')
  const base = new PNG({ width: 440, height: 280 })
  PNG.bitblt(atlas, base, 36, 176, 440, 280, 0, 0)
  const frames = [
    [626, 34],
    [111, 547],
    [628, 548],
  ]
  const flames = new PNG({ width: 280 * frames.length, height: 408 })
  frames.forEach(([x, y], i) => PNG.bitblt(atlas, flames, x, y, 280, 408, i * 280, 0))
  return { campfire: base, campfire_flames: flames }
}

if (import.meta.main) {
  const assets = new URL('../../../assets/', import.meta.url)
  const parts = cutCampfire(readFileSync(new URL('source/environments/port/campfire.png', assets)))
  for (const [id, png] of Object.entries(parts))
    writeFileSync(new URL('runtime/environments/port/' + id + '.png', assets), PNG.sync.write(png))
}
