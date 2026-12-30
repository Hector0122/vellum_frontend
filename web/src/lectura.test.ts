import assert from 'node:assert/strict'
import { test } from 'node:test'
import { claveDe, cronometro, fechaDe, limpiarLecturas, llegoAlFinal, porGuardar, porMandar, sumar, TOPE, type Lectura } from './lectura.ts'

const MIN = 60_000
const t0 = new Date(2026, 11, 29, 21, 0).getTime()
const libro = { dispositivo: 'cel', libroId: 'abc', titulo: 'Solaris', autor: 'Lem' }
const en = (fraccion: number) => ({ fraccion, capitulo: 'Uno' })

test('cronometro: cuenta entre páginas, con tope si dejas el libro abierto, y no cuenta en pausa', () => {
  const r = cronometro()
  assert.equal(r.mover(0), 0)
  assert.equal(r.mover(2 * MIN), 2 * MIN)
  assert.equal(r.mover(60 * MIN), TOPE)
  assert.equal(r.pausar(61 * MIN), MIN)
  assert.equal(r.mover(200 * MIN), 0, 'al volver empieza de cero')
  assert.equal(r.mover(100 * MIN), 0, 'un reloj que retrocede no resta')
})

test('sumar: un total por libro y día, que cambia de día a medianoche', () => {
  let l = sumar([], libro, 0, en(0.1), false, t0)
  assert.deepEqual(l, [], 'solo abrirlo no es leer')
  l = sumar(l, libro, MIN, en(0.1), false, t0)
  l = sumar(l, libro, MIN, en(0.2), true, t0 + MIN)
  l = sumar(l, libro, MIN, en(0.3), false, t0 + 4 * 60 * MIN)
  assert.deepEqual(l.map(x => [x.fecha, x.segundos, x.fraccion, x.terminado]), [['2026-12-29', 120, 0.2, true], ['2026-12-30', 60, 0.3, false]])
})

test('llegoAlFinal: pasando páginas sí, saltando desde el índice o abriéndolo ahí no', () => {
  assert.equal(llegoAlFinal(0.97, 1), true)
  assert.equal(llegoAlFinal(0.3, 1), false)
  assert.equal(llegoAlFinal(undefined, 1), false)
  assert.equal(llegoAlFinal(1, 1), false)
})

test('porMandar y porGuardar: manda lo nuevo, guarda lo de hoy y lo que falta', () => {
  const x = (fecha: string, segundos: number, actualizado: number): Lectura => ({ ...libro, fecha, segundos, fraccion: 0, capitulo: '', terminado: false, actualizado })
  const ayer = x('2026-12-28', 90, 5), hoy = x('2026-12-29', 90, 9), ojeada = x('2026-12-27', 10, 3)
  const todas = [ayer, hoy, ojeada]
  assert.deepEqual(porMandar(todas, {}), [ayer, hoy])
  assert.deepEqual(porMandar(todas, { [claveDe(ayer)]: 5, [claveDe(hoy)]: 8 }), [hoy])
  assert.deepEqual(porGuardar(todas, { [claveDe(ayer)]: 5, [claveDe(hoy)]: 9 }, '2026-12-29'), [hoy])
  assert.deepEqual(porGuardar(todas, {}, '2026-12-29'), [ayer, hoy])
})

test('limpiarLecturas descarta lo raro y recorta', () => {
  const ok = { ...libro, fecha: fechaDe(t0), segundos: 61.6, fraccion: 0.5, capitulo: ' Uno ', terminado: false, actualizado: 5 }
  assert.deepEqual(limpiarLecturas([{ ...ok, extra: 1 }]), [{ ...ok, segundos: 62, capitulo: 'Uno' }])
  for (const mal of [{ fraccion: 2 }, { fecha: 'hoy' }, { titulo: '' }, { segundos: -1 }, { terminado: 1 }, { libroId: '../x' }])
    assert.deepEqual(limpiarLecturas([{ ...ok, ...mal }]), [])
  assert.deepEqual(limpiarLecturas(undefined), [])
})
