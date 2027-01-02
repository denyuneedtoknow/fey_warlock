import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { apiKey, checkSecrets, model, totals, usd } from '../gemini.mjs'
import { root } from '../gemini-qa/context.mjs'
import { requestFor, review } from '../gemini-qa/gemini.mjs'
import { runTests, qaLedger } from '../gemini-qa/run.mjs'

const task = { type: 'string', description: 'Optional review question in English.' }
const id = { type: 'string', pattern: '^[a-z][a-z0-9_]{0,47}$' }
function tool(name, description, properties) {
  return {
    name,
    description:
      description +
      ' First preview locally. Only with user consent, call again with ONLY send=true and the preview digest for one paid Google request.',
    inputSchema: {
      type: 'object',
      properties: {
        ...properties,
        send: { type: 'boolean', default: false },
        digest: { type: 'string', pattern: '^[a-f0-9]{64}$' },
      },
      additionalProperties: false,
    },
    annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: true },
  }
}

export const jobTools = [
  tool('qa_review', 'Run Vitest for a required scope and prepare Gemini QA in Ukrainian.', {
    scope: { type: 'string', description: 'Test group or suite, e.g. core or integration/dagger.' },
    reportOnly: { type: 'boolean', description: 'Exclude source files and project context.' },
    task,
  }),
  tool(
    'artist_generate',
    'Prepare a battlefield prop via artist.sh. Paid run writes a new draft PNG and JSON only.',
    {
      id,
      ref: id,
      brief: { type: 'string', description: 'English description required for a new id.' },
      hexes: { type: 'integer', enum: [1, 2] },
    },
  ),
]

function artist(args, digest) {
  const flags = ['--json', args.id]
  for (const option of ['brief', 'ref', 'hexes']) {
    if (args[option] !== undefined) flags.push('--' + option + '=' + args[option])
  }
  if (digest) flags.push('--send', '--digest=' + digest)
  const result = spawnSync(join(root, 'artist.sh'), flags, { cwd: root, encoding: 'utf8', timeout: 320000 })
  if (result.status !== 0) {
    const message = result.stderr?.split('\n').find((line) => line.startsWith('Художник · '))
    throw Error(message ?? 'Не вдалося запустити artist.sh. Перевір Node.js та pngjs.')
  }
  return JSON.parse(result.stdout)
}

async function sendReview(scope, request) {
  const key = apiKey()
  const db = qaLedger()
  try {
    const { micro, ...result } = await review(db, scope, key, request)
    return { ...result, estimatedUSD: usd(micro), qaTotalWithReservesUSD: usd(totals(db).micro) }
  } finally {
    db.close()
  }
}

function prepare(name, args, sendQA, runArtist) {
  if (name === 'artist_generate') {
    if (!args.id || args.brief?.length > 4000) throw Error('Перевір ID об’єкта та довжину опису.')
    const preview = runArtist(args)
    return { preview, submit: () => runArtist(args, preview.digest) }
  }
  if (args.task?.length > 2000) throw Error('Скороти завдання QA до 2000 символів.')
  if (!args.scope) throw Error('Вкажи набір тестів.')
  const { tests, ...report } = runTests(args.scope)
  const summary = { ...report, failures: tests.filter((test) => test.status === 'failed') }
  const request = requestFor({ report: { ...report, tests }, task: args.task }, args.reportOnly)
  const digest = createHash('sha256').update(model).update(request.body).digest('hex')
  const preview = {
    ...summary,
    model,
    digest,
    sources: request.names,
    omitted: request.omitted,
    reserveUSD: usd(request.reserve),
  }
  return { preview, submit: () => sendQA(report.scope, request) }
}

// Зберігаємо тільки останній перегляд кожної ролі в пам’яті процесу.
// Для відправлення не потрібно вдруге запускати Vitest.
export function jobRunner(sendQA = sendReview, runArtist = artist) {
  const pending = new Map()
  return async (name, args) => {
    const spec = jobTools.find((tool) => tool.name === name)
    if (!spec) throw Error('Невідомий інструмент Gemini.')
    for (const [key, value] of Object.entries(args)) {
      const field = spec.inputSchema.properties[key]
      if (
        !field ||
        (field.type === 'integer' ? !Number.isInteger(value) : typeof value !== field.type) ||
        (field.pattern && !new RegExp(field.pattern).test(value)) ||
        (field.enum && !field.enum.includes(value))
      )
        throw Error('Некоректний параметр завдання Gemini.')
    }
    if (args.send === true) {
      const job = pending.get(name)
      if (!job || args.digest !== job.preview.digest || Object.keys(args).length !== 2)
        throw Error('Потрібен чинний перегляд. Для надсилання передай лише send і digest.')
      pending.delete(name)
      clearTimeout(job.timer)
      return job.submit()
    }
    if (args.digest !== undefined) throw Error('Для перегляду не передавай digest.')
    checkSecrets(Object.values(args))
    const job = prepare(name, args, sendQA, runArtist)
    clearTimeout(pending.get(name)?.timer)
    job.timer = setTimeout(() => pending.delete(name), 10 * 60 * 1000).unref()
    pending.set(name, job)
    return { ...job.preview, previewOnly: true, expiresInMinutes: 10 }
  }
}
