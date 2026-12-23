'use client';

import { useState, type ReactElement } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import styles from '@/styles/api-keys.module.css';
import dashboard from '@/styles/dashboard.module.css';

interface ApiKeyRevealProps {
  /** The plaintext key, from the create answer. Never stored anywhere else. */
  readonly apiKey: string;
}

/** The new key in a read-only field with a copy button. Shown once, inside the dialog. */
export function ApiKeyReveal({ apiKey }: ApiKeyRevealProps): ReactElement {
  const [copyNote, setCopyNote] = useState('');

  const handleCopy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(apiKey);
      setCopyNote('Copied.');
    } catch {
      setCopyNote("Couldn't copy. Select the key and copy it yourself.");
    }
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
        <Button variant="secondary" size="sm" onClick={() => void handleCopy()}>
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
