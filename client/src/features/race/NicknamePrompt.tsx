import { nameSchema } from '@keyclashr/shared';
import { useRef, useState, type SubmitEvent } from 'react';
import { Link } from 'react-router';
import { Button, buttonClasses, Card, TextField } from '../../components/ui';

export type NicknamePromptProps = {
  /** Called with a valid nickname (§5.1). The caller saves it and joins. */
  onSubmit: (nickname: string) => void;
};

const NICKNAME_HINT = '3–20 letters, numbers or underscores.';

/** FR-ROOM-2: guests arriving by link with no saved nickname pick one before joining. */
export function NicknamePrompt({ onSubmit }: NicknamePromptProps) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | undefined>();
  const inputRef = useRef<HTMLInputElement>(null);

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = nameSchema.safeParse(value.trim());
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Enter a valid nickname');
      // NFR-A11Y-9: focus the invalid field on submit failure.
      inputRef.current?.focus();
      return;
    }
    onSubmit(parsed.data);
  }

  return (
    <Card className="flex max-w-md flex-col gap-4">
      <h2 className="text-lg font-semibold text-slate-900">Pick a nickname to join</h2>
      <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
        <TextField
          ref={inputRef}
          label="Nickname"
          hint={NICKNAME_HINT}
          error={error}
          value={value}
          autoComplete="nickname"
          maxLength={20}
          onChange={(event) => {
            setValue(event.currentTarget.value);
          }}
        />
        <div className="flex flex-wrap gap-3">
          <Button type="submit">Join race</Button>
          <Link to="/" className={buttonClasses({ variant: 'ghost' })}>
            Back home
          </Link>
        </div>
      </form>
    </Card>
  );
}
