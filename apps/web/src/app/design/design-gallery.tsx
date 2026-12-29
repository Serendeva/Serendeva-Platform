'use client';

import { COLOUR_NAMES, TYPE_STYLE_NAMES, colourVariableName } from '@serendeva/ui';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button, type ButtonVariant } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Chip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Eyebrow } from '@/components/ui/eyebrow';
import { Input } from '@/components/ui/input';
import { JobStatus } from '@/components/ui/job-status';
import { PrivacyNote } from '@/components/ui/privacy-note';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Stat } from '@/components/ui/stat';
import { TextArea } from '@/components/ui/text-area';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { errorMessageFor } from '@/lib/error-messages';
import { DataSection } from './data-section';
import styles from './design.module.css';
import { WidgetsSection } from './widgets-section';

const BUTTON_VARIANTS: readonly ButtonVariant[] = ['primary', 'secondary', 'ghost', 'danger'];

function Section({ title, children }: { title: string; children: ReactNode }): ReactNode {
  return (
    <section className={styles.section}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

const noop = (): void => undefined;

const GALLERY_OPTIONS = [
  { value: 'TOP', label: 'Top' },
  { value: 'DRESS', label: 'Dress' },
] as const;

export function DesignGallery(): ReactNode {
  return (
    <main className={styles.page}>
      <header className={styles.section}>
        <Eyebrow>Development only</Eyebrow>
        <h1>Design gallery</h1>
        <p className={styles.muted}>
          Every kit component in every variant and state, in the theme you pick below. Not part of
          the production build.
        </p>
        <ThemeToggle initial="system" />
      </header>

      <Section title="Colour">
        <div className={styles.grid}>
          {COLOUR_NAMES.map((name) => (
            <div key={name} className={styles.swatch}>
              <div
                className={styles.swatchColour}
                style={{ background: `var(${colourVariableName(name)})` }}
              />
              <code>{name}</code>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Type">
        {TYPE_STYLE_NAMES.map((name) => (
          <div
            key={name}
            style={{
              fontFamily:
                name.startsWith('title') || name === 'display' || name === 'metric'
                  ? 'var(--font-display)'
                  : 'var(--font-sans)',
              fontSize: `var(--type-${name.replace(/[A-Z]/g, (l) => `-${l.toLowerCase()}`)}-size)`,
              lineHeight: `var(--type-${name.replace(/[A-Z]/g, (l) => `-${l.toLowerCase()}`)}-line-height)`,
            }}
          >
            {name}: Your wardrobe, refined
          </div>
        ))}
      </Section>

      <Section title="Button">
        <div className={styles.row}>
          {BUTTON_VARIANTS.map((variant) => (
            <Button key={variant} variant={variant}>
              {variant}
            </Button>
          ))}
          <Button disabled>disabled</Button>
        </div>
        <div className={styles.row}>
          <Button size="sm">Small</Button>
          <Button size="md">Medium</Button>
          <Button size="lg">Large</Button>
        </div>
        <div className={styles.inverse}>
          <Button variant="inverse">inverse</Button>
        </div>
      </Section>

      <Section title="Badge and Chip">
        <div className={styles.row}>
          <Badge>Mobile exclusive</Badge>
          <Badge tone="success">Ready</Badge>
          <Badge tone="warning">Waiting</Badge>
          <Badge tone="danger">Failed</Badge>
        </div>
        <div className={styles.row}>
          <Chip label="All" count={24} selected onClick={noop} />
          <Chip label="Tops" count={9} onClick={noop} />
          <Chip label="Dresses" onClick={noop} />
          <Chip label="Disabled" disabled onClick={noop} />
        </div>
      </Section>

      <Section title="Input">
        <div className={styles.stack}>
          <Input label="Email" type="email" placeholder="you@example.com" />
          <Input label="With helper" helper="We never share it." />
          <Input label="With error" error={errorMessageFor(undefined)} defaultValue="oops" />
          <Input label="Disabled" disabled defaultValue="Read only" />
          <Select label="Category" placeholder="Choose a category" options={GALLERY_OPTIONS} />
          <Select label="With error" options={GALLERY_OPTIONS} error="Choose a category." />
          <TextArea label="Description" helper="Up to 2000 characters." />
          <Checkbox label="In stock" helper="Shoppers see it as available." defaultChecked />
          <Checkbox label="Disabled" disabled />
        </div>
      </Section>

      <Section title="Feedback">
        <div className={styles.grid}>
          <Card>
            <Skeleton height="1.5rem" width="60%" />
          </Card>
          <Skeleton aspectRatio={4 / 5} />
        </div>
        <Card>
          <EmptyState
            title="Your wardrobe is empty"
            message="Add your first piece to begin."
            actionLabel="Add garment"
            onAction={noop}
          />
        </Card>
        <ErrorState message={errorMessageFor(undefined)} onRetry={noop} />
        <PrivacyNote>Your photo is deleted as soon as your avatar is made.</PrivacyNote>
      </Section>

      <Section title="Job status">
        <div className={styles.stack}>
          <JobStatus
            state="queued"
            title="Linen shirt"
            message="In line — usually under a minute."
          />
          <JobStatus state="processing" title="Linen shirt" message="Removing the background…" />
          <JobStatus
            state="completed"
            title="Linen shirt"
            message="Your shirt is ready."
            action={{ label: 'View', onClick: noop }}
          />
          <JobStatus
            state="failed"
            title="Linen shirt"
            message="We couldn't process this photo. Try a clearer, well-lit one."
            action={{ label: 'Try again', onClick: noop }}
          />
        </div>
      </Section>

      <Section title="Stat">
        <div className={styles.rowTop}>
          <Stat label="Items viewed" value="1,204" delta="+12% this month" />
          <Stat label="Fit match" value="98%" />
          <Stat label="Clicks" isSuppressed />
        </div>
      </Section>
      <WidgetsSection />
      <DataSection />
    </main>
  );
}
