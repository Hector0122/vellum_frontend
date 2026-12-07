import { parseContainer, parseOpf } from '../epubMetadata';

describe('parseContainer', () => {
  it('returns the OPF path', () => {
    const xml = `<?xml version="1.0"?>
      <container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
        <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
      </container>`;
    expect(parseContainer(xml)).toBe('OEBPS/content.opf');
  });

  it('returns null when there is no rootfile', () => {
    expect(parseContainer('<container/>')).toBeNull();
  });
});

describe('parseOpf', () => {
  it('reads EPUB 3 title, author and cover-image, resolving the cover path', () => {
    const opf = `<package xmlns:dc="http://purl.org/dc/elements/1.1/">
      <metadata>
        <dc:title id="t">Pride &amp; Prejudice</dc:title>
        <dc:creator id="c">Jane
          Austen</dc:creator>
      </metadata>
      <manifest>
        <item id="img" href="../images/cover%20art.jpg" media-type="image/jpeg" properties="cover-image"/>
      </manifest></package>`;
    expect(parseOpf(opf, 'OEBPS/text/content.opf')).toEqual({
      title: 'Pride & Prejudice',
      author: 'Jane Austen',
      coverPath: 'OEBPS/images/cover art.jpg',
    });
  });

  it('falls back to the EPUB 2 <meta name="cover"> item', () => {
    const opf = `<package><metadata>
        <dc:title>Moby Dick</dc:title>
        <meta content="item7" name="cover"/>
      </metadata><manifest>
        <item href="title.xhtml" id="cover-page" media-type="application/xhtml+xml"/>
        <item href="img/front.png" id="item7" media-type="image/png"/>
      </manifest></package>`;
    expect(parseOpf(opf, 'content.opf')).toEqual({
      title: 'Moby Dick',
      author: undefined,
      coverPath: 'img/front.png',
    });
  });

  it('returns no fields for an empty package', () => {
    expect(parseOpf('<package/>', 'content.opf')).toEqual({
      title: undefined,
      author: undefined,
      coverPath: undefined,
    });
  });
});
