import { estimate, generate, reportText, usd } from '../gemini.mjs'

const budget = 1_000_000 // мікродолари, окремий облік MCP
const declaration = {
  name: 'read_diffs',
  description: 'Read selected Git diff excerpts by integer file IDs from the manifest.',
  parameters: {
    type: 'OBJECT',
    properties: { ids: { type: 'ARRAY', items: { type: 'INTEGER' }, minItems: 1, maxItems: 18 } },
    required: ['ids'],
  },
}

function excerpts(files, calls) {
  const ids = calls.flatMap((call) => {
    if (call.name !== declaration.name || !Array.isArray(call.args?.ids))
      throw Error('Gemini запитав невідому операцію.')
    return call.args.ids
  })
  if (!ids.length || ids.length > 18 || ids.some((id) => !Number.isInteger(id) || !files[id]))
    throw Error('Gemini вибрав недоступні фрагменти.')
  const limit = Math.min(12000, Math.floor(54000 / ids.length))
  return calls.map((call) => {
    const selected = call.args.ids.map((id) => {
      const { path, diff } = files[id]
      const bytes = Buffer.from(diff)
      return { path, truncated: bytes.length > limit, diff: bytes.subarray(0, limit).toString() }
    })
    return { functionResponse: { id: call.id, name: call.name, response: { files: selected } } }
  })
}

export async function draft(snapshot, db, key, send) {
  const { files, context, instructions, profiles } = snapshot
  const manifest = files.map(({ path, diff }, id) => ({ id, path, bytes: Buffer.byteLength(diff) }))
  const contents = [{ role: 'user', parts: [{ text: JSON.stringify({ context, manifest, profiles }) }] }]
  let cost = 0
  async function ask(mode, maxOutputTokens, maxBytes) {
    const body = JSON.stringify({
      systemInstruction: { parts: [{ text: instructions }] },
      contents,
      tools: [{ functionDeclarations: [declaration] }],
      toolConfig: { functionCallingConfig: { mode } },
      generationConfig: { maxOutputTokens },
    })
    const bytes = Buffer.byteLength(body)
    if (bytes > maxBytes) throw Error('Контекст завеликий. Звузь діапазон змін.')
    const request = { body, reserve: estimate(bytes + 512, maxOutputTokens) }
    const result = await generate(db, 'release_notes', key, request, budget, send)
    cost += result.micro
    return result.answer
  }

  const choice = await ask('ANY', 1024, 20000)
  const calls = choice?.content?.parts?.filter((p) => p.functionCall).map((p) => p.functionCall)
  if (!calls?.length || choice.finishReason !== 'STOP') throw Error('Gemini не завершив вибір джерел.')
  const parts = excerpts(files, calls)
  // Зберігаємо повний хід моделі разом із підписами викликів і порядком відповідей.
  contents.push(choice.content, { role: 'user', parts })
  const result = reportText(await ask('NONE', 3072, 90000), key)
  const selected = parts.flatMap((p) => p.functionResponse.response.files)
  const sources = [...new Set([...profiles, ...selected].map((f) => f.path))]
  const partial = selected
    .filter((f) => f.truncated && !profiles.some((p) => p.path === f.path))
    .map((f) => f.path)
  return { ...result, sources, partial, estimatedUSD: usd(cost) }
}
