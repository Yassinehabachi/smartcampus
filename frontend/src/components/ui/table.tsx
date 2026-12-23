import * as React from 'react';
import { cn } from '@/lib/utils';

export const Table = ({ className, ...p }: React.HTMLAttributes<HTMLTableElement>) =>
  <div className="w-full overflow-x-auto">
    <table className={cn('w-full border-collapse text-sm [&_tbody_tr:hover]:bg-secondary/50', className)} {...p} />
  </div>;
export const TH = ({ className, ...p }: React.ThHTMLAttributes<HTMLTableCellElement>) =>
  <th className={cn('h-9 border-b border-border px-3 text-left text-[13px] font-medium text-muted-foreground', className)} {...p} />;
export const TD = ({ className, ...p }: React.TdHTMLAttributes<HTMLTableCellElement>) =>
  <td className={cn('border-b border-border/70 px-3 py-3 text-foreground', className)} {...p} />;
