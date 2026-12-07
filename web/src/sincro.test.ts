import assert from 'node:assert/strict'
import { test } from 'node:test'
import { limpiarPaquete, limpiarProgreso, limpiarSubrayado, masNuevos, type Subrayado } from './sincro.ts'

const s = (id: string, actualizado: number, extra: Partial<Subrayado> = {}): Subrayado => ({
  id, libroId: 'abc123', cfi: 'epubcfi(/6/4!/4/2,/1:0,/1:5)', color: '#8FD19E', texto: 'hola', nota: '', creado: 1, actualizado, ...extra,
})

test('masNuevos: baja lo que falta aquí o es más nuevo allá, incluidos los borrados', () => {
  const locales = [s('igual', 4), s('mas-nuevo-aqui', 9), s('mas-nuevo-alla', 2)]
  const remotos = [s('igual', 4), s('mas-nuevo-aqui', 1), s('mas-nuevo-alla', 7, { borrado: true }), s('solo-alla', 3)]
  assert.deepEqual(masNuevos(locales, remotos, x => x.id).map(x => [x.id, !!x.borrado]), [['mas-nuevo-alla', true], ['solo-alla', false]])
})

test('masNuevos: el progreso se compara por libro', () => {
  const p = (libroId: string, actualizado: number) => ({ libroId, cfi: 'x', fraccion: 0.5, actualizado })
  assert.deepEqual(masNuevos([p('a', 5), p('b', 5)], [p('a', 6), p('b', 4), p('c', 1)], x => x.libroId).map(x => x.libroId), ['a', 'c'])
})

test('limpiarSubrayado acepta lo válido, quita campos extra y rechaza lo raro', () => {
  assert.deepEqual(limpiarSubrayado({ ...s('a1', 2), extra: 'x', borrado: false }), s('a1', 2))
  assert.deepEqual(limpiarSubrayado(s('a1', 2, { borrado: true }))?.borrado, true)
  assert.equal(limpiarSubrayado({ ...s('a1', 2), id: undefined }), null, 'RegExp.test("undefined") no debe colarse')
  assert.equal(limpiarSubrayado(s('../x', 2)), null)
  assert.equal(limpiarSubrayado(s('a1', 2, { color: 'red;}' })), null)
  assert.equal(limpiarSubrayado({ ...s('a1', 2), actualizado: '2' }), null)
  assert.equal(limpiarSubrayado(s('a1', 2, { borrado: 'si' as never })), null)
  assert.equal(limpiarSubrayado(null), null)
})

test('limpiarProgreso exige libro, cfi y fracción entre 0 y 1', () => {
  const ok = { libroId: 'abc', cfi: 'epubcfi(/6/8)', fraccion: 0.3, actualizado: 5 }
  assert.deepEqual(limpiarProgreso({ ...ok, titulo: 'x' }), ok)
  assert.equal(limpiarProgreso({ ...ok, fraccion: 2 }), null)
  assert.equal(limpiarProgreso({ ...ok, libroId: 'A B' }), null)
})

test('limpiarPaquete descarta registros inválidos sin rechazar el resto', () => {
  assert.deepEqual(limpiarPaquete({ progresos: [{ libroId: 'x' }], subrayados: [s('a1', 2), { id: 3 }] }), { progresos: [], subrayados: [s('a1', 2)] })
  assert.equal(limpiarPaquete({ subrayados: [] }), null)
  assert.equal(limpiarPaquete('hola'), null)
})
