import { useMemo } from 'react';
import { useHighlightStore } from '@/stores/highlightStore';
import { useNoteStore } from '@/stores/noteStore';
import { useBookmarkStore } from '@/stores/bookmarkStore';

/**
 * The stores hold every book's highlights/notes/bookmarks (they are the
 * on-device source of truth); readers only want the open book's.
 */
export function useBookAnnotations(bookId: string) {
  const allHighlights = useHighlightStore((s) => s.highlights);
  const allNotes = useNoteStore((s) => s.notes);
  const allBookmarks = useBookmarkStore((s) => s.bookmarks);
  const highlights = useMemo(
    () => allHighlights.filter((h) => h.book_id === bookId),
    [allHighlights, bookId],
  );
  const notes = useMemo(
    () => allNotes.filter((n) => n.book_id === bookId),
    [allNotes, bookId],
  );
  const bookmarks = useMemo(
    () => allBookmarks.filter((b) => b.book_id === bookId),
    [allBookmarks, bookId],
  );
  return { highlights, notes, bookmarks };
}
