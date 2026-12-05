import {
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type ComponentProps,
  type CompositionEvent,
  type DragEvent,
} from 'react';
import { flushSync } from 'react-dom';
import { cx } from '../../lib/cx';

export const TYPING_ERROR_MESSAGE = 'Correct the mistake before continuing.';

export type TypingInputProps = Omit<
  ComponentProps<'input'>,
  | 'type'
  | 'value'
  | 'onChange'
  | 'autoComplete'
  | 'autoCorrect'
  | 'autoCapitalize'
  | 'spellCheck'
  | 'aria-invalid'
  | 'aria-describedby'
  | 'onPaste'
  | 'onDrop'
  | 'onDragOver'
  | 'onCompositionStart'
  | 'onCompositionEnd'
  | 'onCompositionUpdate'
> & {
  /** Visible label (NFR-A11Y-5). Not a placeholder. */
  label: string;
  value: string;
  onChange: (value: string) => void;
  /**
   * True when the current word has a mismatch (§7.1).
   * Pass `hasTypingError(passage, committed, value)`.
   */
  invalid?: boolean;
};

/**
 * Labelled current-word field (NFR-A11Y-4, NFR-A11Y-5, §7.1).
 * Paste and drop are blocked. IME text is reported once, when composition ends.
 */
export function TypingInput({
  label,
  value,
  onChange,
  invalid = false,
  id,
  className,
  disabled,
  ...rest
}: TypingInputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const errorId = invalid ? `${inputId}-error` : undefined;
  const composingRef = useRef(false);
  // `compositionend` and the input event after it carry the same text. Report it once.
  const inflight = useRef<string | null>(null);
  const [composing, setComposing] = useState(false);
  const [draft, setDraft] = useState(value);

  function report(next: string) {
    if (next === value || next === inflight.current) return;
    inflight.current = next;
    onChange(next);
    queueMicrotask(() => {
      inflight.current = null;
    });
  }

  function handleCompositionStart(event: CompositionEvent<HTMLInputElement>) {
    composingRef.current = true;
    flushSync(() => {
      setDraft(event.currentTarget.value);
      setComposing(true);
    });
  }

  function handleCompositionEnd(event: CompositionEvent<HTMLInputElement>) {
    composingRef.current = false;
    setComposing(false);
    report(event.currentTarget.value);
  }

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const next = event.currentTarget.value;
    if (composingRef.current) {
      setDraft(next);
      return;
    }
    report(next);
  }

  function preventInsert(event: ClipboardEvent<HTMLInputElement> | DragEvent<HTMLInputElement>) {
    event.preventDefault();
  }

  return (
    <div className={cx('flex flex-col gap-1', className)}>
      <label htmlFor={inputId} className="font-medium text-slate-900">
        {label}
      </label>
      <input
        {...rest}
        id={inputId}
        type="text"
        value={composing ? draft : value}
        disabled={disabled}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={errorId}
        onCompositionStart={handleCompositionStart}
        onCompositionEnd={handleCompositionEnd}
        onChange={handleChange}
        onPaste={preventInsert}
        onDrop={preventInsert}
        onDragOver={preventInsert}
        className={cx(
          'h-11 w-full rounded-md border bg-white px-3 font-mono text-base text-slate-900',
          invalid ? 'border-red-700' : 'border-slate-400',
          'disabled:cursor-not-allowed disabled:opacity-60',
        )}
      />
      {invalid && (
        <p id={errorId} className="text-sm font-medium text-red-700">
          {TYPING_ERROR_MESSAGE}
        </p>
      )}
    </div>
  );
}
