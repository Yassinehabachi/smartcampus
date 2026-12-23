import * as React from 'react';
import { cn } from '@/lib/utils';

/** Page title block: 28px semibold, tight tracking, one muted line, actions on the right. */
export function PageHeader({ title, description, actions, className, titleClassName }: {
  title: string;
  titleClassName?: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <header className={cn('flex min-w-0 flex-wrap items-start justify-between gap-4', className)}>
      <div className="min-w-0">
        <h1 className={cn('text-[26px] font-semibold leading-8 tracking-display md:text-[28px]', titleClassName)}>{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex min-w-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
