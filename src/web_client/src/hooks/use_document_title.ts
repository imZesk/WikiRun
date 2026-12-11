import { useEffect } from 'react';

/** "Title · WikiRun" while the page is mounted. */
export function use_document_title(title: string | null | undefined): void {
  useEffect(() => {
    document.title = title ? `${title} · WikiRun` : 'WikiRun';
  }, [title]);
}
