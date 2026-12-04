import type { ComponentProps } from 'react';
import { cx } from '../../lib/cx';

export function Card({ className, ...rest }: ComponentProps<'div'>) {
  return (
    <div
      className={cx('rounded-lg border border-slate-200 bg-white p-6 shadow-sm', className)}
      {...rest}
    />
  );
}
