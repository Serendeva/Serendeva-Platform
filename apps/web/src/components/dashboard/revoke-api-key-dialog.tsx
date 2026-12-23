'use client';

import { useRevokeApiKey } from '@serendeva/api-client';
import { useState, type ReactElement } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';
import { api } from '@/lib/api';
import { errorMessageFor } from '@/lib/error-messages';
import styles from '@/styles/api-keys.module.css';

/** Confirm, then revoke the key: it stops working at once. */
export function RevokeApiKeyDialog(): ReactElement {
  const [isOpen, setIsOpen] = useState(false);
  const revoke = useRevokeApiKey(api);
  const showToast = useToast();

  const handleOpenChange = (open: boolean): void => {
    // Closing mid-request would hide whether the key was revoked.
    if (!open && revoke.isPending) return;
    setIsOpen(open);
    if (!open) revoke.reset();
  };

  const handleRevoke = (): void => {
    revoke.mutate(undefined, {
      onSuccess: () => {
        setIsOpen(false);
        revoke.reset();
        showToast({ title: 'API key revoked' });
      },
    });
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={handleOpenChange}
      trigger={<Button variant="danger">Revoke key</Button>}
      title="Revoke the API key?"
      description="It stops working at once. You can generate a new key later."
      actions={
        <>
          <Button
            variant="secondary"
            onClick={() => handleOpenChange(false)}
            disabled={revoke.isPending}
          >
            Cancel
          </Button>
          <Button variant="danger" onClick={handleRevoke} disabled={revoke.isPending}>
            {revoke.isPending ? 'Revoking…' : 'Revoke key'}
          </Button>
        </>
      }
    >
      {revoke.isError ? (
        <p role="alert" className={styles.inlineError}>
          {errorMessageFor(revoke.error)}
        </p>
      ) : null}
    </Dialog>
  );
}
