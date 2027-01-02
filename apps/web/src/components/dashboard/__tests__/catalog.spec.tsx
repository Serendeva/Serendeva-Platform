// @vitest-environment jsdom
import { ApiClientError } from '@serendeva/api-client';
import type { CatalogItemResponse } from '@serendeva/types';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/toast';
import { CATALOG_COPY, CATALOG_FIELD_ERRORS } from '@/content/catalog';
import { CatalogEditItem } from '../catalog-edit-item';
import { CatalogNewItem } from '../catalog-new-item';
import { CatalogList } from '../catalog-list';

const { api, push, replace, query } = vi.hoisted(() => ({
  api: {
    vendors: {
      listCatalog: vi.fn(),
      getCatalogItem: vi.fn(),
      createCatalogItem: vi.fn(),
      replaceCatalogItem: vi.fn(),
      deleteCatalogItem: vi.fn(),
    },
  },
  push: vi.fn(),
  replace: vi.fn(),
  query: { page: null as string | null },
}));

// Only the vendor catalog exists on this fake: a call to the wardrobe would throw.
vi.mock('@/lib/api', () => ({ api }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace }),
}));

const ITEM: CatalogItemResponse = {
  id: 'cat_1',
  name: 'Linen shirt',
  description: null,
  category: 'TOP',
  style: null,
  price: '49.90',
  currency: 'USD',
  productUrl: 'https://shop.example/linen',
  imageUrl: 'https://storage.example/linen.png',
  thumbnailUrl: null,
  primaryColor: null,
  availableSizes: ['S', 'M'],
  inStock: true,
  estimatedDeliveryDays: null,
  isActive: true,
  has3dAsset: false,
};

const page = (items: readonly CatalogItemResponse[], totalPages = 1): unknown => ({
  items,
  pagination: { page: 1, pageSize: 20, total: items.length, totalPages },
});

function renderWithClient(element: ReactElement): void {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>{element}</ToastProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  query.page = null;
  URL.createObjectURL = vi.fn(() => 'blob:preview');
  URL.revokeObjectURL = vi.fn();
});
afterEach(cleanup);

