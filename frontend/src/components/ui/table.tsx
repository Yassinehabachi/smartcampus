import * as React from 'react';
import { cn } from '@/lib/utils';

export const Table = ({ className, ...p }: React.HTMLAttributes<HTMLTableElement>) =>
  <div className="w-full overflow-auto"><table className={cn('w-full text-sm', className)} {...p} /></div>;
export const TH = ({ className, ...p }: React.ThHTMLAttributes<HTMLTableCellElement>) =>
  <th className={cn('h-10 px-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground', className)} {...p} />;
export const TD = ({ className, ...p }: React.TdHTMLAttributes<HTMLTableCellElement>) =>
  <td className={cn('border-t px-3 py-3', className)} {...p} />;
