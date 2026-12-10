import type { ProgressPayload } from '@keyclashr/shared';
import { useCallback, useEffect, useReducer, type KeyboardEvent } from 'react';

import { createTypingState, typingReducer } from './typingReducer';

export function useTypingEngine(passage: string, resume?: ProgressPayload) {
  const [state, dispatch] = useReducer(typingReducer, { passage, resume }, (initial) =>
    createTypingState(initial.passage, initial.resume),
  );

  // Handles new characters and normal backspacing.
  const handleInputChange = useCallback(
    (value: string) => {
      const previousInput = state.input;

      if (value === previousInput) return;

      // Handle newly typed characters.
      if (value.startsWith(previousInput)) {
        const newCharacters = value.slice(previousInput.length);

        dispatch({
          type: 'INSERT',
          text: newCharacters,
        });

        return;
      }

      // Handle characters removed from the end.
      if (previousInput.startsWith(value)) {
        const removedCharacters = previousInput.length - value.length;

        for (let index = 0; index < removedCharacters; index += 1) {
          dispatch({ type: 'BACKSPACE' });
        }
      }
    },
    [state.input],
  );

  // Handles Ctrl+Backspace and Option+Backspace.
  const handleKeyDown = useCallback(
    (
      event: Pick<KeyboardEvent<HTMLInputElement>, 'key' | 'ctrlKey' | 'altKey' | 'preventDefault'>,
    ) => {
      if (event.key === 'Backspace' && (event.ctrlKey || event.altKey)) {
        event.preventDefault();
        dispatch({ type: 'DELETE_WORD' });
      }
    },
    [],
  );

  // Reset when a different passage is loaded.
  useEffect(() => {
    dispatch({
      type: 'RESET',
      passage,
      resume,
    });
  }, [passage, resume]);

  return {
    ...state,
    dispatch,
    handleInputChange,
    handleKeyDown,
  };
}