describe('CatalogList', () => {
  it('should list the vendor catalog page from the URL, with price, stock and an edit link', async () => {
    query.page = '2';
    api.vendors.listCatalog.mockResolvedValue(page([ITEM], 3));
    renderWithClient(<CatalogList pageParam={query.page} />);

    const row = (await screen.findByRole('link', { name: 'Linen shirt' })).closest('tr');
    expect(api.vendors.listCatalog).toHaveBeenCalledWith({ page: 2, pageSize: 20 });
    expect(screen.getByRole('link', { name: 'Linen shirt' }).getAttribute('href')).toBe(
      '/catalog/cat_1',
    );
    expect(row?.textContent).toContain('Top');
    expect(row?.textContent).toContain('$49.90');
    expect(row?.textContent).toContain(CATALOG_COPY.inStock);
    const pages = screen.getByRole('navigation', { name: 'Pages' });
    expect(within(pages).getByText('Page 2 of 3')).toBeTruthy();
    expect(within(pages).getByRole('link', { name: 'Previous' }).getAttribute('href')).toBe(
      '/catalog',
    );
  });

  it.each(['0', '-1', '2.5', 'abc'])(
    'should read page %s from the URL as page 1',
    async (value) => {
      query.page = value;
      api.vendors.listCatalog.mockResolvedValue(page([ITEM]));
      renderWithClient(<CatalogList pageParam={query.page} />);

      await screen.findByRole('link', { name: 'Linen shirt' });
      expect(api.vendors.listCatalog).toHaveBeenCalledWith({ page: 1, pageSize: 20 });
    },
  );

  it('should move a page past the end to the last page, without saying the catalog is empty', async () => {
    query.page = '5';
    api.vendors.listCatalog.mockResolvedValue(page([], 3));
    renderWithClient(<CatalogList pageParam={query.page} />);

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/catalog?page=3'));
    expect(screen.queryByText(CATALOG_COPY.emptyTitle)).toBeNull();
  });

  it('should mark the table busy with skeleton rows while the page loads', () => {
    api.vendors.listCatalog.mockReturnValue(new Promise(() => undefined));
    renderWithClient(<CatalogList pageParam={query.page} />);

    expect(screen.getByRole('table').getAttribute('aria-busy')).toBe('true');
    expect(screen.getByText('Loading')).toBeTruthy();
  });

  it('should invite a first item when the catalog is empty', async () => {
    api.vendors.listCatalog.mockResolvedValue(page([]));
    renderWithClient(<CatalogList pageParam={query.page} />);

    expect(await screen.findByText(CATALOG_COPY.emptyTitle)).toBeTruthy();
    expect(screen.queryByRole('navigation', { name: 'Pages' })).toBeNull();
  });

  it('should tell a signed-in shopper the catalog is for vendors', async () => {
    api.vendors.listCatalog.mockRejectedValue(new ApiClientError('FORBIDDEN', 'x', 403));
    renderWithClient(<CatalogList pageParam={query.page} />);

    expect((await screen.findByRole('alert')).textContent).toContain(CATALOG_COPY.notAVendor);
  });

  it('should delete an item from its row menu after a confirm', async () => {
    api.vendors.listCatalog.mockResolvedValue(page([ITEM]));
    api.vendors.deleteCatalogItem.mockResolvedValue(undefined);
    renderWithClient(<CatalogList pageParam={query.page} />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Actions for Linen shirt' }));
    await user.click(await screen.findByRole('menuitem', { name: CATALOG_COPY.delete }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete Linen shirt?' });
    await user.click(within(dialog).getByRole('button', { name: CATALOG_COPY.deleteItem }));

    await waitFor(() => expect(api.vendors.deleteCatalogItem).toHaveBeenCalledWith('cat_1'));
    expect(await screen.findByText('Linen shirt deleted')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // The row is going, so focus goes to the table rather than to its menu button.
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('region', { name: CATALOG_COPY.tableCaption }),
      ),
    );
  });

  it('should give focus back to the row menu button when the delete is cancelled', async () => {
    api.vendors.listCatalog.mockResolvedValue(page([ITEM]));
    renderWithClient(<CatalogList pageParam={query.page} />);
    const user = userEvent.setup();

    const actions = await screen.findByRole('button', { name: 'Actions for Linen shirt' });
    await user.click(actions);
    await user.click(await screen.findByRole('menuitem', { name: CATALOG_COPY.delete }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete Linen shirt?' });
    await user.click(within(dialog).getByRole('button', { name: CATALOG_COPY.cancel }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(actions));
    expect(api.vendors.deleteCatalogItem).not.toHaveBeenCalled();
  });
});

describe('CatalogNewItem', () => {
  it('should check the form on submit, focus the first problem and list them all', async () => {
    renderWithClient(<CatalogNewItem />);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: CATALOG_COPY.addItem }));

    expect(document.activeElement?.id).toBe('catalog-photo');
    const summary = screen.getByRole('alert');
    expect(within(summary).getByText(CATALOG_FIELD_ERRORS.photoMissing)).toBeTruthy();
    expect(within(summary).getByText(CATALOG_FIELD_ERRORS.category)).toBeTruthy();
    expect(api.vendors.createCatalogItem).not.toHaveBeenCalled();
  });

  it('should send the item with its photo, then go back to the list', async () => {
    api.vendors.createCatalogItem.mockResolvedValue(ITEM);
    renderWithClient(<CatalogNewItem />);
    const user = userEvent.setup();
    const photo = new File(['png'], 'linen.png', { type: 'image/png' });

    await user.upload(screen.getByLabelText('Photo'), photo);
    await user.type(screen.getByLabelText('Name'), 'Linen shirt');
    await user.selectOptions(screen.getByLabelText('Category'), 'TOP');
    await user.type(screen.getByLabelText('Price'), '49.90');
    await user.type(screen.getByLabelText('Shop link'), 'https://shop.example/linen');
    await user.click(screen.getByRole('button', { name: CATALOG_COPY.addItem }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/catalog'));
    expect(api.vendors.createCatalogItem).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Linen shirt', category: 'TOP', price: '49.90' }),
      photo,
    );
    expect(screen.getByRole('img', { name: 'The photo shoppers will see' })).toBeTruthy();
  });

  it('should not preview a file that is not a photo, and say why', async () => {
    renderWithClient(<CatalogNewItem />);
    const user = userEvent.setup({ applyAccept: false });

    await user.upload(
      screen.getByLabelText('Photo'),
      new File(['text'], 'notes.txt', { type: 'text/plain' }),
    );

    expect(screen.getByText(CATALOG_FIELD_ERRORS.photoType)).toBeTruthy();
    expect(screen.queryByRole('img', { name: 'The photo shoppers will see' })).toBeNull();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });
});

describe('CatalogEditItem', () => {
  it('should load every field first and send them all back, keeping the stored photo', async () => {
    api.vendors.getCatalogItem.mockResolvedValue(ITEM);
    api.vendors.replaceCatalogItem.mockResolvedValue({ ...ITEM, price: '39.90' });
    renderWithClient(<CatalogEditItem id="cat_1" />);
    const user = userEvent.setup();

    const price = await screen.findByLabelText('Price');
    expect((screen.getByLabelText('Sizes (optional)') as HTMLInputElement).value).toBe('S, M');
    await user.clear(price);
    await user.type(price, '39.90');
    await user.click(screen.getByRole('button', { name: CATALOG_COPY.saveChanges }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/catalog'));
    expect(api.vendors.replaceCatalogItem).toHaveBeenCalledWith(
      'cat_1',
      {
        name: 'Linen shirt',
        category: 'TOP',
        price: '39.90',
        currency: 'USD',
        productUrl: 'https://shop.example/linen',
        availableSizes: ['S', 'M'],
        inStock: true,
        generate3d: false,
      },
      undefined,
    );
  });

  it('should mark the photo optional, since the stored one is kept', async () => {
    api.vendors.getCatalogItem.mockResolvedValue(ITEM);
    renderWithClient(<CatalogEditItem id="cat_1" />);

    expect(await screen.findByLabelText('Photo (optional)')).toBeTruthy();
  });

  it('should delete the item and go back to the list without reading it again', async () => {
    api.vendors.getCatalogItem
      .mockResolvedValueOnce(ITEM)
      .mockRejectedValue(new ApiClientError('CATALOG_ITEM_NOT_FOUND', 'x', 404));
    api.vendors.deleteCatalogItem.mockResolvedValue(undefined);
    renderWithClient(<CatalogEditItem id="cat_1" />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: CATALOG_COPY.deleteItem }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete Linen shirt?' });
    await user.click(within(dialog).getByRole('button', { name: CATALOG_COPY.deleteItem }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/catalog'));
    expect(await screen.findByText('Linen shirt deleted')).toBeTruthy();
    expect(api.vendors.getCatalogItem).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/no longer exists/)).toBeNull();
    expect(screen.getByRole('heading', { name: 'Linen shirt' })).toBeTruthy();
  });

  it('should say the item is loading before the form shows', () => {
    api.vendors.getCatalogItem.mockReturnValue(new Promise(() => undefined));
    renderWithClient(<CatalogEditItem id="cat_1" />);

    expect(screen.getByRole('status').textContent).toBe(CATALOG_COPY.loadingItem);
    expect(screen.queryByRole('button', { name: CATALOG_COPY.saveChanges })).toBeNull();
  });

  it('should turn the save button off while the save runs, so it is sent once', async () => {
    api.vendors.getCatalogItem.mockResolvedValue(ITEM);
    api.vendors.replaceCatalogItem.mockReturnValue(new Promise(() => undefined));
    renderWithClient(<CatalogEditItem id="cat_1" />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: CATALOG_COPY.saveChanges }));

    const saving = await screen.findByRole('button', { name: CATALOG_COPY.saving });
    expect((saving as HTMLButtonElement).disabled).toBe(true);
    await user.click(saving);
    expect(api.vendors.replaceCatalogItem).toHaveBeenCalledTimes(1);
  });

  it('should offer to reload the item when it changed elsewhere (409)', async () => {
    api.vendors.getCatalogItem
      .mockResolvedValueOnce(ITEM)
      .mockResolvedValue({ ...ITEM, name: 'Linen shirt, washed' });
    api.vendors.replaceCatalogItem.mockRejectedValue(
      new ApiClientError('CATALOG_ITEM_CHANGED', 'x', 409),
    );
    renderWithClient(<CatalogEditItem id="cat_1" />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: CATALOG_COPY.saveChanges }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('changed elsewhere');
    await user.click(within(alert).getByRole('button', { name: CATALOG_COPY.reloadItem }));

    await waitFor(() =>
      expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Linen shirt, washed'),
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(push).not.toHaveBeenCalled();
  });

  it('should keep offering the reload when reading the item again fails', async () => {
    api.vendors.getCatalogItem
      .mockResolvedValueOnce(ITEM)
      .mockRejectedValue(new TypeError('Failed to fetch'));
    api.vendors.replaceCatalogItem.mockRejectedValue(
      new ApiClientError('CATALOG_ITEM_CHANGED', 'x', 409),
    );
    renderWithClient(<CatalogEditItem id="cat_1" />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: CATALOG_COPY.saveChanges }));
    const changed = await screen.findByRole('alert');
    await user.click(within(changed).getByRole('button', { name: CATALOG_COPY.reloadItem }));

    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain("couldn't reach Séréndeva"),
    );
    expect(
      within(screen.getByRole('alert')).getByRole('button', { name: CATALOG_COPY.reloadItem }),
    ).toBeTruthy();
  });

  it('should say an item that no longer exists is gone, with no retry', async () => {
    api.vendors.getCatalogItem.mockRejectedValue(
      new ApiClientError('CATALOG_ITEM_NOT_FOUND', 'x', 404),
    );
    renderWithClient(<CatalogEditItem id="cat_1" />);

    expect((await screen.findByRole('alert')).textContent).toContain('no longer exists');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.getByRole('link', { name: CATALOG_COPY.backToCatalog })).toBeTruthy();
  });
});
