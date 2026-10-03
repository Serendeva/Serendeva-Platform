import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  Screen,
  colours,
  radii,
  spacing,
  typography,
} from '../../../design-system';

interface AuthFormProps {
  readonly title: string;
  readonly subtitle: string;
  /** A failure that is not tied to one field (wrong credentials, no connection, ...). */
  readonly error?: string | null;
  /** The fields and the submit button. */
  readonly children: ReactNode;
  /** The link to the other auth screen. */
  readonly footer: ReactNode;
}

/** Shared frame for the sign-in and sign-up screens: brand, heading, error banner, fields, footer. */
export function AuthForm({
  title,
  subtitle,
  error,
  children,
  footer,
}: AuthFormProps) {
  return (
    <Screen>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          // Lets a tap on the submit button register while the keyboard is still open.
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.brand}>Séréndeva</Text>
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          <Text style={styles.subtitle}>{subtitle}</Text>

          {error ? (
            <View style={styles.banner} accessibilityRole="alert">
              <Text style={styles.bannerText}>{error}</Text>
            </View>
          ) : null}

          <View style={styles.fields}>{children}</View>
          <View style={styles.footer}>{footer}</View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: spacing.lg,
  },
  brand: {
    ...typography.h1,
    color: colours.primary,
    marginBottom: spacing.xl,
  },
  title: {
    ...typography.h2,
    color: colours.text,
  },
  subtitle: {
    ...typography.body,
    color: colours.textSecondary,
    marginTop: spacing.xs,
    marginBottom: spacing.lg,
  },
  banner: {
    borderWidth: 1,
    borderColor: colours.error,
    borderRadius: radii.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  bannerText: {
    ...typography.body,
    color: colours.error,
  },
  fields: {
    gap: spacing.md,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.lg,
  },
});
