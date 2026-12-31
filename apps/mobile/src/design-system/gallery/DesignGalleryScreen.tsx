import { useState, type ReactElement, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Heart from 'lucide-react-native/icons/heart';
import Shirt from 'lucide-react-native/icons/shirt';
import User from 'lucide-react-native/icons/user';
import { Badge } from '../components/Badge';
import { BottomSheet } from '../components/BottomSheet';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Chip } from '../components/Chip';
import { EmptyState } from '../components/EmptyState';
import { Eyebrow } from '../components/Eyebrow';
import { GarmentCard } from '../components/GarmentCard';
import { Input } from '../components/Input';
import { JobStatus } from '../components/JobStatus';
import { PrivacyNote } from '../components/PrivacyNote';
import { Screen } from '../components/Screen';
import { ScreenHeader } from '../components/ScreenHeader';
import { SearchField } from '../components/SearchField';
import { Skeleton } from '../components/Skeleton';
import { Stat } from '../components/Stat';
import { TabBar } from '../components/TabBar';
import { ToastProvider, useToast } from '../components/Toast';
import { Wordmark } from '../components/Wordmark';
import { makeStyles } from '../theme/makeStyles';
import { ThemeProvider } from '../theme/ThemeProvider';
import { spacing } from '../tokens/spacing';
import { typography } from '../tokens/typography';

interface DesignGalleryScreenProps {
  readonly onBack: () => void;
}

type GalleryTheme = 'light' | 'dark';

const noop = (): void => undefined;

/**
 * Every kit piece in its variants and states, in light or dark (DESIGN_SYSTEM.md §5: a piece is
 * done only with a gallery entry). Registered only in development builds; production never
 * includes the route. The whole screen, its toasts and its sheet follow the chosen theme, not the
 * app's.
 */
export function DesignGalleryScreen({
  onBack,
}: DesignGalleryScreenProps): ReactElement {
  const [theme, setTheme] = useState<GalleryTheme>('light');
  return (
    <ThemeProvider preference={theme}>
      <ToastProvider>
        <Gallery theme={theme} onTheme={setTheme} onBack={onBack} />
      </ToastProvider>
    </ThemeProvider>
  );
}

