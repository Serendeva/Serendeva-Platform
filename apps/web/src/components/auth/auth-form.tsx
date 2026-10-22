'use client';

import { ApiClientError, useLogin, useRegister } from '@serendeva/api-client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { api } from '@/lib/api';
import { persistSession } from '@/lib/auth';
import { Button } from '@/components/ui/button';
import styles from '@/app/(auth)/auth.module.css';

interface AuthFormProps {
  readonly mode: 'login' | 'register';
}

function getErrorMessage(error: unknown): string {
  if (error instanceof ApiClientError) return error.message;
  if (error instanceof Error) return error.message;
  return 'The request could not be completed.';
}

export function AuthForm({ mode }: AuthFormProps): React.ReactNode {
  const router = useRouter();
  const login = useLogin(api);
  const register = useRegister(api);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const isRegister = mode === 'register';
  const isPending = login.isPending || register.isPending;

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError(null);
    setMessage(null);
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') ?? '');
    const password = String(form.get('password') ?? '');

    try {
      const result = isRegister
        ? await register.mutateAsync({
            email,
            password,
            firstName: String(form.get('firstName') ?? ''),
            lastName: String(form.get('lastName') ?? ''),
          })
        : await login.mutateAsync({ email, password });
      persistSession(result, window.localStorage);
      setMessage(isRegister ? 'Account created. Opening your dashboard.' : 'Signed in.');
      router.push('/dashboard');
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  return (
    <form className={styles.formCard} onSubmit={handleSubmit}>
      <h2>{isRegister ? 'Create account' : 'Sign in'}</h2>
      <p className={styles.muted}>
        {isRegister
          ? 'Create a consumer account for wardrobe and avatar workflows.'
          : 'Use your Séréndeva account to inspect live wardrobe and avatar data.'}
      </p>

      {isRegister ? (
        <>
          <div className={styles.field}>
            <label htmlFor="firstName">First name</label>
            <input id="firstName" name="firstName" autoComplete="given-name" required />
          </div>
          <div className={styles.field}>
            <label htmlFor="lastName">Last name</label>
            <input id="lastName" name="lastName" autoComplete="family-name" required />
          </div>
        </>
      ) : null}

      <div className={styles.field}>
        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" autoComplete="email" required />
      </div>
      <div className={styles.field}>
        <label htmlFor="password">Password</label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete={isRegister ? 'new-password' : 'current-password'}
          minLength={isRegister ? 8 : 1}
          required
        />
      </div>

      <div className={styles.actions}>
        <Button type="submit" size="lg" fullWidth disabled={isPending}>
          {isPending ? 'Working…' : isRegister ? 'Create account' : 'Sign in'}
        </Button>
      </div>

      {message ? (
        <div className={styles.message} role="status">
          {message}
        </div>
      ) : null}
      {error ? (
        <div className={styles.error} role="alert">
          {error}
        </div>
      ) : null}

      <p className={styles.switch}>
        {isRegister ? 'Already have an account? ' : 'New to Séréndeva? '}
        <Link href={isRegister ? '/login' : '/register'}>
          {isRegister ? 'Sign in' : 'Create account'}
        </Link>
      </p>
    </form>
  );
}
