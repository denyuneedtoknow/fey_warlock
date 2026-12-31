import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const require = createRequire(new URL('../../engine/package.json', import.meta.url))
const { build } = require('vite')

const page = new URL('./index.html', import.meta.url)
const assets = new URL('../../assets/', import.meta.url)
const images = ['stone_house', 'wooden_shed'].flatMap((folder) => {
  const slices = JSON.parse(
    readFileSync(new URL(`source/environments/${folder}/slices.json`, assets), 'utf8'),
  )
  return Object.entries(slices).map(([key, [, , width, height]]) => {
    const png = readFileSync(new URL(`runtime/environments/${folder}/${key}.png`, assets))
    if (png.readUInt32BE(16) !== width || png.readUInt32BE(20) !== height) {
      throw new Error(`Розмір ${key}.png не відповідає slices.json`)
    }
    return `  <img id="part-${key}" alt="" src="data:image/png;base64,${png.toString('base64')}">`
  })
})

// Для геометрії поля потрібен тільки Vector2 із Phaser.
const phaser = new URL('../../engine/node_modules/phaser/', import.meta.url)
const license = readFileSync(new URL('LICENSE.md', phaser), 'utf8')
const bundle = await build({
  configFile: false,
  root: fileURLToPath(new URL('../../engine/', import.meta.url)),
  plugins: [
    {
      name: 'preview-geometry',
      resolveId(id) {
        if (id === 'phaser') return '\0preview-geometry'
      },
      load(id) {
        if (id === '\0preview-geometry') {
          const vector = fileURLToPath(new URL('src/math/Vector2.js', phaser))
          return `import Vector2 from ${JSON.stringify(vector)}; export const Math = { Vector2 }`
        }
      },
    },
  ],
  build: {
    write: false,
    lib: { entry: fileURLToPath(new URL('./map.js', import.meta.url)), formats: ['iife'], name: 'Preview' },
  },
})
const [script] = bundle[0].output
const html = readFileSync(new URL('./template.html', import.meta.url), 'utf8')
writeFileSync(
  page,
  html
    .replace('<!-- images -->', () => images.join('\n'))
    .replace(
      '/* map-script */',
      () => `/*! ${license} */\n${script.code.replaceAll('</script', '<\\/script')}`,
    ),
)
