import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { parseEnv, stripVTControlCharacters } from 'node:util'

// Стандартний текстовий тариф у USD за мільйон токенів, включно з міркуванням.
// https://ai.google.dev/gemini-api/docs/pricing#gemini-3.5-flash-lite
export const model = 'gemini-3.5-flash-lite'
const inputRate = 0.3
const outputRate = 2.5
export const usd = (micro) => '$' + (micro / 1_000_000).toFixed(6)

export function estimate(input, output) {
  return Math.ceil(input * inputRate + output * outputRate)
}

export function apiKey() {
  if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY.trim()
  try {
    return parseEnv(readFileSync(new URL('../.env', import.meta.url), 'utf8')).GEMINI_API_KEY?.trim()
  } catch {
    throw Error('Не вдалося прочитати .env у корені проєкту.')
  }
}

export function checkSecrets(values) {
  // У клієнті token також означає фішку. Відрізняємо рядкове значення
  // від типу HTMLElement, CSS-селектора й префікса текстури 'token:'.
  const sensitive =
    /AIza[\w-]{30,}|-----BEGIN .*PRIVATE KEY-----|\b(?:[\w-]*api[_-]?key|password|secret)["']?\s*[:=]\s*["']?[^\s"']{8,}|\btoken["']?\s*[:=]\s*(?:["'\x60][\w+/-][^\s"'\x60]{7,}|[\w+/=-]{16,})/i
  if (values.some((value) => sensitive.test(value ?? '')))
    throw Error('Схоже, контекст містить секрет. Надсилання скасовано.')
}

export function openLedger(path) {
  const db = new DatabaseSync(path, { timeout: 5000 })
  db.exec(`CREATE TABLE IF NOT EXISTS calls (
    id INTEGER PRIMARY KEY, created TEXT DEFAULT CURRENT_TIMESTAMP,
    model TEXT, scope TEXT, state TEXT, input INTEGER, output INTEGER, micro INTEGER NOT NULL
  )`)
  return db
}

export function totals(db) {
  return db
    .prepare(
      `SELECT count(*) calls, total(input) input, total(output) output, total(micro) micro,
    total(state='pending') pending FROM calls`,
    )
    .get()
}

function reserveCall(db, scope, amount, budget) {
  // Один атомарний запис навіть при одночасному запуску кількох перевірок.
  const result = db
    .prepare(
      `INSERT INTO calls(model, scope, state, micro)
    SELECT ?, ?, 'pending', ? WHERE (SELECT total(micro) FROM calls) + ? <= ?`,
    )
    .run(model, scope, amount, amount, budget)
  if (!result.changes) throw Error('Вичерпано локальний бюджет Gemini або залишку не вистачає для резерву.')
  return result.lastInsertRowid
}

export async function generate(db, scope, key, request, budget, send = fetch) {
  if (!key || !key.trim()) throw Error('Бракує GEMINI_API_KEY у .env або середовищі.')
  if (request.body.includes(key)) {
    throw Error('Схоже, контекст містить секрет. Надсилання скасовано.')
  }
  const id = reserveCall(db, scope, request.reserve, budget)
  let response
  try {
    response = await send(
      'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent',
      {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(60000),
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: request.body,
      },
    )
  } catch (e) {
    const code = e.cause?.code
    if (['ENOTFOUND', 'ECONNREFUSED', 'EAI_AGAIN'].includes(code)) {
      db.prepare("UPDATE calls SET state='offline', micro=0 WHERE id=?").run(id)
      throw Error('Немає з’єднання з Google (' + code + ').')
    }
    throw Error('Запит перервано. Резерв збережено, автоматичного повтору немає.')
  }
  if (!response.ok) {
    if (response.status >= 400 && response.status < 500) {
      db.prepare("UPDATE calls SET state='rejected', micro=0 WHERE id=?").run(id)
    }
    if (response.status === 402) {
      throw Error(
        'Gemini API · HTTP 402 Payment Required. Перевір білінг проєкту та баланс Prepay на https://aistudio.google.com/billing. Повтору немає.',
      )
    }
    throw Error('Gemini API повернув HTTP ' + response.status + '. Перевір ключ, доступ до моделі та квоту.')
  }
  const data = await response.json().catch(() => null)
  const { promptTokenCount: input, totalTokenCount: total } = data?.usageMetadata ?? {}
  if (!Number.isSafeInteger(input) || !Number.isSafeInteger(total) || input <= 0 || total < input) {
    throw Error('Немає коректних лічильників токенів. Резерв збережено.')
  }
  const output = total - input
  const micro = estimate(input, output)
  db.prepare("UPDATE calls SET state='done', input=?, output=?, micro=? WHERE id=?").run(
    input,
    output,
    micro,
    id,
  )
  const answer = data.candidates?.[0]
  return { answer, input, output, micro }
}

export function reportText(answer, key) {
  const text = answer?.content?.parts
    ?.filter((p) => !p.thought)
    .map((p) => p.text)
    .join('')
    .trim()
  if (!text) throw Error('Gemini не повернув текстового звіту. Токени враховано.')
  return {
    text: stripVTControlCharacters(text).replaceAll(key, '[приховано]'),
    truncated: answer.finishReason === 'MAX_TOKENS',
  }
}
