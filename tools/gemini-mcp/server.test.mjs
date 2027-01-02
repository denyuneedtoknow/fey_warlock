import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openLedger, totals } from '../gemini.mjs'
import { snapshot } from './changes.mjs'
import { draft } from './notes.mjs'
import { jobRunner } from './jobs.mjs'

function fixture(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'fey-notes-')))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const git = (...args) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Test',
        '-c',
        'user.email=test@example.invalid',
        '-c',
        'commit.gpgsign=false',
        '-c',
        'core.hooksPath=/dev/null',
        ...args,
      ],
      { cwd: dir },
    )
  const write = (name, text) => writeFileSync(join(dir, name), text)
  for (const path of ['engine/src', 'content', 'agents/external', '.codex'])
    mkdirSync(join(dir, path), { recursive: true })
  git('init', '-q')
  write('agents/PROJECT_CONTEXT.md', 'Game context')
  write('agents/external/release_notes.md', 'Draft notes')
  write('engine/src/game.ts', 'old')
  git('add', '.')
  git('commit', '-qm', 'start')
  git('tag', 'v.0.2')
  write('engine/src/game.ts', 'committed')
  write('content/map.json', '{}')
  write('.env', 'test-only')
  write('.codex/config.toml', 'private')
  symlinkSync('../../.env', join(dir, 'engine/src/link.ts'))
  git('add', '.')
  git('commit', '-qm', 'changes')
  write('engine/src/game.ts', 'staged')
  git('add', 'engine/src/game.ts')
  write('engine/src/new.ts', 'new file')
  write('content/map.json', '{"edit":true}')
  return { dir, write, git }
}

test('Зріз комітів не захоплює індекс, робочу копію, .env, конфігурацію чи посилання', (t) => {
  const { dir, write } = fixture(t)
  const args = { since: 'v.0.2' }
  const data = snapshot(args, dir)
  assert.deepEqual(
    data.files.map((f) => f.path),
    ['content/map.json', 'engine/src/game.ts'],
  )
  assert.match(data.files[1].diff, /\+committed/)
  const local = snapshot({ ...args, workspace: true }, dir)
  assert.match(local.files[0].diff, /edit/)
  assert.match(local.files[1].diff, /staged/)
  assert.match(local.files[2].diff, /new file/)
  write('engine/src/new.ts', 'changed')
  assert.notEqual(snapshot({ ...args, workspace: true }, dir).digest, local.digest)
  assert.equal(snapshot(args, dir).digest, data.digest)
})

test('Некоректні посилання Git, секрети та нові симлінки відсікаються до надсилання', (t) => {
  const { dir, write } = fixture(t)
  for (const since of ['--help', '../private', 'HEAD:foo', 'HEAD;echo', 'HEAD..ref', null])
    assert.throws(() => snapshot({ since }, dir), /гілку/)
  const args = { since: 'HEAD', workspace: true }
  write('engine/src/new.ts', 'const apiKey = "test-secret-1234"')
  assert.throws(() => snapshot(args, dir), /секрет/)
  write('engine/src/new.ts', 'safe')
  symlinkSync('../../.env', join(dir, 'engine/src/unsafe.ts'))
  assert.throws(() => snapshot(args, dir), /посилання/)
})

const key = 'fake-test-credential'
const reply = (parts) =>
  Response.json({
    usageMetadata: { promptTokenCount: 100, totalTokenCount: 150 },
    candidates: [{ finishReason: 'STOP', content: { role: 'model', parts } }],
  })
const select = (ids) => ({
  thoughtSignature: 'opaque',
  functionCall: { id: 'call-1', name: 'read_diffs', args: { ids } },
})

test('Два запити зберігають підпис, передають лише вибрані зміни та враховують витрати', async (t) => {
  const { dir } = fixture(t)
  const data = snapshot({ since: 'v.0.2' }, dir)
  const db = openLedger(':memory:')
  t.after(() => db.close())
  const send = t.mock.fn(async (url, init) => {
    const body = JSON.parse(init.body)
    assert.ok(!init.body.includes(key))
    assert.ok(!init.body.includes('test-only'))
    if (body.contents.length === 1) {
      assert.doesNotMatch(init.body, /committed/)
      return reply([select([1])])
    }
    assert.deepEqual(body.contents[1].parts, [select([1])])
    const response = body.contents[2].parts[0].functionResponse
    assert.equal(response.id, 'call-1')
    assert.equal(response.response.files.length, 1)
    assert.match(response.response.files[0].diff, /\+committed/)
    return reply([{ text: 'Додано' }])
  })
  const result = await draft(data, db, key, send)
  assert.deepEqual(result.sources, ['engine/src/game.ts'])
  assert.equal(result.text, 'Додано')
  assert.equal(send.mock.callCount(), 2)
  assert.equal(totals(db).micro, 310)
})

test('До вибору моделі видно і змінену тривалість, і незмінений радіус із профілю', async (t) => {
  const { dir, write, git } = fixture(t)
  mkdirSync(join(dir, 'content/heroes'))
  const profile = (turns) =>
    JSON.stringify({ enemyPhases: turns, fields: [1, 2, 3, 4], radiusHexes: 2 }, null, 2)
  write('content/heroes/dionys.json', profile(2))
  git('add', 'content/heroes/dionys.json')
  git('commit', '-qm', 'profile')
  write('content/heroes/dionys.json', profile(3))
  const data = snapshot({ since: 'HEAD', workspace: true }, dir)
  const db = openLedger(':memory:')
  t.after(() => db.close())
  const result = await draft(data, db, key, async (url, init) => {
    const body = JSON.parse(init.body)
    const { profiles } = JSON.parse(body.contents[0].parts[0].text)
    assert.match(profiles[0].diff, /\+\s*"enemyPhases": 3/)
    assert.match(profiles[0].diff, /"radiusHexes": 2/)
    return reply(body.contents.length === 1 ? [select([0])] : [{ text: 'Чернетка' }])
  })
  assert.ok(result.sources.includes('content/heroes/dionys.json'))
})

