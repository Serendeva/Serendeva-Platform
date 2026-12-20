import {
  PASSWORD_MIN_LENGTH,
  changePasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordRequestSchema,
  resetPasswordSchema,
  type ChangePasswordInput,
  type LoginInput,
  type RegisterInput,
  type ResetPasswordInput,
  type ResetPasswordRequestInput,
} from '@serendeva/types';
import type { ZodIssue } from 'zod';

export interface LoginValues {
  readonly email: string;
  readonly password: string;
}

export interface RegisterValues extends LoginValues {
  readonly firstName: string;
  readonly lastName: string;
  readonly confirmPassword: string;
}

export type FieldErrors<T> = Partial<Record<keyof T, string>>;

export type Validation<TValues, TInput> =
  | { readonly ok: true; readonly input: TInput }
  | { readonly ok: false; readonly errors: FieldErrors<TValues> };

/** Wording for the rules the shared schemas enforce. The schemas stay the source of the rules. */
const MESSAGES: Readonly<Record<string, string>> = {
  email: 'Enter a valid email address.',
  password: `Use at least ${PASSWORD_MIN_LENGTH} characters.`,
  firstName: 'Enter your first name.',
  lastName: 'Enter your last name.',
};

function toFieldErrors<T>(issues: readonly ZodIssue[]): FieldErrors<T> {
  const errors: Record<string, string> = {};
  for (const issue of issues) {
    const field = String(issue.path[0] ?? '');
    // Keep the first problem per field; one message at a time is enough to act on.
    if (field && !errors[field])
      errors[field] = MESSAGES[field] ?? 'This looks invalid.';
  }
  return errors as FieldErrors<T>;
}

export function validateLogin(
  values: LoginValues,
): Validation<LoginValues, LoginInput> {
  const result = loginSchema.safeParse({
    email: values.email.trim(),
    password: values.password,
  });
  if (result.success) return { ok: true, input: result.data };

  const errors = toFieldErrors<LoginValues>(result.error.issues);
  // Signing in only needs *a* password; the length rule belongs to registration.
  if (errors.password) errors.password = 'Enter your password.';
  return { ok: false, errors };
}

export function validateRegister(
  values: RegisterValues,
): Validation<RegisterValues, RegisterInput> {
  // confirmPassword is a client-side check only: the schema is strict and would reject it.
  const result = registerSchema.safeParse({
    email: values.email.trim(),
    password: values.password,
    firstName: values.firstName.trim(),
    lastName: values.lastName.trim(),
  });
  const errors: FieldErrors<RegisterValues> = result.success
    ? {}
    : toFieldErrors<RegisterValues>(result.error.issues);

  if (!errors.password && values.confirmPassword !== values.password) {
    errors.confirmPassword = 'Passwords do not match.';
  }

  if (result.success && Object.keys(errors).length === 0)
    return { ok: true, input: result.data };
  return { ok: false, errors };
}

export interface ForgotPasswordValues {
  readonly email: string;
}

export function validateForgotPassword(
  values: ForgotPasswordValues,
): Validation<ForgotPasswordValues, ResetPasswordRequestInput> {
  const result = resetPasswordRequestSchema.safeParse({
    email: values.email.trim(),
  });
  if (result.success) return { ok: true, input: result.data };
  return {
    ok: false,
    errors: toFieldErrors<ForgotPasswordValues>(result.error.issues),
  };
}

export interface NewPasswordValues {
  readonly newPassword: string;
  readonly confirmPassword: string;
}

/** The new password and its confirmation, with the email and token the emailed link carried. */
export function validateNewPassword(
  values: NewPasswordValues,
  link: { readonly email: string; readonly token: string },
): Validation<NewPasswordValues, ResetPasswordInput> {
  const result = resetPasswordSchema.safeParse({
    email: link.email,
    token: link.token,
    newPassword: values.newPassword,
  });
  const errors: FieldErrors<NewPasswordValues> = {};
  if (!result.success) {
    // The link's own fields are checked before the form is shown, so a problem here is the password.
    const newPasswordIssue = result.error.issues.some(
      issue => issue.path[0] === 'newPassword',
    );
    if (newPasswordIssue)
      errors.newPassword = `Use at least ${PASSWORD_MIN_LENGTH} characters.`;
  }
  if (!errors.newPassword && values.confirmPassword !== values.newPassword) {
    errors.confirmPassword = 'Passwords do not match.';
  }
  if (result.success && Object.keys(errors).length === 0) {
    return { ok: true, input: result.data };
  }
  return { ok: false, errors };
}

export interface ChangePasswordValues {
  readonly currentPassword: string;
  readonly newPassword: string;
  readonly confirmPassword: string;
}

/** The signed-in person's current password, the one they want, and the confirmation (client-side only). */
export function validateChangePassword(
  values: ChangePasswordValues,
): Validation<ChangePasswordValues, ChangePasswordInput> {
  const result = changePasswordSchema.safeParse({
    currentPassword: values.currentPassword,
    newPassword: values.newPassword,
  });
  const errors: FieldErrors<ChangePasswordValues> = {};
  if (!result.success) {
    for (const issue of result.error.issues) {
      if (issue.path[0] === 'currentPassword') {
        // Whatever is wrong with it (empty, absurdly long), it cannot be the password.
        errors.currentPassword ??= 'Enter your current password.';
      } else if (issue.path[0] === 'newPassword') {
        errors.newPassword ??=
          issue.code === 'too_big'
            ? 'Use no more than 128 characters.'
            : `Use at least ${PASSWORD_MIN_LENGTH} characters.`;
      }
    }
  }
  if (!errors.newPassword && values.newPassword === values.currentPassword) {
    errors.newPassword = 'Choose a password different from your current one.';
  }
  if (!errors.newPassword && values.confirmPassword !== values.newPassword) {
    errors.confirmPassword = 'Passwords do not match.';
  }
  if (result.success && Object.keys(errors).length === 0) {
    return { ok: true, input: result.data };
  }
  return { ok: false, errors };
}

/** Whether the emailed link carries what the API needs; a mangled link is not worth a form. */
export function isUsableLink(link: {
  readonly email?: string;
  readonly token?: string;
}): link is { readonly email: string; readonly token: string } {
  return (
    link.email !== undefined &&
    link.token !== undefined &&
    resetPasswordSchema
      .pick({ email: true, token: true })
      .safeParse({ email: link.email, token: link.token }).success
  );
}
