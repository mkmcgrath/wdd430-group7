import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TYPING_ERROR_MESSAGE, TypingInput } from './TypingInput';

const LABEL = 'Type the current word';

describe('TypingInput', () => {
  it('has a visible label and the typing attributes from §7.1', () => {
    render(<TypingInput label={LABEL} value="" onChange={vi.fn()} />);

    const label = screen.getByText(LABEL);
    expect(label.tagName).toBe('LABEL');
    expect(label.className).not.toContain('sr-only');

    const input = screen.getByLabelText(LABEL);
    expect(input.getAttribute('type')).toBe('text');
    expect(input.getAttribute('autocomplete')).toBe('off');
    expect(input.getAttribute('autocorrect')).toBe('off');
    expect(input.getAttribute('autocapitalize')).toBe('off');
    expect(input.getAttribute('spellcheck')).toBe('false');
    expect(input.hasAttribute('aria-invalid')).toBe(false);
    expect(input.hasAttribute('aria-describedby')).toBe(false);
  });

  it('marks a mismatch invalid and links the visible message (NFR-A11Y-4)', () => {
    render(<TypingInput label={LABEL} value="hx" onChange={vi.fn()} invalid />);

    const input = screen.getByLabelText(LABEL);
    const message = screen.getByText(TYPING_ERROR_MESSAGE);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe(message.id);
    expect(message.className).not.toContain('sr-only');
  });

  it('reports typed text and blocks paste and drop', () => {
    const onChange = vi.fn();
    render(<TypingInput label={LABEL} value="" onChange={onChange} />);
    const input = screen.getByLabelText(LABEL);

    fireEvent.change(input, { target: { value: 'h' } });
    expect(onChange).toHaveBeenCalledWith('h');

    onChange.mockClear();
    expect(fireEvent.paste(input)).toBe(false);
    expect(fireEvent.drop(input)).toBe(false);
    expect(fireEvent.dragOver(input)).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('holds IME text until composition ends, then reports it once (§7.1)', () => {
    const onChange = vi.fn();
    render(<TypingInput label={LABEL} value="" onChange={onChange} />);
    const input = screen.getByLabelText(LABEL);

    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: 'に' } });
    expect(onChange).not.toHaveBeenCalled();
    if (!(input instanceof HTMLInputElement)) throw new Error('expected an input');
    expect(input.value).toBe('に');

    fireEvent.compositionEnd(input);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('に');
  });

  it('can be disabled', () => {
    render(<TypingInput label={LABEL} value="" onChange={vi.fn()} disabled />);
    expect(screen.getByLabelText(LABEL).hasAttribute('disabled')).toBe(true);
  });
});
