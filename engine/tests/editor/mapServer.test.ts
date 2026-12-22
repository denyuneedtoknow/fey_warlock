import { mkdtempSync, rmSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { ServerResponse, type IncomingMessage } from 'node:http'
import { expect, test } from 'vitest'
import { serveMaps } from '../../dev/maps'
import { prepareSave } from '../../src/editor/library'
import { newMap } from '../../src/editor/model'

test('локальний сервер обмежує запис редактором і читає щойно створений файл', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'fey-api-'))
  const map = prepareSave([], newMap(), 'Мури')
  const change = { action: 'create', map }
  async function send(body?: unknown, origin = 'http://localhost:5173', peer = '::1') {
    const req = Object.assign(Readable.from(body ? [JSON.stringify(body)] : []), {
      method: body ? 'POST' : 'GET',
      headers: { origin, host: 'localhost:5173', 'content-type': 'application/json', 'x-fey-editor': '1' },
      socket: { remoteAddress: peer },
    }) as unknown as IncomingMessage
    const res = new ServerResponse(req)
    let payload = ''
    res.end = ((raw: string) => {
      payload = raw
      return res
    }) as typeof res.end
    await serveMaps(directory, req, res)
    return { status: res.statusCode, data: JSON.parse(payload) }
  }
  try {
    expect((await send(change, 'http://localhost:5188')).status).toBe(403)
    expect((await send(change, undefined, '192.0.2.1')).status).toBe(403)
    expect((await send({ ...change, map: {} })).status).toBe(400)
    expect(readdirSync(directory)).toEqual([])
    expect((await send(change)).status).toBe(200)
    expect((await send()).data.maps).toEqual([map])
    const updated = { ...map, name: 'Старі мури' }
    expect((await send({ action: 'update', map: updated, previous: map })).data.maps).toEqual([updated])
    expect((await send({ action: 'delete', previous: updated })).data.maps).toEqual([])
    expect(readdirSync(directory)).toEqual([])
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})
