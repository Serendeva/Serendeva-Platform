'use client';

import { ApiClientError, useOwnAccount, useVendorMe } from '@serendeva/api-client';
import { ROLES } from '@serendeva/types';
import type { ReactElement } from 'react';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/lib/api';
import { errorMessageFor } from '@/lib/error-messages';
import styles from '@/styles/api-keys.module.css';
import dashboard from '@/styles/dashboard.module.css';
import { GenerateApiKeyDialog } from './generate-api-key-dialog';
import { RevokeApiKeyDialog } from './revoke-api-key-dialog';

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

  // Only when there is nothing to show: a failed refresh must not unmount an open key dialog.
  if (vendor.isError && !vendor.data) {
    return (
      <ErrorState
        message={vendorErrorMessage(vendor.error)}
        onRetry={() => void vendor.refetch()}
      />
    );
  }
  if (account.isError && !account.data) {
    return (
      <ErrorState message={errorMessageFor(account.error)} onRetry={() => void account.refetch()} />
    );
  }
  if (!vendor.data || !account.data) {
    return (
      <div className={styles.panel} role="status">
        <span className={styles.hidden}>Loading the API key</span>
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
          <GenerateApiKeyDialog hasKey={hasKey} />
          {hasKey ? <RevokeApiKeyDialog /> : null}
        </div>
      ) : (
        <p className={dashboard.muted}>
          Only a vendor admin can create or revoke the key. Ask your admin if you need one.
        </p>
      )}
    </section>
  );
}
