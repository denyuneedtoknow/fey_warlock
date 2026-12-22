import {
  linkSync,
  lstatSync,
  readFileSync,
  readdirSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { availableName, parseCatalog, mapId, type Change } from '../src/editor/library'
import { openMap } from '../src/editor/model'

export function readCatalog(directory: string) {
  return parseCatalog(
    readdirSync(directory, { withFileTypes: true })
      .filter((file) => file.isFile())
      .map((file) => file.name),
    (file) => readFileSync(join(directory, file), 'utf8'),
  )
}

export function commitMap(directory: string, change: Change) {
  if (!['create', 'update', 'delete'].includes(change?.action)) throw Error('Невідома дія.')
  const value = change.action === 'delete' ? change.previous : change.map
  const { encounter } = openMap(value, true)
  const { id, name } = encounter
  if (!mapId.test(id)) throw Error('Недопустимий ID мапи.')
  const path = join(directory, id + '.json')
  const { maps } = readCatalog(directory)
  const original = maps.find((m) => m.id === id)
  if (change.action === 'create') {
    if (lstatSync(path, { throwIfNoEntry: false })) throw Error('Файл із таким ID уже існує.')
  } else if (!original || JSON.stringify(original) !== JSON.stringify(change.previous)) {
    throw Error('Мапа на диску змінилася. Відкрийте її заново або збережіть копію.')
  }
  if (change.action === 'delete') {
    unlinkSync(path)
  } else {
    if (
      availableName(
        maps.filter((m) => m.id !== id),
        name,
      ) !== name
    )
      throw Error('Така назва вже є.')
    const temp = join(directory, '.' + randomUUID() + '.tmp')
    try {
      writeFileSync(temp, JSON.stringify(encounter, null, 2) + '\n', { flag: 'wx' })
      if (change.action === 'create') linkSync(temp, path)
      else renameSync(temp, path)
    } finally {
      if (lstatSync(temp, { throwIfNoEntry: false })) unlinkSync(temp)
    }
  }
  return readCatalog(directory)
}

function localWrite(req: IncomingMessage) {
  const { host, origin } = req.headers
  return (
    ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '') &&
    !!host &&
    /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) &&
    (origin === 'http://' + host || origin === 'https://' + host) &&
    req.headers['content-type'] === 'application/json' &&
    req.headers['x-fey-editor'] === '1'
  )
}

export async function serveMaps(directory: string, req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  try {
    if (req.method === 'GET') return res.end(JSON.stringify(readCatalog(directory)))
    if (req.method !== 'POST' || !localWrite(req)) {
      res.statusCode = 403
      return res.end(JSON.stringify({ error: 'Зберігати мапи можна лише в локальному редакторі.' }))
    }
    let body = ''
    req.setEncoding('utf8')
    for await (const chunk of req) {
      body += chunk
      if (body.length > 2_000_000) throw Error('Завеликий запит.')
    }
    res.end(JSON.stringify(commitMap(directory, JSON.parse(body))))
  } catch (e) {
    res.statusCode = 400
    const error =
      e instanceof Error && !('code' in e) ? e.message : 'Не вдалося прочитати або змінити файл мапи.'
    res.end(JSON.stringify({ error }))
  }
}
