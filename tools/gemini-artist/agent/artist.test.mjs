import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, rmSync, readdirSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PNG } from 'pngjs'
import { plan, generate, execute } from './run.mjs'
import { cutCampfire } from './campfire.mjs'
import catalog from '../../../assets/source/environments/port/catalog.json' with { type: 'json' }
import slices from '../../../assets/source/environments/port/slices.json' with { type: 'json' }

const asset = (path) => readFileSync(new URL('../../../assets/' + path, import.meta.url))
const atlas = asset('source/environments/port/atlas.png')
const reply = (bytes) =>
  Response.json({
    steps: [
      {
        type: 'model_output',
        content: [{ type: 'image', mime_type: 'image/png', data: bytes.toString('base64') }],
      },
    ],
    usage: { total_tokens: 1 },
  })

test('MCP звіряє зразок і опис перед API, зберігає нові PNG та JSON без ключа', async (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'fey-artist-')))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const job = plan('campfire', { ref: 'fence' })
  const key = t.mock.fn(() => 'fake-test-key')
  const send = t.mock.fn(async () => reply(atlas))
  const { digest } = await execute(job, { json: true }, key, send, dir)
  const options = { json: true, send: true, digest }
  for (const change of [{ ref: 'bollard' }, { text: 'New brief' }]) {
    await assert.rejects(execute({ ...job, ...change }, options, key, send, dir), /змінився/)
  }
  assert.equal(key.mock.callCount(), 0)
  assert.equal(send.mock.callCount(), 0)
  assert.deepEqual(readdirSync(dir), [])
  await execute(job, options, key, send, dir)
  const files = readdirSync(dir)
  assert.equal(send.mock.callCount(), 1)
  assert.equal(files.length, 2)
  const meta = readFileSync(
    join(
      dir,
      files.find((f) => f.endsWith('.json')),
    ),
    'utf8',
  )
  assert.equal(JSON.parse(meta).usage.total_tokens, 1)
  assert.ok(!meta.includes('fake-test-key'))
  assert.ok(
    readFileSync(
      join(
        dir,
        files.find((f) => f.endsWith('.png')),
      ),
    ).equals(atlas),
  )
})

test('Усі дев’ять PNG збігаються з координатами на вихідному аркуші', () => {
  const image = PNG.sync.read(atlas)
  assert.equal(Object.keys(slices).length, 9)
  assert.deepEqual([...Object.keys(slices), 'campfire'].sort(), Object.keys(catalog).sort())
  for (const id of Object.keys(slices)) {
    const [x, y, width, height] = slices[id]
    const png = PNG.sync.read(asset('runtime/environments/port/' + id + '.png'))
    assert.deepEqual([png.width, png.height], [width, height])
    const cut = new PNG({ width, height })
    PNG.bitblt(image, cut, x, y, width, height, 0, 0)
    assert.ok(png.data.equals(cut.data), id)
    assert.ok(
      png.data.some((v, i) => i % 4 === 3 && v === 0),
      id,
    )
    assert.ok(
      png.data.some((v, i) => i % 4 === 3 && v === 255),
      id,
    )
    const job = plan(id)
    assert.equal(job.span, id === 'overturned_boat' ? 2 : 1)
    if (id === 'oak' || id === 'coastal_pine') assert.ok(job.width >= 100 && job.width <= 120)
    else if (id === 'bramble' || id === 'sea_buckthorn') assert.ok(job.width >= 70 && job.width <= 80)
    else assert.ok(job.width > 0 && job.width <= 70 * job.span)
  }
})
test('вогнище має нерухому основу і три різні прозорі кадри полум’я з аркуша Gemini', () => {
  const parts = cutCampfire(asset('source/environments/port/campfire.png'))
  for (const [id, part] of Object.entries(parts)) {
    const png = PNG.sync.read(asset('runtime/environments/port/' + id + '.png'))
    assert.deepEqual([png.width, png.height], [part.width, part.height])
    assert.ok(png.data.equals(part.data))
  }
  const frames = new Set()
  for (let i = 0; i < 3; i++) {
    const frame = new PNG({ width: 280, height: 408 })
    PNG.bitblt(parts.campfire_flames, frame, i * 280, 0, 280, 408, 0, 0)
    const alpha = frame.data.filter((_, j) => j % 4 === 3)
    assert.ok(alpha.includes(0) && alpha.includes(255))
    frames.add(alpha.toString('base64'))
  }
  assert.equal(frames.size, 3)
  assert.equal(plan('campfire').span, 1)
})
test('Порт у редакторі містить приклад кожного спрайта художника', () => {
  const port = JSON.parse(readFileSync(new URL('../../../content/encounters/port.json', import.meta.url)))
  const ids = new Set(port.map.objects.map((o) => o.id))
  for (const id of Object.keys(catalog)) assert.ok(ids.has(id), id)
})
test('Власне завдання з обмеженим вибором зразків', () => {
  assert.equal(plan('pier', { brief: 'Wooden pier', hexes: '2' }).width, 130)
  for (const args of [
    [undefined, { brief: 'test' }],
    ['../bad'],
    ['unknown'],
    ['oak', { ref: '../secret' }],
    ['oak', { hexes: '3' }],
    ['oak', { brief: 'api_key=1234' }],
  ])
    assert.throws(() => plan(...args))
})
test('Запит містить лише обраний зразок і завдання, ключ окремо', async () => {
  const job = plan('overturned_boat', { ref: 'fence' })
  const result = await generate(job, 'test-key', async (url, init) => {
    assert.equal(new URL(url).hostname, 'generativelanguage.googleapis.com')
    assert.ok(!init.body.includes('test-key'))
    assert.equal(init.headers['x-goog-api-key'], 'test-key')
    const body = JSON.parse(init.body)
    assert.equal(body.store, false)
    assert.equal(body.response_format.background, 'transparent')
    assert.equal(body.input.length, 2)
    assert.equal(body.input[0].data, asset('runtime/environments/port/fence.png').toString('base64'))
    assert.equal(body.input[1].text, job.text)
    return reply(atlas)
  })
  assert.ok(result.bytes.equals(atlas))
  assert.equal(result.usage.total_tokens, 1)
})
test('Без ключа немає запиту, після відмови немає повторів', async () => {
  let calls = 0
  const send = async () => {
    calls++
    return new Response(null, { status: 402 })
  }
  await assert.rejects(generate(plan('oak'), '', send), /GEMINI_API_KEY/)
  assert.equal(calls, 0)
  await assert.rejects(generate(plan('oak'), 'test-key', send), /402/)
  assert.equal(calls, 1)
})
test('Відхиляє порожнє і непрозоре зображення', async () => {
  for (const value of [0, 255]) {
    const image = new PNG({ width: 32, height: 32 })
    image.data.fill(value)
    await assert.rejects(
      generate(plan('oak'), 'test-key', async () => reply(PNG.sync.write(image))),
      /прозорості/,
    )
  }
})
