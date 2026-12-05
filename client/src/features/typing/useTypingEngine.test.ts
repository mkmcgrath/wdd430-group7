import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useTypingEngine } from './useTypingEngine';

describe('useTypingEngine', () => {
  it('initializes the typing engine correctly', () => {
    const { result } = renderHook(() => useTypingEngine('Hello world'));

    expect(result.current.passage).toBe('Hello world');
    expect(result.current.input).toBe('');
    expect(result.current.position).toBe(0);
    expect(result.current.totalKeystrokes).toBe(0);
    expect(result.current.finished).toBe(false);
  });

  it('accepts correctly typed characters', () => {
    const { result } = renderHook(() => useTypingEngine('Hello world'));

    act(() => {
      result.current.handleInputChange('Hel');
    });

    expect(result.current.input).toBe('Hel');
    expect(result.current.position).toBe(3);
    expect(result.current.totalKeystrokes).toBe(3);
    expect(result.current.hasError).toBe(false);
  });

  it('detects incorrect characters', () => {
    const { result } = renderHook(() => useTypingEngine('Hello world'));

    act(() => {
      result.current.handleInputChange('Hex');
    });

    expect(result.current.input).toBe('Hex');
    expect(result.current.position).toBe(2);
    expect(result.current.hasError).toBe(true);
    expect(result.current.errorKeystrokes).toBe(1);
  });

  it('handles backspacing correctly', () => {
    const { result } = renderHook(() => useTypingEngine('Hello world'));

    act(() => {
      result.current.handleInputChange('Hell');
    });

    act(() => {
      result.current.handleInputChange('Hel');
    });

    expect(result.current.input).toBe('Hel');
    expect(result.current.position).toBe(3);
    expect(result.current.totalKeystrokes).toBe(4);
  });

  it('commits a word when the correct word and space are entered', () => {
    const { result } = renderHook(() => useTypingEngine('Hello world'));

    act(() => {
      result.current.handleInputChange('Hello');
    });

    act(() => {
      result.current.handleInputChange('Hello ');
    });

    expect(result.current.committed).toBe(6);
    expect(result.current.position).toBe(6);
    expect(result.current.input).toBe('');
  });

  it('finishes the passage when the last word is completed', () => {
    const { result } = renderHook(() => useTypingEngine('Hello'));

    act(() => {
      result.current.handleInputChange('Hello');
    });

    expect(result.current.finished).toBe(true);
    expect(result.current.position).toBe(5);
  });

  it('clears the current word when the input is emptied', () => {
    const { result } = renderHook(() => useTypingEngine('Hello world'));

    act(() => {
      result.current.handleInputChange('Hel');
    });

    act(() => {
      result.current.handleInputChange('');
    });

    expect(result.current.input).toBe('');
    expect(result.current.position).toBe(0);
    expect(result.current.committed).toBe(0);
  });

  it('allows correction after an incorrect character is removed', () => {
    const { result } = renderHook(() => useTypingEngine('Hello world'));

    act(() => {
      result.current.handleInputChange('Helx');
    });

    act(() => {
      result.current.handleInputChange('Hel');
    });

    act(() => {
      result.current.handleInputChange('Hello ');
    });

    expect(result.current.position).toBe(6);
    expect(result.current.hasError).toBe(false);
    expect(result.current.errorKeystrokes).toBe(1);
  });

  it('resets the engine when the passage changes', () => {
    const { result, rerender } = renderHook(({ passage }) => useTypingEngine(passage), {
      initialProps: { passage: 'Hello world' },
    });

    act(() => {
      result.current.handleInputChange('Hello ');
    });

    rerender({ passage: 'Goodbye world' });

    expect(result.current.passage).toBe('Goodbye world');
    expect(result.current.input).toBe('');
    expect(result.current.position).toBe(0);
    expect(result.current.totalKeystrokes).toBe(0);
    expect(result.current.finished).toBe(false);
  });

  it('deletes the current word with Ctrl+Backspace', () => {
    const { result } = renderHook(() => useTypingEngine('Hello world'));

    act(() => {
      result.current.handleInputChange('Hel');
    });

    const event = {
      key: 'Backspace',
      ctrlKey: true,
      altKey: false,
      preventDefault: vi.fn(),
    };

    act(() => {
      result.current.handleKeyDown(event);
    });

    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(result.current.input).toBe('');
    expect(result.current.position).toBe(0);
  });

  it('deletes the current word with Option+Backspace', () => {
    const { result } = renderHook(() => useTypingEngine('Hello world'));

    act(() => {
      result.current.handleInputChange('Hel');
    });

    const event = {
      key: 'Backspace',
      ctrlKey: false,
      altKey: true,
      preventDefault: vi.fn(),
    };

    act(() => {
      result.current.handleKeyDown(event);
    });

    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(result.current.input).toBe('');
    expect(result.current.position).toBe(0);
  });
});
