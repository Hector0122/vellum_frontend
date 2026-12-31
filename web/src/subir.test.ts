import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Rechazo, subirPorPartes } from './subir.ts'

function nube(falla?: (ruta: string) => Error | undefined) {
  const partes = new Map<number, string>()
  const estado = { pedidas: [] as string[], subidas: 0, final: '' }
  const api = async (ruta: string, init: RequestInit = {}) => {
    estado.pedidas.push(`${init.method} ${ruta}`)
    const e = falla?.(ruta)
    if (e) throw e
    if (ruta === '/x') return Response.json({ uploadId: `u${++estado.subidas}` })
    if (ruta.startsWith('/x/fin')) { estado.final = (JSON.parse(init.body as string) as { partNumber: number }[]).map(p => partes.get(p.partNumber)).join(''); return Response.json({ ok: true }) }
    const n = Number(ruta.match(/^\/x\/(\d+)/)![1])
    partes.set(n, await (init.body as Blob).text())
    return Response.json({ etag: `e${n}` })
  }
  return { api, estado }
}
const memoria = () => { let s: any = null; return { leer: () => s && structuredClone(s), guardar: (x: any) => { s = x && structuredClone(x) } } }

test('sube en partes y las junta en orden', async () => {
  const { api, estado } = nube(), g = memoria(), avances: number[] = []
  await subirPorPartes(api, g, '/x', new Blob(['abcdefgh']), a => avances.push(a), 3)
  assert.equal(estado.final, 'abcdefgh')
  assert.equal(g.leer(), null)
  assert.equal(avances.at(-1), 1)
})

test('si se corta el internet, sigue en la parte que faltaba', async () => {
  let cortado = true
  const { api, estado } = nube(r => (cortado && r.startsWith('/x/3') ? new TypeError('Failed to fetch') : undefined)), g = memoria()
  await assert.rejects(subirPorPartes(api, g, '/x', new Blob(['abcdefgh']), () => {}, 3))
  cortado = false
  estado.pedidas.length = 0
  await subirPorPartes(api, g, '/x', new Blob(['abcdefgh']), () => {}, 3)
  assert.deepEqual(estado.pedidas, ['PUT /x/3?subida=u1', 'POST /x/fin?subida=u1'])
  assert.equal(estado.final, 'abcdefgh')
})

test('si la nube la rechaza, la próxima empieza de cero', async () => {
  let mal = true
  const { api, estado } = nube(r => (mal && r.startsWith('/x/2') ? new Rechazo('404') : undefined)), g = memoria()
  await assert.rejects(subirPorPartes(api, g, '/x', new Blob(['abcdefgh']), () => {}, 3))
  mal = false
  await subirPorPartes(api, g, '/x', new Blob(['abcdefgh']), () => {}, 3)
  assert.equal(estado.subidas, 2)
  assert.equal(estado.final, 'abcdefgh')
})
