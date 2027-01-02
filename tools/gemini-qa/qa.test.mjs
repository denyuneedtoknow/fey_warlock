import test from 'node:test'
import assert from 'node:assert/strict'
import { estimate, openLedger, requestFor, review, totals } from './gemini.mjs'
import { runTests } from './run.mjs'
import { source, contextFor, codeExcerpt } from './context.mjs'

function ledger(t) {
  const db = openLedger(':memory:')
  t.after(() => db.close())
  return db
}
const key = 'fake-credential-for-tests'
const request = requestFor({ task: 'Check reaction rules', report: { total: 1, passed: 1, tests: [] } })

test('Передає ключ лише в заголовку й рахує вихід разом із міркуванням', async (t) => {
  const db = ledger(t)
  const result = await review(db, 'core', key, request, async (url, init) => {
    assert.equal(new URL(url).origin, 'https://generativelanguage.googleapis.com')
    assert.equal(init.redirect, 'error')
    assert.equal(init.headers['x-goog-api-key'], key)
    assert.ok(!init.body.includes(key) && !url.includes(key))
    assert.equal(totals(db).micro, request.reserve)
    return Response.json({
      usageMetadata: {
        promptTokenCount: 100,
        candidatesTokenCount: 20,
        thoughtsTokenCount: 10,
        totalTokenCount: 130,
      },
      candidates: [{ content: { parts: [{ text: 'hidden', thought: true }, { text: 'QA' }] } }],
    })
  })
  assert.equal(result.text, 'QA')
  assert.equal(result.micro, 105)
  assert.equal(totals(db).micro, 105)
  assert.equal(totals(db).output, 30)
  assert.equal(totals(db).pending, 0)
})

test('Вичерпаний бюджет і відсутній ключ зупиняють запит до мережі', async (t) => {
  const db = ledger(t)
  db.exec('INSERT INTO calls(micro) VALUES(9999999)')
  const send = t.mock.fn()
  await assert.rejects(review(db, 'core', key, request, send), /бюджет/)
  await assert.rejects(review(db, 'core', '', request, send), /GEMINI_API_KEY/)
  assert.equal(send.mock.callCount(), 0)
})

test('Невідомий результат лишає резерв без повтору, відхилений запит звільняє резерв', async (t) => {
  const db = ledger(t)
  const send = t.mock.fn(async () => {
    throw Error('timeout')
  })
  await assert.rejects(review(db, 'core', key, request, send), /перервано/)
  assert.equal(send.mock.callCount(), 1)
  await assert.rejects(
    review(db, 'core', key, request, async () => Response.json({})),
    /лічильників/,
  )
  await assert.rejects(
    review(db, 'core', key, request, async () => new Response('', { status: 429 })),
    /429/,
  )
  assert.equal(totals(db).micro, request.reserve * 2)
  assert.equal(totals(db).pending, 2)
})

test('Відсікає секрети, заборонені шляхи й завеликий контекст', async (t) => {
  const db = ledger(t)
  for (const name of [
    '.env',
    'engine/src/../../.env',
    '/tmp/file.ts',
    'docs/design/../../.codex/config.toml',
  ])
    assert.throws(() => source(name), /шлях/)
  assert.equal(
    source('engine/tests/integration/dagger.test.ts').name,
    'engine/tests/integration/dagger.test.ts',
  )
  assert.throws(() => runTests('--watch'), /розділ/)
  assert.throws(() => requestFor({ log: 'Fey Warlock QA v1' }), /Vitest/)
  assert.throws(() => requestFor({ task: 'x'.repeat(48001) }), /Контекст/)
  assert.throws(() => requestFor({ files: [{ text: 'const apiKey = "test-secret-1234"' }] }), /секрет/)
  await assert.rejects(
    review(db, 'core', key, requestFor({ task: key }), () => assert.fail()),
    /секрет/,
  )
  assert.equal(totals(db).calls, 0)
  assert.ok(estimate(48000 + 512, 1536) < 20000)
})

test('HTTP 402 звільняє резерв та не запускає повторів і не показує тіло відповіді', async (t) => {
  const db = ledger(t)
  const send = t.mock.fn(async () => new Response(key, { status: 402 }))
  await assert.rejects(
    review(db, 'integration/dagger', key, request, send),
    (e) => e.message.includes('HTTP 402') && !e.message.includes(key),
  )
  assert.equal(send.mock.callCount(), 1)
  assert.equal(totals(db).micro, 0)
  assert.equal(totals(db).pending, 0)
})

test('Vitest передає до звіту лише відносні імена файлів, назви та статуси', () => {
  const result = runTests('integration/dagger')
  assert.equal(result.success, true)
  assert.ok(result.tests.length > 0)
  for (const test of result.tests) {
    assert.deepEqual(Object.keys(test), ['file', 'name', 'status'])
    assert.equal(test.file.replaceAll('\\', '/'), 'tests/integration/dagger.test.ts')
  }
})

