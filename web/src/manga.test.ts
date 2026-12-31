import assert from 'node:assert/strict'
import test from 'node:test'
import { deFicha, deNombre, estante, etiquetaDe, fraccionDe, limpiarManga, medidas, paginaDe, paginasDe, pliegos, serieIdDe, tituloDe, type Manga } from './manga.ts'

const manga = (x: Partial<Manga> = {}): Manga => ({
  id: 'a'.repeat(32), serie: 'Berserk', serieId: 'manga-berserk', tomo: 1, capitulo: null, autor: '', sentido: 'rtl', paginas: 200, anchas: [], tamano: 1000, actualizado: 1, ...x,
})

test('serie y tomo salen del nombre del archivo', () => {
  const casos: [string, string, number | null, number | null][] = [
    ['Berserk v03 (2004) (Digital) (Grupo).cbz', 'Berserk', 3, null],
    ['Berserk_Tomo_12_[Panini].cbz', 'Berserk', 12, null],
    ['BLAME! Vol. 06.cbz', 'BLAME!', 6, null],
    ['Blame! - T01.cbz', 'Blame!', 1, null],
    ['Berserk 03.cbz', 'Berserk', 3, null],
    ['Tomo 03 - Berserk.cbz', 'Berserk', 3, null],
    ['Berserk [Tomo 07].cbz', 'Berserk', 7, null],
    ['20th Century Boys v05.cbz', '20th Century Boys', 5, null],
    ['Uzumaki.cbz', 'Uzumaki', null, null],
    ['Uzumaki (Integral) (2021).cbz', 'Uzumaki', null, null],
    ['Berserk - Capítulo 364.cbz', 'Berserk', null, 364],
    ['Berserk v01 c003.5.cbz', 'Berserk', 1, 3.5],
    ['Vagabond #2.cbz', 'Vagabond', 2, null],
    ['Tomie.cbz', 'Tomie', null, null],
    ['Vinland Saga 01.cbz', 'Vinland Saga', 1, null],
    ['Akira 1984.cbz', 'Akira 1984', null, null],
  ]
  for (const [archivo, serie, tomo, capitulo] of casos) assert.deepEqual(deNombre(archivo), { serie, tomo, capitulo }, archivo)
})

test('la ficha ComicInfo dice serie, tomo, autor y sentido', () => {
  assert.deepEqual(
    deFicha('<ComicInfo><Series>Dr. Slump &amp; Arale</Series><Volume>4</Volume><Writer>Akira Toriyama</Writer><Manga>YesAndRightToLeft</Manga></ComicInfo>'),
    { serie: 'Dr. Slump & Arale', tomo: 4, autor: 'Akira Toriyama', sentido: 'rtl' })
  assert.deepEqual(deFicha('<ComicInfo><Volume>2004</Volume><Manga>No</Manga></ComicInfo>'), { sentido: 'ltr' })
  assert.deepEqual(deFicha('roto'), {})
})

test('las páginas van en orden natural y sin basura', () => {
  assert.deepEqual(paginasDe(['p10.jpg', 'p2.JPG', 'ComicInfo.xml', '__MACOSX/._p2.jpg', 'p1.png', 'cap/._x.jpg']), ['p1.png', 'p2.JPG', 'p10.jpg'])
})

test('mide las imágenes por su encabezado', () => {
  const png = new Uint8Array(24); png.set([0x89, 0x50, 0x4e, 0x47]); new DataView(png.buffer).setUint32(16, 1600); new DataView(png.buffer).setUint32(20, 1200)
  assert.deepEqual(medidas(png), { ancho: 1600, alto: 1200 })
  // APP0 de 4 bytes y luego SOF2 (progresivo)
  const jpg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xc2, 0, 11, 8, 0x04, 0xb0, 0x03, 0x20, 3, 0, 0])
  assert.deepEqual(medidas(jpg), { ancho: 800, alto: 1200 })
  assert.equal(medidas(jpg.slice(0, 9)), null)
  assert.equal(medidas(new Uint8Array(0)), null)
})

test('en doble la portada y las apaisadas van solas', () => {
  assert.deepEqual(pliegos(4, [], false), [[0], [1], [2], [3]])
  assert.deepEqual(pliegos(6, [], true), [[0], [1, 2], [3, 4], [5]])
  assert.deepEqual(pliegos(8, [4], true), [[0], [1, 2], [3], [4], [5, 6], [7]])
  assert.deepEqual(pliegos(0, [], true), [])
})

test('la posición se guarda como página', () => {
  assert.equal(paginaDe('p12', 200), 12)
  assert.equal(paginaDe('p500', 200), 199)
  assert.equal(paginaDe(undefined, 200), 0)
  assert.equal(paginaDe('epubcfi(/6/4)', 200), 0)
  assert.equal(fraccionDe(199, 200), 1)
  assert.equal(fraccionDe(0, 1), 1)
})

test('nombres y series', () => {
  assert.equal(etiquetaDe({ tomo: 1, capitulo: 3 }), 'Tomo 1, capítulo 3')
  assert.equal(tituloDe(manga({ tomo: 3 })), 'Berserk, tomo 3')
  assert.equal(tituloDe(manga({ tomo: null })), 'Berserk')
  assert.equal(serieIdDe('Blame!', 'x'), 'manga-blame')
  assert.equal(serieIdDe('Título Ñandú', 'x'), 'manga-titulo-nandu')
  assert.equal(serieIdDe('ベルセルク', 'abc'), 'manga-abc')
  assert.ok(/^[a-z0-9-]{1,64}$/.test(serieIdDe('a b '.repeat(60), 'x')))
})

test('la biblioteca junta los tomos de una serie', () => {
  const libros = [
    { creado: 1 },
    { creado: 2, manga: manga({ tomo: 10 }) },
    { creado: 3, manga: manga({ tomo: 2 }) },
    { creado: 4, abierto: 9, manga: manga({ tomo: null, serie: 'Uzumaki', serieId: 'manga-uzumaki' }) },
  ]
  const e = estante(libros)
  assert.equal(e.length, 3)
  assert.ok('libro' in e[0] && e[0].libro.manga?.serie === 'Uzumaki')
  assert.ok('tomos' in e[1])
  assert.deepEqual(e[1].tomos.map(t => t.manga?.tomo), [2, 10])
})

test('el Worker solo acepta fichas completas', () => {
  const m = manga({ anchas: [4, 9] })
  assert.deepEqual(limpiarManga({ ...m, extra: 1 }), m)
  for (const mal of [null, {}, { ...m, id: 'x' }, { ...m, sentido: 'abajo' }, { ...m, serie: ' ' }, { ...m, anchas: ['1'] }, { ...m, serieId: 'berserk' }, { ...m, tomo: '3' }])
    assert.equal(limpiarManga(mal), null)
})
