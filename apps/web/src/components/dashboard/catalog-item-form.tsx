'use client';

import { ApiClientError, type CatalogItemWrite } from '@serendeva/api-client';
import type { CatalogItemResponse } from '@serendeva/types';
import { useEffect, useState, type ChangeEvent, type FormEvent, type ReactElement } from 'react';
import { Button, ButtonLink } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { ErrorState } from '@/components/ui/error-state';
import { FormErrorSummary } from '@/components/ui/form-error-summary';
import { Input } from '@/components/ui/input';
import { Select, type SelectOption } from '@/components/ui/select';
import { TextArea } from '@/components/ui/text-area';
import { CATALOG_COPY, CATALOG_FIELDS, CATEGORY_LABELS, STYLE_LABELS } from '@/content/catalog';
import { errorMessageFor } from '@/lib/error-messages';
import styles from '@/styles/catalog.module.css';
import dashboard from '@/styles/dashboard.module.css';
import {
  CATALOG_FIELD_ORDER,
  EMPTY_CATALOG_VALUES,
  PHOTO_TYPES,
  catalogFieldId,
  parseCatalogForm,
  valuesFromItem,
  type CatalogFieldName,
  type CatalogFormValues,
} from './catalog-form-values';
import { CatalogPhotoFrame } from './catalog-photo-frame';

const toOptions = (labels: Readonly<Record<string, string>>): readonly SelectOption[] =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));
const CATEGORY_OPTIONS = toOptions(CATEGORY_LABELS);
const STYLE_OPTIONS = toOptions(STYLE_LABELS);

/** The summary lists the problems only when there are more than this many (DESIGN_SYSTEM.md §6). */
const SUMMARY_THRESHOLD = 3;

/** A local link for a chosen file, revoked when it changes or the form goes. */
function useObjectUrl(file: File | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) {
      setUrl(null);
      return undefined;
    }
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return url;
}

/** What the kit's text inputs, selects and text areas take from the form for one field. */
interface TextFieldProps {
  readonly id: string;
  readonly value: string;
  readonly onChange: (
    event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>,
  ) => void;
  readonly onBlur: () => void;
  readonly error: string | undefined;
}

interface CatalogItemFormProps {
  /** The item being edited; leave out to add one, which then needs a photo. */
  readonly item?: CatalogItemResponse;
  readonly submitLabel: string;
  readonly isSaving: boolean;
  /** The last save's failure, or null. */
  readonly saveError: unknown;
  /** Why reading the item again failed, or null; shown in place of the save's failure. */
  readonly reloadError?: unknown;
  readonly onSave: (write: CatalogItemWrite) => void;
  /** Loads the item again after it changed elsewhere (409 `CATALOG_ITEM_CHANGED`). */
  readonly onReload?: () => void;
}

/**
 * Add or edit a catalog item. Checked on blur and on submit with the shared schema; the first
 * problem gets focus, and more than three are listed above the form. Input is kept on failure.
 */
