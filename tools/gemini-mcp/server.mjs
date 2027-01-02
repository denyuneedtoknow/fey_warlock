import { mkdirSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { apiKey, model, openLedger, totals, usd } from '../gemini.mjs'
import { snapshot } from './changes.mjs'
import { draft } from './notes.mjs'
import { jobRunner, jobTools } from './jobs.mjs'

const runJob = jobRunner()

const range = {
  since: { type: 'string', description: 'Local base branch, tag or commit, e.g. v.0.2 or HEAD.' },
  workspace: {
    type: 'boolean',
    default: false,
    description: 'Include local edits and eligible new game files only when explicitly requested.',
  },
}
const tools = [
  {
    name: 'preview_changes',
    description:
      'Local only. Preview eligible Git changes through HEAD and get the digest for release_notes. No API call.',
    inputSchema: { type: 'object', properties: range, required: ['since'], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'release_notes',
    description:
      'Paid. Only after user consent, send the previewed manifest, project context, changed profile excerpts and selected diffs to Google Gemini for a Ukrainian draft. Verify claims locally. Does not edit the changelog.',
    inputSchema: {
      type: 'object',
      properties: { ...range, digest: { type: 'string', pattern: '^[a-f0-9]{64}$' } },
      required: ['since', 'digest'],
      additionalProperties: false,
    },
    annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: true },
  },
  ...jobTools,
]

async function run(name, args) {
  const tool = tools.find((t) => t.name === name)
  if (
    !tool ||
    !args ||
    typeof args !== 'object' ||
    Array.isArray(args) ||
    Object.keys(args).some((k) => !Object.hasOwn(tool.inputSchema.properties, k))
  )
    throw Error('Невідомий інструмент або параметр.')
  if (jobTools.includes(tool)) return runJob(name, args)
  const data = snapshot(args)
  if (name === 'preview_changes') {
    return {
      base: data.base,
      head: data.head,
      workspace: data.workspace,
      digest: data.digest,
      files: data.files.map((f) => f.path),
      model,
      maxEstimatedUSD: 0.05,
      automaticProfiles: data.profiles.map((f) => f.path),
      context: ['agents/PROJECT_CONTEXT.md', 'agents/external/release_notes.md'],
    }
  }
  if (data.digest !== args.digest) throw Error('Зміни не збігаються з переглядом. Повтори preview_changes.')
  const key = apiKey()
  const local = new URL('./.local/', import.meta.url)
  mkdirSync(local, { recursive: true, mode: 0o700 })
  const db = openLedger(new URL('usage.sqlite', local))
  try {
    const result = await draft(data, db, key)
    return { ...result, totalWithReservesUSD: usd(totals(db).micro) }
  } finally {
    db.close()
  }
}

const versions = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
async function respond({ id, method, params }) {
  if (method === 'initialize') {
    const version = params?.protocolVersion
    return {
      result: {
        protocolVersion: versions.includes(version) ? version : versions[0],
        serverInfo: { name: 'fey_gemini', version: '1.0.0' },
        capabilities: { tools: {} },
      },
    }
  }
  if (method === 'ping') return { result: {} }
  if (method === 'tools/list') return { result: { tools } }
  if (method !== 'tools/call') return { error: { code: -32601, message: 'Unknown method' } }
  try {
    const result = await run(params?.name, params?.arguments)
    return { result: { content: [{ type: 'text', text: JSON.stringify(result) }] } }
  } catch (e) {
    const text = e.code || e instanceof TypeError ? 'Не вдалося обробити запит MCP.' : e.message
    return { result: { isError: true, content: [{ type: 'text', text }] } }
  }
}

// Один запит за раз. У stdout потрапляють лише повідомлення JSON-RPC.
for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  let msg
  try {
    msg = JSON.parse(line)
  } catch {
    console.log(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }))
    continue
  }
  if (msg?.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    console.log(
      JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid request' } }),
    )
  } else if (msg.id !== undefined) {
    console.log(JSON.stringify({ jsonrpc: '2.0', id: msg.id, ...(await respond(msg)) }))
  }
}
