import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import type { Lectura } from '../src/lectura.ts'
import worker from './index.ts'
import type { Avance } from './veya.ts'

// D1 falso sobre node:sqlite con las migraciones reales; solo lo que usa /api/sincro
function preparar() {
  const db = new DatabaseSync(':memory:')
  const dir = new URL('../migraciones/', import.meta.url)
  for (const f of readdirSync(dir).sort()) db.exec(readFileSync(new URL(f, dir), 'utf8'))
  const DB = {
    prepare: (sql: string) => {
      let args: any[] = []
      const s = { bind: (...a: any[]) => { args = a; return s }, run: async () => db.prepare(sql).run(...args), all: async () => ({ results: db.prepare(sql).all(...args) }) }
      return s
    },
    batch: async (ss: any[]) => { for (const s of ss) await s.run() },
  }
  const veya = { caida: false, recibido: [] as Avance[][], porElegir: [] as string[] }
  const VEYA = { dejar: async (_: string, a: Avance[]) => { if (veya.caida) throw new Error('caída'); veya.recibido.push(a); return { porElegir: veya.porElegir } } }
  const env: any = { DB, SYNC_TOKEN: 'x', VEYA }
  // Node no tiene timingSafeEqual en crypto.subtle (solo Workers)
  ;(crypto.subtle as any).timingSafeEqual ??= (a: ArrayBuffer, b: ArrayBuffer) => Buffer.from(a).equals(Buffer.from(b))
  const sincro = async (cuerpo: object) => {
    const r = await worker.fetch(new Request('https://v.test/api/sincro', { method: 'POST', headers: { authorization: 'Bearer x' }, body: JSON.stringify({ progresos: [], subrayados: [], ...cuerpo }) }) as any, env)
    assert.equal(r.status, 200)
    return r.json() as Promise<any>
  }
  return { sincro, veya, env }
}

const lectura = (extra: Partial<Lectura> = {}): Lectura => ({
  dispositivo: 'cel', libroId: 'abc', titulo: 'Solaris', autor: 'Lem', fecha: '2026-12-29', segundos: 600, fraccion: 0.1, capitulo: 'Uno', terminado: false, actualizado: 10, ...extra,
})

test('lo leído llega a Veya una vez y con el total del día', async () => {
  const { sincro, veya } = preparar()
  await sincro({ lecturas: [lectura()] })
  await sincro({ lecturas: [lectura()] })
  assert.deepEqual(veya.recibido, [[{ ref: 'abc', titulo: 'Solaris', autor: 'Lem', fecha: '2026-12-29', segundos: 600, fraccion: 0.1, capitulo: 'Uno', terminado: false, leido: 10 }], []])
})

test('dos dispositivos suman su tiempo y manda la posición del último', async () => {
  const { sincro, veya } = preparar()
  await sincro({ lecturas: [lectura({ actualizado: 50, fraccion: 0.4 })] })
  await sincro({ lecturas: [lectura({ dispositivo: 'tablet', segundos: 300, actualizado: 20, fraccion: 0.2 })] })
  const [a] = veya.recibido[1]
  assert.deepEqual([a.segundos, a.fraccion, a.leido], [900, 0.4, 50])
})

test('si Veya no contesta, la sincronización funciona igual y se avisa la próxima vez', async () => {
  const { sincro, veya } = preparar()
  veya.caida = true
  assert.equal('porElegir' in (await sincro({ lecturas: [lectura()] })), false)
  veya.caida = false
  veya.porElegir = ['Solaris']
  assert.deepEqual((await sincro({})).porElegir, ['Solaris'])
  assert.equal(veya.recibido[0].length, 1)
})

test('una versión vieja de la app (sin lecturas) y un Worker sin Veya siguen igual', async () => {
  const { sincro, env } = preparar()
  env.VEYA = undefined
  const p = { libroId: 'abc', cfi: 'epubcfi(/6/8)', fraccion: 0.3, actualizado: 5 }
  assert.deepEqual(await sincro({ progresos: [p] }), { progresos: [p], subrayados: [] })
})
