import { describe, expect, it } from 'vitest';
import { createTypingState, typingReducer } from './typingReducer.js';
import { ERROR_BUFFER_MAX } from '@keyclashr/shared';

describe('typingReducer', () => {
  it('initializes the typing state correctly', () => {
    const state = createTypingState('Hello world');

    expect(state.position).toBe(0);
    expect(state.committed).toBe(0);
    expect(state.input).toBe('');
    expect(state.totalKeystrokes).toBe(0);
    expect(state.errorKeystrokes).toBe(0);
    expect(state.hasError).toBe(false);
    expect(state.finished).toBe(false);
  });

  it('advances position when typing correctly', () => {
    const state = createTypingState('Hello world');

    const result = typingReducer(state, {
      type: 'INSERT',
      text: 'Hel',
    });

    expect(result.position).toBe(3);
    expect(result.totalKeystrokes).toBe(3);
    expect(result.errorKeystrokes).toBe(0);
    expect(result.hasError).toBe(false);
  });

  it('detects incorrect characters', () => {
    const state = createTypingState('Hello world');

    const result = typingReducer(state, {
      type: 'INSERT',
      text: 'Helx',
    });

    expect(result.position).toBe(3);
    expect(result.totalKeystrokes).toBe(4);
    expect(result.errorKeystrokes).toBe(1);
    expect(result.hasError).toBe(true);
  });

  it('removes an incorrect character with backspace', () => {
    const state = typingReducer(createTypingState('Hello world'), { type: 'INSERT', text: 'Helx' });

    const result = typingReducer(state, {
      type: 'BACKSPACE',
    });

    expect(result.input).toBe('Hel');
    expect(result.position).toBe(3);
    expect(result.hasError).toBe(false);
    expect(result.totalKeystrokes).toBe(4);
    expect(result.errorKeystrokes).toBe(1);
  });

  it('commits a correct word when space is pressed', () => {
    const result = typingReducer(createTypingState('Hello world'), {
      type: 'INSERT',
      text: 'Hello ',
    });

    expect(result.committed).toBe(6);
    expect(result.position).toBe(6);
    expect(result.input).toBe('');
    expect(result.totalKeystrokes).toBe(6);
  });

  it('rejects an early space as an error', () => {
    const result = typingReducer(createTypingState('Hello world'), {
      type: 'INSERT',
      text: 'Hel ',
    });

    expect(result.committed).toBe(0);
    expect(result.position).toBe(3);
    expect(result.hasError).toBe(true);
    expect(result.errorKeystrokes).toBe(1);
  });

  it('prevents backspacing into committed words', () => {
    const state = typingReducer(createTypingState('Hello world'), {
      type: 'INSERT',
      text: 'Hello ',
    });

    const result = typingReducer(state, {
      type: 'BACKSPACE',
    });

    expect(result.position).toBe(6);
    expect(result.committed).toBe(6);
    expect(result.input).toBe('');
  });

  it('deletes the current word', () => {
    const state = typingReducer(createTypingState('Hello world'), {
      type: 'INSERT',
      text: 'Hello wor',
    });

    const result = typingReducer(state, {
      type: 'DELETE_WORD',
    });

    expect(result.input).toBe('');
    expect(result.position).toBe(6);
    expect(result.committed).toBe(6);
  });

  it('finishes the passage without a trailing space', () => {
    const result = typingReducer(createTypingState('Hello world'), {
      type: 'INSERT',
      text: 'Hello world',
    });

    expect(result.finished).toBe(true);
    expect(result.position).toBe(11);
    expect(result.hasError).toBe(false);
  });

  it('resets the typing engine', () => {
    const state = typingReducer(createTypingState('Hello world'), { type: 'INSERT', text: 'Helx' });

    const result = typingReducer(state, {
      type: 'RESET',
      passage: 'New passage',
    });

    expect(result).toEqual(createTypingState('New passage'));
  });

  it('counts every character after an unresolved error', () => {
    const result = typingReducer(createTypingState('Hello world'), {
      type: 'INSERT',
      text: 'Hexlo',
    });

    expect(result.position).toBe(2);
    expect(result.totalKeystrokes).toBe(5);
    expect(result.errorKeystrokes).toBe(3);
    expect(result.hasError).toBe(true);
  });

  it('enforces the error buffer limit', () => {
    const result = typingReducer(createTypingState('Hello world'), {
      type: 'INSERT',
      text: 'x'.repeat(ERROR_BUFFER_MAX + 5),
    });

    expect(result.input.length).toBe(ERROR_BUFFER_MAX);
    expect(result.totalKeystrokes).toBe(ERROR_BUFFER_MAX);
    expect(result.errorKeystrokes).toBe(ERROR_BUFFER_MAX);
    expect(result.position).toBe(0);
  });

  it('allows correct typing after fixing an error', () => {
    const state = typingReducer(createTypingState('Hello world'), { type: 'INSERT', text: 'Helx' });

    const corrected = typingReducer(state, {
      type: 'BACKSPACE',
    });

    const result = typingReducer(corrected, {
      type: 'INSERT',
      text: 'lo ',
    });

    expect(result.position).toBe(6);
    expect(result.hasError).toBe(false);
    expect(result.errorKeystrokes).toBe(1);
    expect(result.totalKeystrokes).toBe(7);
  });

  it('ignores input after passage completion', () => {
    const state = typingReducer(createTypingState('Hello'), { type: 'INSERT', text: 'Hello' });

    const result = typingReducer(state, {
      type: 'INSERT',
      text: ' extra',
    });

    expect(result).toEqual(state);
  });

  it('decreases position when backspacing a correct character', () => {
    const state = typingReducer(createTypingState('Hello world'), { type: 'INSERT', text: 'Hel' });

    const result = typingReducer(state, {
      type: 'BACKSPACE',
    });

    expect(result.position).toBe(2);
    expect(result.totalKeystrokes).toBe(3);
    expect(result.errorKeystrokes).toBe(0);
  });

  it('handles an empty passage', () => {
    const state = createTypingState('');

    expect(state.finished).toBe(true);
    expect(state.position).toBe(0);
  });
});
