import * as React from 'react';
import { cn } from '@/lib/utils';

/** White surface, 1px hairline, 12px radius, no shadow (docs/DESIGN.md). */
export const Card = ({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) =>
  <div className={cn('min-w-0 rounded-lg border border-border bg-card text-card-foreground', className)} {...p} />;
export const CardHeader = ({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) =>
  <div className={cn('flex flex-col gap-1 p-5 md:p-6', className)} {...p} />;
export const CardTitle = ({ className, ...p }: React.HTMLAttributes<HTMLHeadingElement>) =>
  <h3 className={cn('text-[15px] font-semibold leading-6 tracking-[-0.01em]', className)} {...p} />;
export const CardContent = ({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) =>
  <div className={cn('p-5 pt-0 md:p-6 md:pt-0', className)} {...p} />;
