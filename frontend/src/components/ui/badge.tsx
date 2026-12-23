import * as React from 'react';
import { cn } from '@/lib/utils';

/** Pill label: soft neutral fill, ink text, 13px medium (docs/DESIGN.md badge-pill). */
export const Badge = ({ className, ...p }: React.HTMLAttributes<HTMLSpanElement>) =>
  <span className={cn('inline-flex items-center rounded-full border border-border bg-secondary px-2.5 py-0.5 text-[13px] font-medium leading-5 text-foreground', className)} {...p} />;