export function CatalogItemForm({
  item,
  submitLabel,
  isSaving,
  saveError,
  reloadError,
  onSave,
  onReload,
}: CatalogItemFormProps): ReactElement {
  const [values, setValues] = useState<CatalogFormValues>(() =>
    item ? valuesFromItem(item) : EMPTY_CATALOG_VALUES,
  );
  const [photo, setPhoto] = useState<File | null>(null);
  const [touched, setTouched] = useState<ReadonlySet<CatalogFieldName>>(() => new Set());
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const { input, errors } = parseCatalogForm(values, photo, !item, item?.availableSizes);
  // A file the form refuses is not previewed: it would show as a broken picture.
  const chosenPhotoUrl = useObjectUrl(errors.photo ? null : photo);
  const errorFor = (field: CatalogFieldName): string | undefined =>
    hasSubmitted || touched.has(field) ? errors[field] : undefined;
  const handleBlur = (field: CatalogFieldName) => (): void =>
    setTouched((current) => new Set(current).add(field));
  const handleText =
    (field: Exclude<keyof CatalogFormValues, 'inStock'>) =>
    (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>): void =>
      setValues((current) => ({ ...current, [field]: event.target.value }));

  const field = (name: Exclude<keyof CatalogFormValues, 'inStock'>): TextFieldProps => ({
    id: catalogFieldId(name),
    value: values[name],
    onChange: handleText(name),
    onBlur: handleBlur(name),
    error: errorFor(name),
  });

  const handleStock = (event: ChangeEvent<HTMLInputElement>): void =>
    setValues((current) => ({ ...current, inStock: event.target.checked }));

  const handlePhoto = (event: ChangeEvent<HTMLInputElement>): void => {
    setPhoto(event.target.files?.[0] ?? null);
    setTouched((current) => new Set(current).add('photo'));
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    setHasSubmitted(true);
    if (!input) {
      const first = CATALOG_FIELD_ORDER.find((name) => errors[name]);
      if (first) document.getElementById(catalogFieldId(first))?.focus();
      return;
    }
    onSave({ input, image: photo ?? undefined });
  };

  const listed = CATALOG_FIELD_ORDER.flatMap((name) => {
    const message = errors[name];
    return message ? [{ fieldId: catalogFieldId(name), message }] : [];
  });
  const isChangedElsewhere =
    saveError instanceof ApiClientError && saveError.code === 'CATALOG_ITEM_CHANGED';
  const photoField = CATALOG_FIELDS.photo;

  return (
    <form className={styles.form} onSubmit={handleSubmit} noValidate>
      <div className={styles.photoColumn}>
        <CatalogPhotoFrame
          url={chosenPhotoUrl ?? item?.imageUrl ?? null}
          alt={photoField.previewAlt}
        />
        <Input
          label={item ? photoField.editLabel : photoField.label}
          helper={item ? photoField.editHelper : photoField.helper}
          error={errorFor('photo')}
          id={catalogFieldId('photo')}
          type="file"
          accept={PHOTO_TYPES}
          required={!item}
          className={styles.fileInput}
          onChange={handlePhoto}
        />
      </div>

      <div className={styles.fields}>
        <p className={dashboard.muted}>{CATALOG_COPY.requiredNote}</p>
        {hasSubmitted && listed.length > SUMMARY_THRESHOLD ? (
          <FormErrorSummary errors={listed} />
        ) : null}
        <Input label={CATALOG_FIELDS.name.label} required maxLength={200} {...field('name')} />
        <Select
          label={CATALOG_FIELDS.category.label}
          placeholder={CATALOG_FIELDS.category.placeholder}
          options={CATEGORY_OPTIONS}
          required
          {...field('category')}
        />
        <div className={styles.pair}>
          <Input
            label={CATALOG_FIELDS.price.label}
            helper={CATALOG_FIELDS.price.helper}
            inputMode="decimal"
            required
            {...field('price')}
          />
          <Input
            label={CATALOG_FIELDS.currency.label}
            helper={CATALOG_FIELDS.currency.helper}
            maxLength={3}
            autoCapitalize="characters"
            required
            {...field('currency')}
          />
        </div>
        <Input
          label={CATALOG_FIELDS.productUrl.label}
          helper={CATALOG_FIELDS.productUrl.helper}
          type="url"
          inputMode="url"
          required
          {...field('productUrl')}
        />
        <TextArea
          label={CATALOG_FIELDS.description.label}
          helper={CATALOG_FIELDS.description.helper}
          maxLength={2000}
          {...field('description')}
        />
        <Select
          label={CATALOG_FIELDS.style.label}
          placeholder={CATALOG_FIELDS.style.placeholder}
          options={STYLE_OPTIONS}
          {...field('style')}
        />
        <Input
          label={CATALOG_FIELDS.primaryColor.label}
          maxLength={32}
          {...field('primaryColor')}
        />
        <Input
          label={CATALOG_FIELDS.sizes.label}
          helper={CATALOG_FIELDS.sizes.helper}
          {...field('sizes')}
        />
        <Input
          label={CATALOG_FIELDS.deliveryDays.label}
          inputMode="numeric"
          {...field('deliveryDays')}
        />
        <Checkbox
          id={catalogFieldId('inStock')}
          label={CATALOG_FIELDS.inStock.label}
          checked={values.inStock}
          onChange={handleStock}
        />

        {saveError ? (
          <ErrorState
            message={errorMessageFor(reloadError ?? saveError)}
            onRetry={isChangedElsewhere ? onReload : undefined}
            retryLabel={CATALOG_COPY.reloadItem}
          />
        ) : null}
        <div className={styles.actions}>
          <ButtonLink variant="secondary" href="/catalog">
            {CATALOG_COPY.cancel}
          </ButtonLink>
          <Button type="submit" disabled={isSaving}>
            {isSaving ? CATALOG_COPY.saving : submitLabel}
          </Button>
        </div>
      </div>
    </form>
  );
}
