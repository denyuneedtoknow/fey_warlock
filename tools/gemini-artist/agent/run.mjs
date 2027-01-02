import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
import { parseArgs } from 'node:util'
import { join, relative } from 'node:path'
import { apiKey, checkSecrets } from '../../gemini.mjs'
import { fileURLToPath } from 'node:url'
import subjects from '../../../assets/source/environments/port/catalog.json' with { type: 'json' }
import terrain from '../../../content/terrain/catalog.json' with { type: 'json' }

const catalog = Object.fromEntries(
  Object.entries(subjects).map(([id, subject]) => {
    const { name, hexes = 1, sprite } = terrain.objects[id]
    return [id, { name, hexes, width: sprite.width, subject }]
  }),
)

const root = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)))
const runtime = join(root, 'assets/runtime/environments/port')
const drafts = join(root, 'assets/source/environments/port/drafts')
const model = 'gemini-nano-banana-3'

export function plan(id, { brief, ref, hexes } = {}) {
  if (typeof id !== 'string' || !/^[a-z][a-z0-9_]{0,47}$/.test(id))
    throw Error('Потрібен ідентифікатор об’єкта.')
  const prop = Object.hasOwn(catalog, id) ? catalog[id] : undefined
  if (!prop && !brief?.trim()) throw Error('Для нового об’єкта додай --brief англійською.')
  if (ref !== undefined && (typeof ref !== 'string' || !Object.hasOwn(catalog, ref)))
    throw Error('Невідомий зразок. Вибери назву з --list.')
  if (hexes !== undefined && !['1', '2'].includes(hexes)) throw Error('Вкажи --hexes 1 або 2.')
  const span = Number(hexes ?? prop?.hexes ?? 1)
  const width = prop?.hexes === span ? prop.width : span === 2 ? 130 : 62
  const rolePath = join(root, 'agents/external/artist.md')
  if (realpathSync(rolePath) !== rolePath) throw Error('Недоступна інструкція художника.')
  const role = readFileSync(rolePath, 'utf8').trim()
  const text = [
    role,
    prop?.subject,
    brief?.trim(),
    'Footprint: ' + span + ' hex(es) in a horizontal row. Display width: ' + width + ' px.',
  ]
    .filter(Boolean)
    .join('\n\n')
  if (
    text.length > 4000 ||
    /AIza[\w-]{30,}|(?:api[_-]?key|password|secret)\s*[:=]|-----BEGIN .*PRIVATE KEY-----/i.test(text)
  )
    throw Error('Перевір довжину завдання та відсутність секретів.')
  checkSecrets([text])
  return { id, model, ref, text, span, width }
}

async function prepareRequest(job) {
  const { PNG } = await import('pngjs')
  const input = []
  if (job.ref) {
    const path = join(runtime, job.ref + '.png')
    if (!Object.hasOwn(catalog, job.ref) || realpathSync(path) !== path) throw Error('Недоступний зразок.')
    const png = readFileSync(path)
    PNG.sync.read(png)
    input.push({ type: 'image', mime_type: 'image/png', data: png.toString('base64') })
  }
  input.push({ type: 'text', text: job.text })
  const body = JSON.stringify({
    model,
    input,
    store: false,
    response_format: {
      type: 'image',
      background: 'transparent',
      mime_type: 'image/png',
      aspect_ratio: '1:1',
      image_size: '1K',
    },
  })
  return { PNG, body }
}

export async function generate(job, key, send = fetch) {
  return generatePNG(await prepareRequest(job), key, send)
}

async function generatePNG({ PNG, body }, key, send = fetch) {
  if (!key?.trim()) throw Error('Бракує GEMINI_API_KEY.')
  if (body.includes(key)) throw Error('Ключ у тексті завдання.')
  const response = await send('https://generativelanguage.googleapis.com/v1beta/interactions', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(300000),
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key, 'Api-Revision': '2026-05-20' },
    body,
  }).catch(() => {
    throw Error('Запит перервано. Перевір білінг перед повтором.')
  })
  if (!response.ok) throw Error('Gemini API · HTTP ' + response.status + '. Автоматичного повтору немає.')
  const data = await response.json().catch(() => null)
  const image = data?.steps
    ?.filter((s) => s.type === 'model_output')
    .flatMap((s) => s.content ?? [])
    .find((p) => p.type === 'image')
  if (!image?.data || (image.mime_type && image.mime_type !== 'image/png'))
    throw Error('Gemini не повернув PNG.')
  const bytes = Buffer.from(image.data, 'base64')
  const png = PNG.sync.read(bytes)
  if (png.width !== png.height || !png.alpha) throw Error('Очікував квадратний PNG з альфа-каналом.')
  let clear = 0,
    solid = 0
  for (let i = 3; i < png.data.length; i += 4) {
    if (png.data[i] === 0) clear++
    if (png.data[i] > 200) solid++
  }
  const area = png.width * png.height
  if (clear < area * 0.05 || solid < area * 0.01)
    throw Error('Перевірка прозорості або заповнення не пройдена.')
  return { bytes, usage: data.usage }
}

// Контрольна сума охоплює також фактичний PNG зразка.
export async function execute(job, { send, digest, json }, key = apiKey, transport, directory = drafts) {
  const request = await prepareRequest(job)
  const hash = createHash('sha256').update(job.id).update(request.body).digest('hex')
  if (!send) return { ...job, digest: hash }
  if (json && digest !== hash) throw Error('Опис або зразок змінився. Повтори перегляд.')
  if (realpathSync(join(directory, '..')) !== join(directory, '..')) throw Error('Недоступна папка ескізів.')
  mkdirSync(directory, { recursive: true })
  if (realpathSync(directory) !== directory) throw Error('Недоступна папка ескізів.')
  const file = join(directory, job.id + '-' + randomUUID())
  const { bytes, usage } = await generatePNG(request, key(), transport)
  writeFileSync(file + '.png', bytes, { flag: 'wx' })
  writeFileSync(file + '.json', JSON.stringify({ ...job, usage }, null, 2) + '\n', { flag: 'wx' })
  return { png: relative(root, file + '.png'), metadata: relative(root, file + '.json'), usage }
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      list: { type: 'boolean' },
      send: { type: 'boolean' },
      brief: { type: 'string' },
      ref: { type: 'string' },
      hexes: { type: 'string' },
      help: { type: 'boolean' },
      json: { type: 'boolean' },
      digest: { type: 'string' },
    },
  })
  if (values.list) {
    for (const [id, prop] of Object.entries(catalog))
      console.log(id, '·', prop.name, '·', prop.hexes + ' × 1')
    return
  }
  if (values.help || (!positionals.length && !values.send)) {
    console.log(
      './artist.sh --list\n./artist.sh <id> [--brief "English description"] [--ref <id>] [--hexes 1|2] [--send]',
    )
    return
  }
  if (positionals.length !== 1) throw Error('Вкажи один об’єкт.')
  const job = plan(positionals[0], values)
  if (values.json) return console.log(JSON.stringify(await execute(job, values)))
  console.log(job.model, '· 1K PNG · зразок', job.ref ?? 'відсутній', '\n' + job.text)
  if (!values.send) return console.log('Локальний перегляд. Для одного платного запиту додай --send.')
  const { png } = await execute(job, values)
  console.log('Новий ескіз · ' + png)
}
if (import.meta.main)
  main().catch((e) => {
    console.error('Художник · ' + e.message)
    process.exitCode = 2
  })
