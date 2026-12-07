/**
 * Pure parsers for the two XML files that describe an EPUB: the container
 * (META-INF/container.xml, points at the OPF package file) and the OPF
 * (title, author, cover). Regex-based on purpose: we only need a handful of
 * fields and there is no XML parser in the React Native runtime.
 */

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

function decode(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code =
        e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e] ?? m;
  });
}

function attr(tag: string, name: string): string | undefined {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i'));
  return m ? decode(m[2] ?? m[3]) : undefined;
}

function elementText(xml: string, tag: string): string | undefined {
  const m = xml.match(
    new RegExp(`<(?:[\\w-]+:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${tag}>`, 'i'),
  );
  if (!m) return undefined;
  const text = decode(m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ''))
    .replace(/\s+/g, ' ')
    .trim();
  return text || undefined;
}

function resolvePath(baseFile: string, href: string): string {
  let rel = href.split('#')[0];
  try {
    rel = decodeURIComponent(rel);
  } catch {}
  const dir = baseFile.includes('/') ? baseFile.slice(0, baseFile.lastIndexOf('/')) : '';
  const out: string[] = [];
  for (const part of `${dir}/${rel}`.split('/')) {
    if (part === '..') out.pop();
    else if (part && part !== '.') out.push(part);
  }
  return out.join('/');
}

/** Path of the OPF package file inside the zip, or null if not an EPUB container. */
export function parseContainer(xml: string): string | null {
  const rootfile = xml.match(/<(?:[\w-]+:)?rootfile\s[^>]*>/i);
  return (rootfile && attr(rootfile[0], 'full-path')) || null;
}

export interface EpubMetadata {
  title?: string;
  author?: string;
  /** Zip entry path of the cover image. */
  coverPath?: string;
}

export function parseOpf(xml: string, opfPath: string): EpubMetadata {
  const items = xml.match(/<(?:[\w-]+:)?item\s[^>]*>/gi) ?? [];
  const metas = xml.match(/<(?:[\w-]+:)?meta\s[^>]*>/gi) ?? [];

  // EPUB 3: properties="cover-image"; EPUB 2: <meta name="cover" content="<item id>">;
  // otherwise any image item whose id mentions "cover".
  const coverId = attr(metas.find((m) => attr(m, 'name') === 'cover') ?? '', 'content');
  const isImage = (t: string) => (attr(t, 'media-type') ?? '').startsWith('image/');
  const cover =
    items.find((t) => /(^|\s)cover-image(\s|$)/.test(attr(t, 'properties') ?? '')) ??
    (coverId ? items.find((t) => attr(t, 'id') === coverId && isImage(t)) : undefined) ??
    items.find((t) => isImage(t) && /cover/i.test(attr(t, 'id') ?? ''));
  const href = cover && attr(cover, 'href');

  return {
    title: elementText(xml, 'title'),
    author: elementText(xml, 'creator'),
    coverPath: href ? resolvePath(opfPath, href) : undefined,
  };
}
