import { contextFor, maxBytes } from './context.mjs'
import { checkSecrets, estimate, generate, reportText } from '../gemini.mjs'
export { estimate, model, openLedger, totals, usd } from '../gemini.mjs'

const maxOutputTokens = 1536
const budget = 10_000_000 // мікродолари, на весь пілот QA

export async function review(db, scope, key, request, send) {
  const { answer, ...usage } = await generate(db, scope, key, request, budget, send)
  return { ...reportText(answer, key), ...usage }
}

export function requestFor(data, reportOnly = false) {
  if (Object.hasOwn(data, 'log')) throw Error('Gemini QA приймає лише звіти Vitest.')
  const { instruction, sources } = contextFor(data.report?.scope, reportOnly)
  if (reportOnly && data.files?.length) throw Error('Не поєднуй --report-only та --file.')
  const files = [...(data.files ?? [])]
  const omitted = []
  const task = data.task ??
    'Review the test results and identify missing regression checks supported by the supplied evidence.'
  const payload = { files, omitted, report: data.report, task }
  const size = () => Buffer.byteLength(instruction) + Buffer.byteLength(JSON.stringify(payload))
  // Зберігаємо повний звіт і явні --file. Автоматичні джерела додаємо лише цілими.
  for (const file of sources) {
    if (files.some((f) => f.name === file.name || f.name === file.name.split('#')[0])) continue
    files.push(file)
    if (size() > maxBytes) {
      files.pop()
      omitted.push(file.name)
    }
  }
  const bytes = size()
  if (bytes > maxBytes) throw Error('Контекст перевищує 48 000 байтів. Звузь вибір тестів або файлів.')
  checkSecrets([instruction, task, ...files.map((f) => f.text), JSON.stringify(data.report)])
  // Тіла тестів розміщуємо поруч із результатами для звірки проміжних перевірок.
  files.sort((a, b) => Number(a.name.endsWith('.test.ts')) - Number(b.name.endsWith('.test.ts')))
  const text = JSON.stringify(payload)
  const names = [
    'agents/external/qa.md',
    ...(!reportOnly ? ['agents/PROJECT_CONTEXT.md'] : []),
    ...files.map((f) => f.name),
  ]
  // Резервуємо по токену на байт із запасом на службове оформлення.
  return {
    names,
    omitted,
    instruction,
    text,
    reserve: estimate(bytes + 512, maxOutputTokens),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: instruction }] },
      contents: [{ role: 'user', parts: [{ text }] }],
      generationConfig: { maxOutputTokens },
    }),
  }
}
