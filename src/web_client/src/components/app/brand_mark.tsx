import { cn } from '@/lib/utils';

/** WikiRun mark: the Wikipedia puzzle globe (shown to refer to Wikipedia) next to the WikiRun wordmark. */
export function BrandMark({ className, wordmark = true }: { className?: string; wordmark?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <img src="/images/wikipedia_globe.png" alt="" width={164} height={162} className="size-7 shrink-0" aria-hidden="true" />
      {wordmark ? (
        <span className="font-heading text-lg font-semibold leading-none tracking-tight text-foreground">
          Wiki<span className="text-brand">Run</span>
        </span>
      ) : null}
    </span>
  );
}
