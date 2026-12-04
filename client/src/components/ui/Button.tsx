import type { ComponentProps } from 'react';
import { cx } from '../../lib/cx';

const VARIANT_CLASSES = {
  primary: 'bg-blue-700 text-white hover:bg-blue-800',
  secondary: 'border border-slate-300 bg-white text-slate-900 hover:bg-slate-50',
  danger: 'bg-red-700 text-white hover:bg-red-800',
  ghost: 'text-slate-800 hover:bg-slate-100',
} as const satisfies Record<string, string>;

const SIZE_CLASSES = {
  sm: 'h-9 px-3 text-sm',
  md: 'h-11 px-4 text-base',
} as const satisfies Record<string, string>;

export type ButtonVariant = keyof typeof VARIANT_CLASSES;
export type ButtonSize = keyof typeof SIZE_CLASSES;

export type ButtonStyleOptions = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
};

/** Button classes, also for links that should look like buttons (`<Link className={…}>`). */
export const buttonClasses = ({
  variant = 'primary',
  size = 'md',
  className,
}: ButtonStyleOptions = {}): string =>
  cx(
    'inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors',
    'disabled:cursor-not-allowed disabled:opacity-60',
    VARIANT_CLASSES[variant],
    SIZE_CLASSES[size],
    className,
  );

export type ButtonProps = ComponentProps<'button'> & Omit<ButtonStyleOptions, 'className'>;

export function Button({ variant, size, className, type = 'button', ...rest }: ButtonProps) {
  // `type` defaults to "button" so a Button inside a form never submits it by accident.
  return <button type={type} className={buttonClasses({ variant, size, className })} {...rest} />;
}
