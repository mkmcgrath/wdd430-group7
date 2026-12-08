
import { Navigate, useNavigate, useSearchParams } from 'react-router';

import { PageHeading } from '../app/PageHeading';
import { ErrorState } from '../components/ui/ErrorState';
import { Spinner } from '../components/ui/Spinner';
import { RegisterForm } from '../features/auth/RegisterForm';
import { useCurrentUser } from '../features/auth/useCurrentUser';
import { usePageTitle } from '../lib/usePageTitle';

function getSafeNextPath(next: string | null): string {
  if (
    !next ||
    !next.startsWith('/') ||
    next.startsWith('//') ||
    next.includes('\\')
  ) {
    return '/';
  }

  return next;
}

export default function RegisterPage() {
  usePageTitle('Sign up');

  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const {
    data: user,
    isPending,
    isError,
    error,
    refetch,
  } = useCurrentUser();

  const next = getSafeNextPath(searchParams.get('next'));

  if (isPending) {
    return (
      <div className="flex min-h-64 items-center justify-center">
        <Spinner label="Checking your session" />
      </div>
    );
  }

  if (isError) {
    return (
      <ErrorState
        title="Unable to verify your session"
        message={
          error instanceof Error
            ? error.message
            : 'Something went wrong. Please try again.'
        }
        onRetry={() => void refetch()}
        retryLabel="Try again"
      />
    );
  }

  if (user) {
    return <Navigate to="/" replace />;
  }

  return (
    <section className="flex flex-col gap-6">
      <PageHeading>Create an account</PageHeading>

      <div className="w-full max-w-md">
        <RegisterForm
          onSuccess={() => {
            void navigate(next, { replace: true });
          }}
        />
      </div>
    </section>
  );
}
