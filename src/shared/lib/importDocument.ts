import { NativeModules } from 'react-native';
import ReactNativeBlobUtil from 'react-native-blob-util';
import { useLibraryStore } from '@/stores/libraryStore';
import { cachePath as epubCachePath } from './epubCache';
import { cachePath as documentCachePath } from './documentCache';
import { parseContainer, parseOpf } from './epubMetadata';
import type { Book } from '@/types';

const { fs } = ReactNativeBlobUtil;

// Android-only zip reader (android/.../VellumEpubModule.kt).
const VellumEpub = NativeModules.VellumEpub as
  | {
      readZipEntry(zipPath: string, entry: string): Promise<string | null>;
      extractZipEntry(zipPath: string, entry: string, dest: string): Promise<boolean>;
    }
  | undefined;

function fileTypeOf(name: string): Book['file_type'] {
  const ext = name.split('.').pop()?.toLowerCase();
  if (ext === 'pdf') return 'pdf';
  if (ext === 'md' || ext === 'markdown') return 'md';
  // Share/"Open with" intents only match application/epub+zip, and often
  // carry no file name at all.
  return 'epub';
}

function toPath(uri: string): string {
  return uri.startsWith('file://') ? decodeURI(uri.slice('file://'.length)) : uri;
}

async function waitForLibrary(): Promise<void> {
  // A cold-start "Open with" can land before the persisted library is
  // loaded; adding a book then would be overwritten by rehydration.
  if (useLibraryStore.persist.hasHydrated()) return;
  await new Promise<void>((resolve) => {
    const unsub = useLibraryStore.persist.onFinishHydration(() => {
      unsub();
      resolve();
    });
  });
}

async function readEpubMetadata(path: string, id: string) {
  if (!VellumEpub) return {};
  const container = await VellumEpub.readZipEntry(path, 'META-INF/container.xml');
  const opfPath = container && parseContainer(container);
  const opf = opfPath && (await VellumEpub.readZipEntry(path, opfPath));
  if (!opfPath || !opf) throw new Error('This file is not a valid EPUB');

  const meta = parseOpf(opf, opfPath);
  let coverUrl: string | undefined;
  if (meta.coverPath) {
    const ext = meta.coverPath.split('.').pop()?.toLowerCase() || 'img';
    const dest = `${path.slice(0, path.lastIndexOf('/'))}/${id}.cover.${ext}`;
    try {
      if (await VellumEpub.extractZipEntry(path, meta.coverPath, dest)) {
        coverUrl = `file://${dest}`;
      }
    } catch {
      // A missing cover is not worth failing the import over.
    }
  }
  return { title: meta.title, author: meta.author, coverUrl };
}

/**
 * Copies a picked or shared file into app storage and adds it to the
 * on-device library. EPUB title/author/cover come from the book's own
 * metadata; PDF/Markdown fall back to the file name. If a book with the same
 * title is already in the library, the copy is discarded and the existing
 * book is returned with `duplicate: true`.
 */
export async function importDocument(
  uri: string,
  fileName?: string | null,
): Promise<{ book: Book; duplicate: boolean }> {
  const fileType = fileTypeOf(fileName ?? '');
  const id = `local_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const dest =
    fileType === 'epub' ? epubCachePath(id) : documentCachePath(id, fileType);
  const dir = dest.slice(0, dest.lastIndexOf('/'));
  if (!(await fs.isDir(dir))) await fs.mkdir(dir);
  await fs.cp(toPath(uri), dest);

  let meta: { title?: string; author?: string; coverUrl?: string } = {};
  try {
    if (fileType === 'epub') meta = await readEpubMetadata(dest, id);
  } catch (e) {
    await fs.unlink(dest).catch(() => {});
    throw e;
  }

  await waitForLibrary();
  const title =
    meta.title ||
    fileName?.replace(/\.(epub|pdf|md|markdown)$/i, '') ||
    'Untitled';
  const existing = useLibraryStore
    .getState()
    .books.find(
      (b) => b.file_type === fileType && b.title.toLowerCase() === title.toLowerCase(),
    );
  if (existing) {
    await fs.unlink(dest).catch(() => {});
    if (meta.coverUrl) await fs.unlink(toPath(meta.coverUrl)).catch(() => {});
    return { book: existing, duplicate: true };
  }

  const book: Book = {
    id,
    user_id: '',
    title,
    author: meta.author,
    cover_url: meta.coverUrl,
    file_url: `file://${dest}`,
    file_type: fileType,
    status: 'unread',
    genres: [],
    progress_percent: 0,
    current_page: 0,
    created_at: new Date().toISOString(),
  };
  useLibraryStore.getState().addBook(book);
  return { book, duplicate: false };
}

/** Deletes a book's local file and extracted cover. */
export async function removeLocalFiles(book: Book): Promise<void> {
  const paths = [
    book.file_type === 'epub' ? epubCachePath(book.id) : documentCachePath(book.id, book.file_type),
  ];
  if (book.cover_url?.startsWith('file://')) paths.push(toPath(book.cover_url));
  await Promise.all(paths.map((p) => fs.unlink(p).catch(() => {})));
}
