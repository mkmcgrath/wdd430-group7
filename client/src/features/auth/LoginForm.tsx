
import { useState, type SubmitEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import {
  loginInputSchema,
  publicUserSchema,
  type PublicUser,
} from '@keyclashr/shared';
import { z } from 'zod';
import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/TextField';
import { apiClient, isApiClientError } from '../../lib/apiClient';
import { queryKeys } from '../../lib/queryKeys';

type LoginFormProps = {
  onSuccess?: (user: PublicUser) => void;
};

export function LoginForm({ onSuccess }: LoginFormProps) {
  const queryClient = useQueryClient();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{
    identifier?: string;
    password?: string;
  }>({});

  const loginMutation = useMutation({
    mutationFn: (values: { identifier: string; password: string }) =>
      apiClient('/auth/login', {
        method: 'POST',
        body: values,
        schema: publicUserSchema,
      }),

    onSuccess: async (user) => {
      queryClient.setQueryData(queryKeys.me, user);

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.statsRoot }),
        queryClient.invalidateQueries({ queryKey: queryKeys.myRacesRoot }),
      ]);

      onSuccess?.(user);
    },
  });

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();

    const result = loginInputSchema.safeParse({
      identifier,
      password,
    });

    if (!result.success) {
      const errors = z.treeifyError(result.error).properties;

      setFieldErrors({
        identifier: errors?.identifier?.errors[0],
        password: errors?.password?.errors[0],
      });

      return;
    }

    setFieldErrors({});
    loginMutation.mutate(result.data);
  }

  const errorMessage = loginMutation.error
    ? isApiClientError(loginMutation.error) &&
      loginMutation.error.status === 429
      ? 'Too many attempts, try again in a minute'
      : loginMutation.error.message
    : null;

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <TextField
        label="Username or email"
        name="identifier"
        type="text"
        autoComplete="username"
        required
        value={identifier}
        error={fieldErrors.identifier}
        onChange={(event) => {
          setIdentifier(event.target.value);
          loginMutation.reset();
        }}
      />

      <TextField
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
        required
        value={password}
        error={fieldErrors.password}
        onChange={(event) => {
          setPassword(event.target.value);
          loginMutation.reset();
        }}
      />

      {errorMessage && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {errorMessage}
        </p>
      )}

      <Button type="submit" disabled={loginMutation.isPending}>
        {loginMutation.isPending ? 'Logging in...' : 'Log in'}
      </Button>

      <p className="text-sm text-slate-600">
        Don't have an account?{' '}
        <Link to="/register" className="font-medium text-blue-700 underline">
          Sign up
        </Link>
      </p>
    </form>
  );
}
