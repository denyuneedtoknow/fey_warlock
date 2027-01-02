import { spawnSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { root, source } from './context.mjs'
import { parseArgs } from 'node:util'
import { apiKey } from '../gemini.mjs'
import { model, openLedger, requestFor, review, totals, usd } from './gemini.mjs'

const engine = join(root, 'engine')
const local = join(root, 'tools/gemini-qa/.local')

export function qaLedger() {
  mkdirSync(local, { recursive: true, mode: 0o700 })
  return openLedger(join(local, 'usage.sqlite'))
}

export function runTests(scope) {
  if (!/^(core|integration|content|editor|ui)(\/[\w-]+)*$/.test(scope))
    throw Error('Вкажи розділ тестів або шлях без .test.ts, наприклад integration/dagger.')
  const filter = 'tests/' + scope + (scope.includes('/') ? '.test.ts' : '/')
  const env = { ...process.env, CI: '1' }
  delete env.GEMINI_API_KEY
  delete env.GOOGLE_API_KEY
  const result = spawnSync(
    process.execPath,
    ['node_modules/vitest/vitest.mjs', 'run', filter, '--reporter=json'],
    {
      cwd: engine,
      env,
      encoding: 'utf8',
      timeout: 120000,
      maxBuffer: 8 * 1024 * 1024,
    },
  )
  let report
  try {
    report = JSON.parse(result.stdout)
  } catch {
    throw Error('Vitest не повернув JSON. Перевір залежності в engine та запуск npm test.')
  }
  if (!report?.numTotalTests) throw Error('Vitest не знайшов тестів або не зміг завантажити набір.')
  const tests = report.testResults.flatMap((file) =>
    file.assertionResults.map((test) => ({
      file: relative(engine, file.name),
      name: test.fullName,
      status: test.status,
    })),
  )
  const success = result.status === 0 && report.success === true && !report.numFailedTests
  return {
    scope,
    success,
    total: report.numTotalTests,
    passed: report.numPassedTests,
    failed: report.numFailedTests,
    tests,
  }
}

function printUsage(db) {
  const stats = totals(db)
  console.log(
    'Gemini QA · запитів: ' +
      stats.calls +
      ' · вхід: ' +
      stats.input +
      ' · вихід із міркуванням: ' +
      stats.output,
  )
  console.log('Оцінка з резервами: ' + usd(stats.micro) + ' із $10 · незавершених: ' + stats.pending)
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      send: { type: 'boolean' },
      usage: { type: 'boolean' },
      'report-only': { type: 'boolean' },
      file: { type: 'string', multiple: true },
      task: { type: 'string' },
      help: { type: 'boolean' },
    },
  })
  if (values.help || (!positionals.length && !values.usage && !values.send)) {
    console.log(
      './qa.sh integration/dagger [--report-only] [--task "Check dagger reach and reaction use"] [--file engine/tests/integration/dagger.test.ts] [--send]\n./qa.sh --usage',
    )
    return
  }
  if (values.usage) {
    if (positionals.length || values.send || values.file || values.task || values['report-only'])
      throw Error('Використовуй --usage окремо.')
  } else if (positionals.length !== 1) throw Error('Потрібен один набір тестів.')
  let request, key
  const [scope] = positionals
  if (!values.usage) {
    if (values['report-only'] && values.file) throw Error('Не поєднуй --report-only та --file.')
    const files = [...new Set(values.file)].map(source)
    const report = runTests(scope)
    console.log(
      'Vitest · ' +
        scope +
        ' · пройдено ' +
        report.passed +
        ' із ' +
        report.total +
        ' · помилок у тестах ' +
        report.failed,
    )
    if (!report.success) {
      process.exitCode = 1
      console.error('Vitest завершився з помилкою.')
    }
    const data = { task: values.task, report, files }
    request = requestFor(data, values['report-only'])
    console.log('Джерела QA · ' + request.names.join(', '))
    if (request.omitted.length) console.warn('Не ввійшли за обсягом · ' + request.omitted.join(', '))
    console.log(model + ' · резерв до ' + usd(request.reserve))
    if (!values.send) {
      console.log('Локальний перегляд запиту Gemini')
      console.log(request.instruction)
      console.log(request.text)
      return
    }
    key = apiKey()
  }
  const db = qaLedger()
  try {
    if (values.usage) {
      console.table(
        db
          .prepare(
            'SELECT created,model,scope,state,input,output,micro/1000000.0 AS usd FROM calls ORDER BY id DESC LIMIT 10',
          )
          .all(),
      )
    } else {
      const answer = await review(db, scope, key, request)
      console.log(answer.text)
      if (answer.truncated) console.warn('Відповідь обмежено за кількістю токенів.')
      console.log(
        'Цей запит · вхід ' + answer.input + ' · вихід ' + answer.output + ' · оцінка ' + usd(answer.micro),
      )
    }
  } finally {
    printUsage(db)
    db.close()
  }
}

if (import.meta.main)
  main().catch((error) => {
    console.error('QA: ' + error.message)
    process.exitCode = 2
  })