test('Запит довільного шляху не запускає другого виклику, вичерпаний бюджет блокує перший', async (t) => {
  const { dir } = fixture(t)
  const db = openLedger(':memory:')
  t.after(() => db.close())
  const data = snapshot({ since: 'v.0.2' }, dir)
  const send = t.mock.fn(async () => reply([select(['../../.env'])]))
  await assert.rejects(draft(data, db, key, send), /недоступні/)
  db.exec('INSERT INTO calls(micro) VALUES(1000000)')
  await assert.rejects(draft(data, db, key, send), /бюджет/)
  assert.equal(send.mock.callCount(), 1)
})

test('MCP stdio відповідає на initialize і tools/list, не приймає зайвих аргументів і хибного digest', () => {
  const requests = [
    { id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
    { method: 'notifications/initialized' },
    { id: 2, method: 'tools/list' },
    {
      id: 3,
      method: 'tools/call',
      params: { name: 'preview_changes', arguments: { since: 'HEAD', path: '.env' } },
    },
    {
      id: 4,
      method: 'tools/call',
      params: { name: 'release_notes', arguments: { since: 'HEAD', digest: 'wrong' } },
    },
  ]
  const input = requests.map((r) => JSON.stringify({ jsonrpc: '2.0', ...r })).join('\n') + '\n'
  const output = execFileSync(process.execPath, ['server.mjs'], {
    cwd: import.meta.dirname,
    input,
    encoding: 'utf8',
  })
  const results = output
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line).result)
  assert.equal(results.length, 4)
  assert.equal(results[0].protocolVersion, '2025-06-18')
  assert.deepEqual(
    results[1].tools.map((t) => t.name),
    ['preview_changes', 'release_notes', 'qa_review', 'artist_generate'],
  )
  assert.ok(results[2].isError && results[3].isError)
})

test('QA зберігає переглянутий звіт у пам’яті, надсилає один раз без повторного Vitest', async (t) => {
  const send = t.mock.fn(async (scope, request) => JSON.parse(request.text))
  const run = jobRunner(send)
  const preview = await run('qa_review', { scope: 'integration/dagger', reportOnly: true })
  assert.ok(preview.previewOnly && preview.total > 0)
  assert.deepEqual(preview.sources, ['agents/external/qa.md'])
  assert.equal(send.mock.callCount(), 0)
  const submit = { send: true, digest: preview.digest }
  await assert.rejects(run('qa_review', { ...submit, scope: 'ui' }), /перегляд/)
  await assert.rejects(run('artist_generate', submit), /перегляд/)
  const payload = await run('qa_review', submit)
  assert.equal(payload.report.tests.length, preview.total)
  assert.deepEqual(payload.files, [])
  await assert.rejects(run('qa_review', submit), /перегляд/)
  assert.equal(send.mock.callCount(), 1)
})

test('Через Gemini MCP не можна підготувати чи надіслати журнал бою', async (t) => {
  const send = t.mock.fn()
  const run = jobRunner(send, send)
  const log = 'Fey Warlock QA v1'
  await assert.rejects(run('qa_battle', { log }), /Невідомий інструмент/)
  await assert.rejects(run('qa_battle', { send: true, digest: '0'.repeat(64) }), /Невідомий інструмент/)
  await assert.rejects(run('qa_review', { scope: 'core', log }), /параметр/)
  assert.equal(send.mock.callCount(), 0)
})

test('Неправильні параметри, довільні шляхи та секрети блокуються локально', async (t) => {
  const send = t.mock.fn()
  const run = jobRunner(send, send)
  for (const args of [
    { scope: '../.env' },
    { scope: 'core', task: 'password=long-test-value' },
    { scope: 'core', send: 'false' },
    { scope: 'core', reportOnly: 'yes' },
  ])
    await assert.rejects(run('qa_review', args))
  for (const args of [
    { id: '--send' },
    { id: 'oak', ref: '../../.env' },
    { id: 'oak', hexes: 3 },
    { id: 'oak', brief: 'apiKey="test-secret-key"' },
  ])
    await assert.rejects(run('artist_generate', args))
  assert.equal(send.mock.callCount(), 0)
})

test('Помилка платного запуску скасовує перегляд без автоматичного повтору', async (t) => {
  const digest = 'c'.repeat(64)
  const artist = t.mock.fn((args, approved) => {
    if (approved) throw Error('HTTP 402')
    return { digest }
  })
  const run = jobRunner(undefined, artist)
  await run('artist_generate', { id: 'oak' })
  await assert.rejects(run('artist_generate', { send: true, digest }), /402/)
  await assert.rejects(run('artist_generate', { send: true, digest }), /перегляд/)
  assert.equal(artist.mock.callCount(), 2)
})

test('MCP запускає локальний перегляд artist.sh з каталогом та зразком', async () => {
  const run = jobRunner()
  const result = await run('artist_generate', {
    id: 'fishing_net',
    brief: 'A folded fishing net.',
    ref: 'fence',
    hexes: 2,
  })
  assert.equal(result.span, 2)
  assert.equal(result.width, 130)
  assert.ok(result.previewOnly && result.text.includes('A folded fishing net.'))
  assert.match(result.digest, /^[a-f0-9]{64}$/)
  assert.ok(!JSON.stringify(result).includes('base64'))
})
