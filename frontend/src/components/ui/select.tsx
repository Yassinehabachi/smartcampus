import * as React from 'react';
import { cn } from '@/lib/utils';

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, ...props }, ref) => (
    <select ref={ref} {...props}
      className={cn('flex h-10 w-full appearance-none rounded-md border border-border bg-card px-3 text-sm text-foreground transition-colors hover:border-foreground/20 focus-visible:border-foreground focus-visible:outline-none', className)} />
  ),
);
Select.displayName = 'Select';
