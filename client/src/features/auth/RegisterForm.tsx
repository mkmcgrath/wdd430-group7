
import { useState, type SubmitEvent } from 'react';
import { z } from 'zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import {
  registerInputSchema,
  publicUserSchema,
  type PublicUser,
} from '@keyclashr/shared';

import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/TextField';
import { apiClient, isApiClientError } from '../../lib/apiClient';
import { queryKeys } from '../../lib/queryKeys';

type RegisterFormProps = {
  onSuccess?: (user: PublicUser) => void;
};

type FieldErrors = {
  username?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
};

export function RegisterForm({ onSuccess }: RegisterFormProps) {
  const queryClient = useQueryClient();

  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const registerMutation = useMutation({
    mutationFn: (values: {
      username: string;
      email: string;
      password: string;
    }) =>
      apiClient('/auth/register', {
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

    onError: (error) => {
      if (isApiClientError(error) && error.status === 409) {
        const field = error.details?.field;

        if (field === 'username' || field === 'email') {
          setFieldErrors((previous) => ({
            ...previous,
            [field]: error.message,
          }));
        }
      }
    },
  });

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();

    const result = registerInputSchema.safeParse({
      username,
      email,
      password,
    });

    const errors: FieldErrors = {};

    if (!result.success) {
      const validationErrors = z.treeifyError(result.error).properties;

      errors.username = validationErrors?.username?.errors[0];
      errors.email = validationErrors?.email?.errors[0];
      errors.password = validationErrors?.password?.errors[0];
    }

    if (password !== confirmPassword) {
      errors.confirmPassword = 'Passwords do not match';
    }

    if (!result.success || password !== confirmPassword) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    registerMutation.mutate(result.data);
  }

  const isKnownFieldConflict =
    isApiClientError(registerMutation.error) &&
    registerMutation.error.status === 409 &&
    (registerMutation.error.details?.field === 'username' ||
      registerMutation.error.details?.field === 'email');

  const errorMessage = registerMutation.error
    ? isApiClientError(registerMutation.error) &&
      registerMutation.error.status === 429
      ? 'Too many attempts, try again in a minute'
      : isKnownFieldConflict
        ? null
        : registerMutation.error.message
    : null;

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <TextField
        label="Username"
        name="username"
        type="text"
        autoComplete="username"
        required
        value={username}
        error={fieldErrors.username}
        onChange={(event) => {
          setUsername(event.target.value);
          setFieldErrors((previous) => ({
            ...previous,
            username: undefined,
          }));
          registerMutation.reset();
        }}
      />

      <TextField
        label="Email"
        name="email"
        type="email"
        autoComplete="email"
        required
        value={email}
        error={fieldErrors.email}
        onChange={(event) => {
          setEmail(event.target.value);
          setFieldErrors((previous) => ({
            ...previous,
            email: undefined,
          }));
          registerMutation.reset();
        }}
      />

      <TextField
        label="Password"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        value={password}
        error={fieldErrors.password}
        onChange={(event) => {
          setPassword(event.target.value);
          setFieldErrors((previous) => ({
            ...previous,
            password: undefined,
          }));
          registerMutation.reset();
        }}
      />

      <TextField
        label="Confirm password"
        name="confirmPassword"
        type="password"
        autoComplete="new-password"
        required
        value={confirmPassword}
        error={fieldErrors.confirmPassword}
        onChange={(event) => {
          setConfirmPassword(event.target.value);
          setFieldErrors((previous) => ({
            ...previous,
            confirmPassword: undefined,
          }));
          registerMutation.reset();
        }}
      />

      {errorMessage && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {errorMessage}
        </p>
      )}

      <Button type="submit" disabled={registerMutation.isPending}>
        {registerMutation.isPending ? 'Creating account...' : 'Create account'}
      </Button>

      <p className="text-sm text-slate-600">
        Already have an account?{' '}
        <Link to="/login" className="font-medium text-blue-700 underline">
          Log in
        </Link>
      </p>
    </form>
  );
}