test('Контекст кинджала містить погоджені рішення, картку, реалізацію й тести без повторів', () => {
  const file = source('engine/tests/integration/dagger.test.ts')
  const r = requestFor({ report: { scope: 'integration/dagger' }, files: [file] })
  const body = JSON.parse(r.body)
  assert.match(body.systemInstruction.parts[0].text, /intelligent blink dog/)
  assert.match(body.systemInstruction.parts[0].text, /Reply in Ukrainian/)
  assert.match(JSON.parse(r.text).task, /^Review the test results/)
  const { files, omitted } = JSON.parse(body.contents[0].parts[0].text)
  assert.deepEqual(omitted, [])
  assert.equal(files.filter((f) => f.name === file.name).length, 1)
  assert.deepEqual(
    files.find((f) => f.name === file.name),
    file,
  )
  assert.match(r.text, /D052/)
  assert.match(r.text, /D092/)
  assert.match(r.text, /function meleeTargets/)
  assert.match(r.text, /function opportunityAttackers/)
  assert.match(r.text, /function meleeAttack/)
  assert.match(r.text, /dagger: .*meleeAttack\('dagger'/)
  assert.doesNotMatch(r.text, /function (rescue|distract|session|reset)\(/)
  const related = files.find((f) => f.name.includes('melee.test.ts#test:'))
  assert.match(related.text, /expect\(unit\(hero\).reactionAvailable\).toBe\(true\)/)
  assert.equal(related.text.match(/\btest\(/g).length, 1)
  const profile = JSON.parse(files.find((f) => f.name.startsWith('content/heroes/dionys.json#')).text)
  assert.equal(profile.itemActions.dagger_opportunity.requiresItem, profile.inventory.equipped.offhand)
  assert.deepEqual(Object.keys(profile.actions), ['misty_step'])
  assert.equal(profile.inventory.backpack, undefined)
  assert.match(r.text, /cold_iron_dagger/)
  assert.doesNotMatch(r.text, /D100/)
})

test('Вибірка зберігає межі функцій і відхиляє відсутні чи неоднозначні імена', () => {
  const code = `const dog = 'Шип'
    function outer() { function hit(x: number) { return { x, text: '}' } } }
    function other() { function hit(x: string) { return x } }`
  const extract = (selector) => codeExcerpt('test.ts', code, selector)
  assert.equal(
    extract('dog,other'),
    "const dog = 'Шип'\n\nfunction other() { function hit(x: string) { return x } }",
  )
  assert.throws(() => extract('dog,missing'), /missing/)
  assert.throws(() => extract('hit'), /Неоднозначне/)
})

test('Явний файл заміняє вибірку, а власне завдання передається дослівно', () => {
  const file = source('engine/src/app/index.ts')
  const task = 'Перевір правила реакції'
  const { text } = requestFor({ task, report: { scope: 'integration/dagger' }, files: [file] })
  const payload = JSON.parse(text)
  assert.equal(payload.task, task)
  assert.deepEqual(
    payload.files.filter((f) => f.name.startsWith(file.name)),
    [file],
  )
})

test('Правила, профілі й код залежать від обраного набору', () => {
  for (const [scope, refs] of [
    ['core/movement', ['HEX_COMBAT.md#Зайняті гекси', 'board/heroMovement.ts']],
    ['integration/archer', ['ENEMY_AI.md#Насторожі', 'enemies/archer.json', 'enemies/archer.ts']],
    ['integration/growth', ['DIONYS.md#Ріст Шипів', 'heroes/dionys.json', 'spells/growth.ts']],
  ]) {
    const { names } = requestFor({ report: { scope } })
    for (const ref of refs)
      assert.ok(
        names.some((name) => name.endsWith(ref) || name.split('#')[0].endsWith(ref)),
        ref,
      )
  }
  assert.ok(contextFor('integration').sources.every((f) => f.name.startsWith('docs/')))
  assert.throws(() => contextFor('integration/../../.env'), /Невідомий/)
})

test('Лише звіт не містить опису проєкту й файлів, а резерв охоплює весь контекст', () => {
  const report = { scope: 'integration/dagger' }
  const summary = requestFor({ report }, true)
  assert.deepEqual(summary.names, ['agents/external/qa.md'])
  assert.deepEqual(JSON.parse(summary.text).files, [])
  assert.doesNotMatch(summary.instruction, /intelligent blink dog/)
  assert.throws(() => requestFor({ report, files: [source('engine/src/app/index.ts')] }, true), /report-only/)
  const full = requestFor({ report })
  assert.ok(full.reserve > summary.reserve)
  assert.equal(full.reserve, estimate(Buffer.byteLength(full.instruction + full.text) + 512, 1536))
  const large = requestFor({ report, task: 'a'.repeat(26000) })
  assert.ok(large.omitted.length)
  assert.deepEqual(JSON.parse(large.text).omitted, large.omitted)
  assert.ok(Buffer.byteLength(large.instruction + large.text) <= 48000)
})

test('Усі набори Vitest мають доступні джерела, код і правила в межах ліміту', () => {
  for (const group of ['integration', 'editor', 'ui', 'content', 'core']) {
    const report = runTests(group)
    const testsByScope = Map.groupBy(report.tests, (t) =>
      t.file.replaceAll('\\', '/').slice('tests/'.length, -'.test.ts'.length),
    )
    for (const [scope, tests] of testsByScope) {
      const { names, omitted } = requestFor({ report: { ...report, scope, tests } })
      assert.deepEqual(omitted, [], scope)
      assert.ok(names.includes('engine/tests/' + scope + '.test.ts'), scope)
      assert.ok(
        names.some((name) => name.startsWith('engine/src/') || name.startsWith('engine/dev/')),
        scope,
      )
      assert.ok(
        names.some((name) => name.startsWith('docs/design/')),
        scope,
      )
    }
  }
})