function Gallery({
  theme,
  onTheme,
  onBack,
}: {
  readonly theme: GalleryTheme;
  readonly onTheme: (theme: GalleryTheme) => void;
  readonly onBack: () => void;
}): ReactElement {
  const styles = useStyles();
  const showToast = useToast();
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [tab, setTab] = useState('wardrobe');
  const picture = <Skeleton aspectRatio={4 / 5} />;

  return (
    <Screen>
      <View testID="design-gallery" style={styles.fill}>
        <ScreenHeader title="Design gallery" onBack={onBack} />
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.row}>
            <Chip
              label="Light"
              selected={theme === 'light'}
              onPress={() => onTheme('light')}
            />
            <Chip
              label="Dark"
              selected={theme === 'dark'}
              onPress={() => onTheme('dark')}
            />
          </View>

          <Section name="Wordmark">
            <Wordmark />
            <Wordmark size="small" />
          </Section>

          <Section name="Eyebrow">
            <Eyebrow>New this week</Eyebrow>
          </Section>

          <Section name="Button">
            <Button title="Primary" onPress={noop} />
            <Button title="Secondary" variant="secondary" onPress={noop} />
            <Button title="Ghost" variant="ghost" onPress={noop} />
            <Button title="Accent" variant="accent" onPress={noop} />
            <Button title="Danger" variant="danger" onPress={noop} />
            <View style={styles.row}>
              <Button title="Small" size="sm" onPress={noop} />
              <Button title="Disabled" disabled onPress={noop} />
              <Button title="Loading" loading onPress={noop} />
            </View>
          </Section>

          <Section name="Chip">
            <View style={styles.row}>
              <Chip label="All" selected onPress={noop} />
              <Chip label="Tops" count={12} onPress={noop} />
              <Chip label="Favourites" icon={Heart} onPress={noop} />
              <Chip label="Disabled" disabled onPress={noop} />
            </View>
          </Section>

          <Section name="Badge">
            <View style={styles.row}>
              <Badge label="Primary" />
              <Badge label="Neutral" tone="neutral" />
              <Badge label="Error" tone="error" />
            </View>
          </Section>

          <Section name="Input">
            <Input label="Name" value={text} onChangeText={setText} />
            <Input
              label="Email"
              value="not-an-email"
              onChangeText={noop}
              error="Enter an email address, like name@example.com."
            />
          </Section>

          <Section name="SearchField">
            <SearchField
              value={search}
              onChangeText={setSearch}
              accessibilityLabel="Search the gallery"
              placeholder="Search your wardrobe"
            />
          </Section>

          <Section name="Card">
            <Card>
              <Text style={styles.body}>A card holds one thing.</Text>
            </Card>
          </Section>

          <Section name="Stat">
            <View style={styles.row}>
              <Stat label="Pieces" value="42" />
              <Stat label="Worn in 30 days" value="6" detail="of 10" />
              <Stat label="Favourites" value="3" />
            </View>
            <View style={styles.row}>
              <Stat label="Not known" value={null} />
              <Stat label="Opens" value="Ready" onPress={noop} />
            </View>
          </Section>

          <Section name="PrivacyNote">
            <PrivacyNote>
              Your body photos are deleted after the scan.
            </PrivacyNote>
          </Section>

          <Section name="EmptyState">
            <EmptyState
              title="Nothing here yet"
              message="Add your first garment to start."
              actionLabel="Add garment"
              onAction={noop}
            />
          </Section>

          <Section name="JobStatus">
            <JobStatus
              state="queued"
              title="Linen shirt"
              message="Waiting to start."
            />
            <JobStatus
              state="processing"
              title="Linen shirt"
              message="Analysing the photo."
            />
            <JobStatus
              state="completed"
              title="Linen shirt"
              message="Your top is ready."
              action={{ label: 'View', onPress: noop }}
            />
            <JobStatus
              state="failed"
              title="Linen shirt"
              message="Couldn’t process the photo. Try another."
            />
          </Section>

          <Section name="Skeleton">
            <Skeleton height={20} radius="sm" />
            <Skeleton width="60%" height={20} radius="sm" />
          </Section>

          <Section name="GarmentCard">
            <View style={styles.row}>
              <View style={styles.half}>
                <GarmentCard
                  name="Linen shirt"
                  meta="Tops"
                  image={picture}
                  isFavorite
                  onPress={noop}
                />
              </View>
              <View style={styles.half}>
                <GarmentCard
                  name="Wool coat"
                  meta="Outerwear"
                  image={picture}
                  status={{ label: 'Analysing', tone: 'neutral' }}
                  onPress={noop}
                />
              </View>
            </View>
            <GarmentCard
              name="Pleated skirt"
              meta="Bottoms"
              image={picture}
              detail="Worn 12 times"
              layout="list"
              onPress={noop}
            />
            <GarmentCard
              name="Silk scarf"
              meta="Accessories"
              image={picture}
              status={{ label: 'Failed', tone: 'error' }}
              layout="list"
              onPress={noop}
            />
          </Section>

          <Section name="Toast">
            <Button
              title="Show a toast"
              variant="secondary"
              onPress={() => showToast({ title: 'Your shirt is ready.' })}
            />
            <Button
              title="Show a toast with an action"
              variant="secondary"
              onPress={() =>
                showToast({
                  title: 'Garment deleted.',
                  action: { label: 'Undo', onPress: noop },
                })
              }
            />
          </Section>

          <Section name="BottomSheet">
            <Button
              title="Open a sheet"
              variant="secondary"
              onPress={() => setIsSheetOpen(true)}
            />
            <BottomSheet
              visible={isSheetOpen}
              title="Sort by"
              onClose={() => setIsSheetOpen(false)}
            >
              <Text style={styles.body}>Sheet content goes here.</Text>
            </BottomSheet>
          </Section>

          <Section name="ScreenHeader">
            <Text style={styles.body}>
              This screen’s own header, with a back control.
            </Text>
          </Section>

          <Section name="Screen">
            <Text style={styles.body}>
              This screen’s own frame: the background and the safe areas.
            </Text>
          </Section>

          <Section name="TabBar">
            <TabBar
              items={[
                { key: 'wardrobe', label: 'Wardrobe', icon: Shirt },
                { key: 'profile', label: 'Profile', icon: User },
              ]}
              activeKey={tab}
              onSelect={setTab}
            />
          </Section>
        </ScrollView>
      </View>
    </Screen>
  );
}

function Section({
  name,
  children,
}: {
  readonly name: string;
  readonly children: ReactNode;
}): ReactElement {
  const styles = useStyles();
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {name}
      </Text>
      {children}
    </View>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    // Painted here as well as by Screen, so the chosen theme is checkable in a test.
    fill: {
      flex: 1,
      backgroundColor: colours.background,
    },
    content: {
      padding: spacing.lg,
      gap: spacing.xl,
    },
    section: {
      gap: spacing.sm,
    },
    sectionTitle: {
      ...typography.label,
      color: colours.textSecondary,
    },
    row: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
    },
    half: {
      flex: 1,
    },
    body: {
      ...typography.body,
      color: colours.text,
    },
  }),
);
