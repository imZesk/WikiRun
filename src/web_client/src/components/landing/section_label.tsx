import type { ReactNode } from 'react';

/** The quiet sentence-case label above a landing section: plain muted text, no chip around it. */
export function SectionLabel({ children }: { children: ReactNode }) {
  return <p className="eyebrow self-start">{children}</p>;
}
