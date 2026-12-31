import assert from 'node:assert/strict'
import { test } from 'node:test'
import { autoresDe, huella, huellaPorPartes, paraContinuar, textoDe } from './metadatos.ts'

test('textoDe acepta cadena, mapa por idioma o nada', () => {
  assert.equal(textoDe(' Pride and Prejudice '), 'Pride and Prejudice')
  assert.equal(textoDe({ fr: 'Les Misérables', en: 'The Miserables' }), 'Les Misérables')
  assert.equal(textoDe(null), '')
})

test('autoresDe une varios autores y salta los vacíos', () => {
  assert.equal(autoresDe([{ name: 'Jane Austen' }, { name: { en: 'Hugh Thomson' } }, { name: '' }]), 'Jane Austen, Hugh Thomson')
  assert.equal(autoresDe('Edgar Allan Poe'), 'Edgar Allan Poe')
  assert.equal(autoresDe(undefined), '')
})

test('paraContinuar elige el último abierto sin terminar', () => {
  const libros = [
    { id: 'nunca' },
    { id: 'viejo', abierto: 1, progreso: { fraccion: 0.3 } },
    { id: 'terminado', abierto: 9, progreso: { fraccion: 1 } },
    { id: 'reciente', abierto: 5, progreso: { fraccion: 0.1 } },
  ]
  assert.equal(paraContinuar(libros)?.id, 'reciente')
  assert.equal(paraContinuar([{ id: 'nunca' }]), undefined)
})

test('huella es estable y distingue archivos', async () => {
  const a = await huella(new TextEncoder().encode('libro a').buffer)
  assert.equal(a, await huella(new TextEncoder().encode('libro a').buffer))
  assert.notEqual(a, await huella(new TextEncoder().encode('libro b').buffer))
  assert.match(a, /^[0-9a-f]{32}$/)
})

test('huellaPorPartes es estable y cambia con cualquier pedazo', async () => {
  const h = await huellaPorPartes(new Blob(['abcdefgh']), 3)
  assert.match(h, /^[0-9a-f]{32}$/)
  assert.equal(await huellaPorPartes(new File(['abc', 'defgh'], 'otro.cbz'), 3), h)
  assert.notEqual(await huellaPorPartes(new Blob(['abcdefgx']), 3), h)
})
