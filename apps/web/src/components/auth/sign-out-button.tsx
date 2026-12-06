'use client';

import { useRouter } from 'next/navigation';
import { useState, type ReactElement } from 'react';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { session } from '@/lib/auth';

/** Revokes the refresh cookie, forgets the in-memory token and returns to sign-in. */
export function SignOutButton(): ReactElement {
  const router = useRouter();
  const [isPending, setIsPending] = useState(false);

  async function handleSignOut(): Promise<void> {
    setIsPending(true);
    try {
      await api.auth.logout();
    } catch {
      // The local session ends either way; a failed revoke leaves a cookie that expires on its own.
    } finally {
      session.clear();
      router.push('/login');
    }
  }

  return (
    <Button variant="inverse" size="sm" onClick={handleSignOut} disabled={isPending}>
      {isPending ? 'Signing out…' : 'Sign out'}
    </Button>
  );
}
