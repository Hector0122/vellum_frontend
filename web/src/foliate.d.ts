// Tipos mínimos de lo que usamos de foliate-js (no trae tipos propios).
declare module 'foliate-js/view.js' {
  export type Libro = {
    metadata?: { title?: unknown; author?: unknown; language?: unknown }
    toc?: { label: string; href: string; subitems?: unknown[] }[]
    getCover?: () => Promise<Blob | null>
  }
  export function makeBook(file: Blob): Promise<Libro>
  export type Ubicacion = { fraction: number; cfi: string; tocItem?: { label?: string } }
  export interface FoliateView extends HTMLElement {
    book: Libro
    renderer: HTMLElement & { setStyles?: (css: string) => void; next: () => Promise<void> }
    lastLocation?: Ubicacion
    open(book: Blob): Promise<void>
    close(): void
    init(o: { lastLocation?: string; showTextStart?: boolean }): Promise<void>
    goTo(target: string | number): Promise<unknown>
    goLeft(): Promise<void>
    goRight(): Promise<void>
    getCFI(index: number, range: Range): string
    addAnnotation(a: { value: string; color?: string }): Promise<unknown>
    deleteAnnotation(a: { value: string }): Promise<unknown>
  }
}
declare module 'foliate-js/overlayer.js' {
  export const Overlayer: { highlight: unknown }
}
declare module 'foliate-js/epubcfi.js' {
  export function compare(a: string, b: string): number
}
// zip.js viene dentro de foliate-js: lee una página sin descomprimir todo el tomo
declare module 'foliate-js/vendor/zip.js' {
  export type Entrada = { filename: string; directory: boolean; getData<T>(escribir: Escritor<T>): Promise<T> }
  export interface Escritor<T> { readonly _: T }
  export const BlobWriter: new (tipo?: string) => Escritor<Blob>
  export const TextWriter: new () => Escritor<string>
  export const BlobReader: new (b: Blob) => object
  export const ZipReader: new (lector: object) => { getEntries(): Promise<Entrada[]> }
  export function configure(o: { useWebWorkers?: boolean }): void
}
