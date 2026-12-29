// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Button } from '../button';
import { Dialog } from '../dialog';
import { Menu } from '../menu';
import { Tabs, type TabItem } from '../tabs';

// Keyboard and focus behaviour in a DOM. widgets.spec.tsx covers the server-rendered markup.
afterEach(cleanup);

describe('Dialog behaviour', () => {
  const renderDialog = (): void => {
    render(
      <Dialog
        trigger={<Button>Delete avatar</Button>}
        title="Delete this avatar?"
        description="This cannot be undone."
        actions={<Button>Delete</Button>}
      >
        Body text
      </Dialog>,
    );
  };

  it('should open with focus inside, named by its title and description', async () => {
    const user = userEvent.setup();
    renderDialog();
    await user.click(screen.getByRole('button', { name: 'Delete avatar' }));

    const dialog = screen.getByRole('dialog', { name: 'Delete this avatar?' });
    expect(
      document.getElementById(dialog.getAttribute('aria-describedby') ?? '')?.textContent,
    ).toBe('This cannot be undone.');
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it('should keep focus inside on Tab and Shift+Tab', async () => {
    const user = userEvent.setup();
    renderDialog();
    await user.click(screen.getByRole('button', { name: 'Delete avatar' }));
    const dialog = screen.getByRole('dialog');

    for (let i = 0; i < 4; i += 1) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    for (let i = 0; i < 4; i += 1) {
      await user.tab({ shift: true });
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
  });

  it('should close on Escape and return focus to its trigger', async () => {
    const user = userEvent.setup();
    renderDialog();
    const trigger = screen.getByRole('button', { name: 'Delete avatar' });
    await user.click(trigger);
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('should open without a trigger of its own and give focus back where it is told', async () => {
    const user = userEvent.setup();
    const handleOpenChange = vi.fn();
    const view = (isOpen: boolean): React.ReactElement => (
      <>
        <Button>Actions</Button>
        <Dialog
          open={isOpen}
          onOpenChange={handleOpenChange}
          returnFocusTo={() => screen.getByRole('button', { name: 'Actions' })}
          title="Delete this item?"
        />
      </>
    );
    const { rerender } = render(view(false));
    const opener = screen.getByRole('button', { name: 'Actions' });
    rerender(view(true));

    expect(screen.getByRole('dialog', { name: 'Delete this item?' })).toBeTruthy();
    await user.keyboard('{Escape}');
    expect(handleOpenChange).toHaveBeenCalledWith(false);
    rerender(view(false));
    // Radix moves focus on the tick after the content unmounts.
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });
});

describe('Menu behaviour', () => {
  const renderMenu = (onRename = vi.fn()): void => {
    render(
      <Menu
        trigger={<Button>Item actions</Button>}
        items={[
          { id: 'rename', label: 'Rename item', onSelect: onRename },
          { id: 'duplicate', label: 'Duplicate item', onSelect: vi.fn(), isDisabled: true },
          { id: 'delete', label: 'Delete item', onSelect: vi.fn() },
        ]}
      />,
    );
  };

  it('should skip a disabled item with the arrow keys', async () => {
    const user = userEvent.setup();
    renderMenu();
    await user.click(screen.getByRole('button', { name: 'Item actions' }));
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Rename item' }));
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Delete item' }));
  });

  it('should run an item on Enter and close', async () => {
    const user = userEvent.setup();
    const onRename = vi.fn();
    renderMenu(onRename);
    await user.click(screen.getByRole('button', { name: 'Item actions' }));
    await user.keyboard('{ArrowDown}{Enter}');

    expect(onRename).toHaveBeenCalledOnce();
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('should close on Escape and return focus to its trigger', async () => {
    const user = userEvent.setup();
    renderMenu();
    const trigger = screen.getByRole('button', { name: 'Item actions' });
    await user.click(trigger);
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});

describe('Tabs behaviour', () => {
  const items: readonly TabItem[] = [
    { id: 'details', label: 'Details', content: 'Details panel' },
    { id: 'history', label: 'History', content: 'History panel', isDisabled: true },
    { id: 'sizes', label: 'Sizes', content: 'Sizes panel' },
  ];

  it('should skip a disabled tab, wrap around, and show the focused tab panel', async () => {
    const user = userEvent.setup();
    render(<Tabs label="Item sections" items={items} />);
    await user.click(screen.getByRole('tab', { name: 'Details' }));

    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Sizes' }));
    expect(screen.getByRole('tabpanel').textContent).toContain('Sizes panel');

    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Details' }));
    expect(screen.getByRole('tabpanel').textContent).toContain('Details panel');
  });

  it('should go to the first tab on Home', async () => {
    const user = userEvent.setup();
    render(<Tabs label="Item sections" items={items} defaultValue="sizes" />);
    await user.click(screen.getByRole('tab', { name: 'Sizes' }));
    await user.keyboard('{Home}');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Details' }));
  });
});
