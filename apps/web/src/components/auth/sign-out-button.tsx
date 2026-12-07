'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState, type ReactElement } from 'react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { api, session } from '@/lib/api';
import { errorMessageFor } from '@/lib/error-messages';

/**
 * Ends the session on the server first: the refresh cookie is HttpOnly, so only `POST /auth/logout`
 * can revoke it. Only then are the in-memory token and the cached data of this user dropped. If the
 * server cannot be reached the user stays signed in and is told, rather than believing they left.
 */
export function SignOutButton(): ReactElement {
  const router = useRouter();
  const queryClient = useQueryClient();
  const showToast = useToast();
  const [isPending, setIsPending] = useState(false);

  async function handleSignOut(): Promise<void> {
    setIsPending(true);
    // A renewal in flight would rotate the cookie after logout revoked the old one: let it finish.
    await session.settled();
    try {
      await api.auth.logout();
    } catch (error) {
      setIsPending(false);
      showToast({
        title: `Could not sign out. ${errorMessageFor(error)}`,
        action: { label: 'Try again', onClick: () => void handleSignOut() },
      });
      return;
    }
    session.clear();
    queryClient.clear();
    router.replace('/login');
  }

  return (
    <Button variant="secondary" size="sm" onClick={handleSignOut} disabled={isPending}>
      {isPending ? 'Signing out…' : 'Sign out'}
    </Button>
  );
}
