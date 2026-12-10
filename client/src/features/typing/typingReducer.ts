import { ERROR_BUFFER_MAX, type ProgressPayload } from '@keyclashr/shared';

export type TypingState = Readonly<{
  passage: string;
  committed: number;
  input: string;
  position: number;
  totalKeystrokes: number;
  errorKeystrokes: number;
  hasError: boolean;
  finished: boolean;
}>;

export type TypingAction =
  | { type: 'INSERT'; text: string }
  | { type: 'BACKSPACE' }
  | { type: 'DELETE_WORD' }
  | { type: 'RESET'; passage: string; resume?: ProgressPayload | undefined };

export function createTypingState(passage: string, resume?: ProgressPayload): TypingState {
  const position = resume?.position ?? 0;
  const committed = position === 0 ? 0 : passage.lastIndexOf(' ', position - 1) + 1;
  return {
    passage,
    committed,
    input: passage.slice(committed, position),
    position,
    totalKeystrokes: resume?.totalKeystrokes ?? 0,
    errorKeystrokes: resume?.errorKeystrokes ?? 0,
    hasError: false,
    finished: position === passage.length,
  };
}

function currentWord(state: TypingState): string {
  return state.passage.slice(state.committed).split(' ')[0] ?? '';
}

function correctPrefixLength(input: string, expected: string): number {
  let length = 0;

  while (length < input.length && length < expected.length && input[length] === expected[length]) {
    length++;
  }

  return length;
}

function updateInput(state: TypingState, input: string): TypingState {
  const word = currentWord(state);
  const prefix = correctPrefixLength(input, word);
  const position = state.committed + prefix;

  return {
    ...state,
    input,
    position,
    hasError: prefix !== input.length,
    finished: position === state.passage.length && prefix === input.length,
  };
}

function insertCharacter(state: TypingState, char: string): TypingState {
  if (state.finished) return state;

  const word = currentWord(state);

  if (char === ' ' && state.input === word && !state.hasError) {
    const committed = state.committed + word.length + 1;

    return {
      ...state,
      committed,
      position: committed,
      input: '',
      totalKeystrokes: state.totalKeystrokes + 1,
      hasError: false,
    };
  }

  const prefix = correctPrefixLength(state.input, word);

  if (state.input.length - prefix >= ERROR_BUFFER_MAX) {
    return state;
  }

  const isError = state.hasError || char !== word[state.input.length];

  return updateInput(
    {
      ...state,
      totalKeystrokes: state.totalKeystrokes + 1,
      errorKeystrokes: state.errorKeystrokes + (isError ? 1 : 0),
    },
    state.input + char,
  );
}

export function typingReducer(state: TypingState, action: TypingAction): TypingState {
  switch (action.type) {
    case 'INSERT': {
      let nextState = state;

      for (const char of action.text.split('')) {
        nextState = insertCharacter(nextState, char);
      }

      return nextState;
    }

    case 'BACKSPACE':
      if (state.finished) return state;
      return updateInput(state, state.input.slice(0, -1));

    case 'DELETE_WORD':
      if (state.finished) return state;
      return updateInput(state, '');

    case 'RESET':
      return createTypingState(action.passage, action.resume);

    default: {
      const exhaustive: never = action;
      return exhaustive;
    }
  }
}
