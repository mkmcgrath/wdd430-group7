import { useId, type ComponentProps } from 'react';
import { cx } from '../../lib/cx';

export type TextFieldProps = ComponentProps<'input'> & {
  label: string;
  /** Help text shown under the label and linked with `aria-describedby`. */
  hint?: string;
  /** Validation message. Marks the input `aria-invalid` and links the message. */
  error?: string;
};

/** Labelled input with hint and error wiring (§15.4, NFR-A11Y-9). */
export function TextField({
  label,
  hint,
  error,
  id,
  className,
  'aria-describedby': extraDescribedBy,
  ...inputProps
}: TextFieldProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const describedBy = [hintId, errorId, extraDescribedBy].filter(Boolean).join(' ');

  return (
    <div className={cx('flex flex-col gap-1', className)}>
      <label htmlFor={inputId} className="font-medium text-slate-900">
        {label}
      </label>
      {hint && (
        <p id={hintId} className="text-sm text-slate-600">
          {hint}
        </p>
      )}
      <input
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className={cx(
          'h-11 rounded-md border bg-white px-3 text-base text-slate-900',
          error ? 'border-red-700' : 'border-slate-400',
        )}
        {...inputProps}
      />
      {error && (
        <p id={errorId} className="text-sm font-medium text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
