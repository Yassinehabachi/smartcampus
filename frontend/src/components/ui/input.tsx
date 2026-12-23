import * as React from 'react';
import { cn } from '@/lib/utils';

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type, ...props }, ref) => (
    <input type={type} ref={ref} {...props}
      className={cn('flex h-10 w-full rounded-md border border-border bg-card px-3 text-sm text-foreground transition-colors placeholder:text-muted-soft hover:border-foreground/20 focus-visible:border-foreground focus-visible:outline-none disabled:opacity-50', className)} />
  ),
);
Input.displayName = 'Input';
