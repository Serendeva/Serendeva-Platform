import type { ReactElement, ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  makeStyles,
  radii,
  Screen,
  spacing,
  typography,
  Wordmark,
} from '../../../design-system';

interface AuthFormProps {
  readonly title: string;
  readonly subtitle: string;
  /** A failure that is not tied to one field (wrong credentials, no connection, ...). */
  readonly error?: string | null;
  /** Something the person should know that is not a failure, e.g. that their account is being closed. */
  readonly notice?: string | null;
  /** The fields and the submit button. */
  readonly children: ReactNode;
  /** The link to the other auth screen. */
  readonly footer: ReactNode;
}

/** Shared frame for the sign-in and sign-up screens: wordmark, heading, error banner, fields, footer. */
export function AuthForm({
  title,
  subtitle,
  error,
  notice,
  children,
  footer,
}: AuthFormProps): ReactElement {
  const styles = useStyles();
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
          <View style={styles.brand}>
            <Wordmark size="small" />
          </View>
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          <Text style={styles.subtitle}>{subtitle}</Text>

          {notice ? (
            <View style={styles.notice} accessibilityRole="alert">
              <Text style={styles.noticeText}>{notice}</Text>
            </View>
          ) : null}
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

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    flex: {
      flex: 1,
    },
    content: {
      flexGrow: 1,
      padding: spacing.lg,
    },
    brand: {
      marginBottom: spacing.xxl,
    },
    title: {
      ...typography.h1,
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
    notice: {
      borderWidth: 1,
      borderColor: colours.border,
      backgroundColor: colours.surface,
      borderRadius: radii.md,
      padding: spacing.md,
      marginBottom: spacing.md,
    },
    noticeText: {
      ...typography.body,
      color: colours.text,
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
  }),
);
