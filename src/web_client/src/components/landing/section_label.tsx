import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';

/** The quiet sentence-case label above a landing section: a squared modern badge, never a pill. */
export function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <Badge appearance="modern" size="lg" className="self-start">
      {children}
    </Badge>
  );
}
