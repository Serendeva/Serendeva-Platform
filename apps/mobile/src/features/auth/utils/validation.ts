import {
  loginSchema,
  registerSchema,
  type LoginInput,
  type RegisterInput,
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
  password: 'Use at least 8 characters.',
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
