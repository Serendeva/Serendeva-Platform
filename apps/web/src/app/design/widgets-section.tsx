'use client';

import { useState, type ReactElement } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Menu, type MenuItem } from '@/components/ui/menu';
import { Tabs } from '@/components/ui/tabs';
import styles from './design.module.css';

/** Dialog, Menu and Tabs in the gallery, with enough state to show what each choice does. */
export function WidgetsSection(): ReactElement {
  const [isConfirmOpen, setConfirmOpen] = useState(false);
  const [lastChoice, setLastChoice] = useState('Nothing chosen yet');

  const menuItems: readonly MenuItem[] = [
    { id: 'rename', label: 'Rename item', onSelect: () => setLastChoice('Rename item') },
    {
      id: 'duplicate',
      label: 'Duplicate item',
      isDisabled: true,
      onSelect: () => setLastChoice('Duplicate item'),
    },
    {
      id: 'delete',
      label: 'Delete item',
      isDestructive: true,
      onSelect: () => setLastChoice('Delete item'),
    },
  ];

  return (
    <>
      <section className={styles.section}>
        <h2>Dialog</h2>
        <div className={styles.row}>
          <Dialog
            trigger={<Button variant="secondary">Edit item</Button>}
            title="Edit item"
            actions={<Button>Save item</Button>}
          >
            <Menu trigger={<Button variant="ghost">Actions in dialog</Button>} items={menuItems} />
          </Dialog>
          <Dialog
            open={isConfirmOpen}
            onOpenChange={setConfirmOpen}
            trigger={<Button variant="secondary">Delete linen shirt</Button>}
            title="Delete Linen shirt?"
            description="This removes it from your catalogue. You cannot undo this."
            actions={
              <>
                <Button variant="secondary" onClick={() => setConfirmOpen(false)}>
                  Keep item
                </Button>
                <Button variant="danger" onClick={() => setConfirmOpen(false)}>
                  Delete Linen shirt
                </Button>
              </>
            }
          />
        </div>
      </section>

      <section className={styles.section}>
        <h2>Menu</h2>
        <div className={styles.row}>
          <Menu trigger={<Button variant="secondary">Item actions</Button>} items={menuItems} />
          <p className={styles.muted} aria-live="polite">
            {lastChoice}
          </p>
        </div>
      </section>

      <section className={styles.section}>
        <h2>Tabs</h2>
        <Tabs
          label="Item sections"
          items={[
            { id: 'details', label: 'Details', content: 'Name, category and colour.' },
            { id: 'sizes', label: 'Sizes', content: 'The size chart for this item.' },
            { id: 'history', label: 'History', content: 'Past changes.', isDisabled: true },
            { id: 'views', label: 'Views', content: 'How often it was viewed.' },
          ]}
        />
      </section>
    </>
  );
}
