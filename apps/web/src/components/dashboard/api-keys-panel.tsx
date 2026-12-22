'use client';

import {
  ApiClientError,
  useCreateApiKey,
  useOwnAccount,
  useRevokeApiKey,
  useVendorMe,
} from '@serendeva/api-client';
import { ROLES } from '@serendeva/types';
import { useState, type ReactElement } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { ErrorState } from '@/components/ui/error-state';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { api } from '@/lib/api';
import { errorMessageFor } from '@/lib/error-messages';
import dashboard from '@/styles/dashboard.module.css';
import styles from '@/styles/api-keys.module.css';

const NOT_A_VENDOR_MESSAGE = 'API keys are for vendor accounts. Sign in with a vendor account.';

const CREATED_AT_FORMAT = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'long',
  timeStyle: 'short',
  timeZone: 'UTC',
});

/** "22 December 2026 at 10:00 UTC": UTC, so every admin reads the same time. */
export function formatKeyCreatedAt(iso: string): string {
  return `${CREATED_AT_FORMAT.format(new Date(iso))} UTC`;
}

function vendorErrorMessage(error: unknown): string {
  if (error instanceof ApiClientError && error.code === 'FORBIDDEN') return NOT_A_VENDOR_MESSAGE;
  return errorMessageFor(error);
}

/**
 * The vendor's API key (BL-141): when it was made, and for an admin, generate (shown once) and
 * revoke. The plaintext key lives only in the open dialog: closing it resets the mutation, which
 * keeps no copy (`gcTime: 0`), so the key is not in state, the query cache or storage afterwards.
 */
export function ApiKeysPanel(): ReactElement {
  const account = useOwnAccount(api);
  const vendor = useVendorMe(api);

  if (vendor.isError) {
    return (
      <ErrorState
        message={vendorErrorMessage(vendor.error)}
        onRetry={() => void vendor.refetch()}
      />
    );
  }
  if (account.isError) {
    return (
      <ErrorState message={errorMessageFor(account.error)} onRetry={() => void account.refetch()} />
    );
  }
  if (!vendor.data || !account.data) {
    return (
      <div className={styles.panel} aria-busy="true" aria-label="Loading the API key">
        <Skeleton width="12rem" height="1rem" />
        <Skeleton width="20rem" height="1.5rem" />
      </div>
    );
  }

  const createdAt = vendor.data.apiKeyCreatedAt;
  const hasKey = createdAt !== null;
  const isAdmin = account.data.role === ROLES.VENDOR_ADMIN;

  return (
    <section className={styles.panel} aria-labelledby="api-key-heading">
      <h2 id="api-key-heading" className={dashboard.cardLabel}>
        Current key
      </h2>
      {hasKey ? (
        <p className={styles.status}>
          Created <time dateTime={createdAt}>{formatKeyCreatedAt(createdAt)}</time>
        </p>
      ) : (
        <p className={styles.status}>No key yet. Generate one to connect your systems.</p>
      )}
      {isAdmin ? (
        <div className={styles.actions}>
          <GenerateKeyDialog hasKey={hasKey} />
          {hasKey ? <RevokeKeyDialog /> : null}
        </div>
      ) : (
        <p className={dashboard.muted}>
          Only a vendor admin can create or revoke the key. Ask your admin if you need one.
        </p>
      )}
    </section>
  );
}

function GenerateKeyDialog({ hasKey }: { readonly hasKey: boolean }): ReactElement {
  const [isOpen, setIsOpen] = useState(false);
  const create = useCreateApiKey(api);
  const newKey = create.data?.apiKey;

  const handleOpenChange = (open: boolean): void => {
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
      {newKey ? <KeyReveal apiKey={newKey} /> : null}
      {create.isError ? (
        <p role="alert" className={styles.inlineError}>
          {errorMessageFor(create.error)}
        </p>
      ) : null}
    </Dialog>
  );
}

function KeyReveal({ apiKey }: { readonly apiKey: string }): ReactElement {
  const [copyNote, setCopyNote] = useState('');

  const handleCopy = (): void => {
    navigator.clipboard.writeText(apiKey).then(
      () => setCopyNote('Copied.'),
      () => setCopyNote("Couldn't copy. Select the key and copy it yourself."),
    );
  };

  return (
    <div className={styles.reveal}>
      <Input
        label="API key"
        value={apiKey}
        readOnly
        spellCheck={false}
        autoComplete="off"
        onFocus={(event) => event.currentTarget.select()}
      />
      <div className={styles.copyRow}>
        <Button variant="secondary" size="sm" onClick={handleCopy}>
          Copy key
        </Button>
        {/* A toast would sit behind the modal, hidden from screen readers: say it here. */}
        <p role="status" className={dashboard.muted}>
          {copyNote}
        </p>
      </div>
    </div>
  );
}

function RevokeKeyDialog(): ReactElement {
  const [isOpen, setIsOpen] = useState(false);
  const revoke = useRevokeApiKey(api);
  const showToast = useToast();

  const handleOpenChange = (open: boolean): void => {
    setIsOpen(open);
    if (!open) revoke.reset();
  };

  const handleRevoke = (): void => {
    revoke.mutate(undefined, {
      onSuccess: () => {
        handleOpenChange(false);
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
