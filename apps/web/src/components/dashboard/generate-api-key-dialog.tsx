'use client';

import { ApiClientError, useCreateApiKey } from '@serendeva/api-client';
import { useState, type ReactElement } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { api } from '@/lib/api';
import { errorMessageFor } from '@/lib/error-messages';
import styles from '@/styles/api-keys.module.css';
import { ApiKeyReveal } from './api-key-reveal';

const INACTIVE_MESSAGE =
  "This vendor account is deactivated, so it can't create keys. Contact Séréndeva support.";

/** The global wording, except where a key needs its own words. */
function createErrorMessage(error: unknown): string {
  if (error instanceof ApiClientError && error.code === 'VENDOR_INACTIVE') return INACTIVE_MESSAGE;
  return errorMessageFor(error);
}

interface GenerateApiKeyDialogProps {
  /** A key exists: the new one replaces it, and the confirm says so. */
  readonly hasKey: boolean;
}

/** Confirm, then mint the key and show it once. Closing drops it from state and the cache. */
export function GenerateApiKeyDialog({ hasKey }: GenerateApiKeyDialogProps): ReactElement {
  const [isOpen, setIsOpen] = useState(false);
  const create = useCreateApiKey(api);
  const newKey = create.data?.apiKey;

  const handleOpenChange = (open: boolean): void => {
    // While the key is being made the old one may already be dead: stay open so the new one shows.
    if (!open && create.isPending) return;
    setIsOpen(open);
    // The key leaves the screen with the dialog, and the mutation lets go of it.
    if (!open) create.reset();
  };

  let title = hasKey ? 'Replace the API key?' : 'Generate an API key?';
  let description = hasKey
    ? 'The current key stops working at once. Anything that uses it must switch to the new key.'
    : 'The key is shown once, right after you generate it.';
  if (newKey) {
    title = 'Your new API key';
    description = "Copy it now and keep it somewhere safe. You won't be able to see it again.";
  }

  return (
    <Dialog
      open={isOpen}
      onOpenChange={handleOpenChange}
      trigger={<Button>{hasKey ? 'Generate a new key' : 'Generate a key'}</Button>}
      title={title}
      description={description}
      actions={
        newKey ? (
          <Button onClick={() => handleOpenChange(false)}>Done</Button>
        ) : (
          <>
            <Button
              variant="secondary"
              onClick={() => handleOpenChange(false)}
              disabled={create.isPending}
            >
              Cancel
            </Button>
            <Button onClick={() => create.mutate()} disabled={create.isPending}>
              {create.isPending ? 'Generating…' : hasKey ? 'Replace key' : 'Generate key'}
            </Button>
          </>
        )
      }
    >
      {newKey ? <ApiKeyReveal apiKey={newKey} /> : null}
      {create.isError ? (
        <p role="alert" className={styles.inlineError}>
          {createErrorMessage(create.error)}
        </p>
      ) : null}
    </Dialog>
  );
}
