import { z } from 'zod';
import type { Role } from './enums';

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'must be a #RRGGBB hex color');

/** The rule for a password someone chooses: register, reset and change all hold it to the same one. */
/**
 * A new password is 10 to 128 characters (it was 8 to 128 before 2026-12-15). Only a *new* password is held to
 * this: sign-in checks the password against the stored hash, so an account made under the old rule still
 * signs in. Whether it is too common to accept is checked by the API (`password-policy.ts`), not here, so
 * the list does not ship inside the mobile bundle.
 */
export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;
const newPasswordSchema = z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH);

export const registerSchema = z
  .object({
    email: z.string().email().toLowerCase(),
    password: newPasswordSchema,
    firstName: z.string().min(1).max(80),
    lastName: z.string().min(1).max(80),
  })
  .strict();
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z
  .object({
    email: z.string().email().toLowerCase(),
    password: z.string().min(1),
  })
  .strict();
export type LoginInput = z.infer<typeof loginSchema>;

export const updateProfileSchema = z.object({
  firstName: z.string().min(1).max(80).optional(),
  lastName: z.string().min(1).max(80).optional(),
  skinTone: hexColor.nullish(),
});
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const refreshSchema = z
  .object({
    // Optional: web sends the refresh token via HttpOnly cookie instead of the body.
    refreshToken: z.string().min(20).optional(),
  })
  .strict();
export type RefreshInput = z.infer<typeof refreshSchema>;

export const resetPasswordRequestSchema = z
  .object({
    email: z.string().email().toLowerCase(),
  })
  .strict();
export type ResetPasswordRequestInput = z.infer<typeof resetPasswordRequestSchema>;

export const resetPasswordSchema = z
  .object({
    email: z.string().email().toLowerCase(),
    token: z.string().min(32),
    newPassword: newPasswordSchema,
  })
  .strict();
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

/**
 * `POST /auth/change-password` body. The current password is capped (not length-checked like a new one:
 * it only has to match what is stored) so a huge body is never hashed.
 */
export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1).max(128),
    newPassword: newPasswordSchema,
  })
  .strict();
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const verifyEmailSchema = z
  .object({
    email: z.string().email().toLowerCase(),
    token: z.string().min(32),
  })
  .strict();
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;

/** Safe user projection — NEVER include passwordHash or body metrics. */
export const publicUserSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  firstName: z.string(),
  lastName: z.string(),
  role: z.custom<Role>(),
  isVerified: z.boolean(),
});
export type PublicUser = z.infer<typeof publicUserSchema>;

export const authResponseSchema = z.object({
  user: publicUserSchema,
  accessToken: z.string(),
  refreshToken: z.string(),
});
export type AuthResponse = z.infer<typeof authResponseSchema>;

export const googleAuthSchema = z
  .object({
    idToken: z.string().min(20),
  })
  .strict();
export type GoogleAuthInput = z.infer<typeof googleAuthSchema>;

/** Own-profile projection for `GET /users/me`. NEVER include body metrics. */
export interface UserProfileResponse {
  readonly id: string;
  readonly email: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly role: Role;
  readonly isVerified: boolean;
  /** Whether the account has a password (false for Google-only accounts); never the hash itself. */
  readonly hasPassword: boolean;
  readonly skinTone: string | null;
  readonly bodyDataConsent: boolean;
  readonly createdAt: string;
}

/** How long a deleted account waits before its data is purged (DATA_LIFECYCLE.md §4). */
export const ACCOUNT_DELETION_GRACE_DAYS = 30;

/**
 * How long an account can stay suspended before the nightly purge erases it, like a deleted one, unless
 * the suspension is lifted first (#315, SECURITY.md §2.5; storage limitation). 12 months.
 */
export const SUSPENSION_RETENTION_DAYS = 365;

/**
 * `DELETE /users/me` body: proof it is the account holder, not just whoever holds an access token.
 * A password for accounts that have one, a fresh Google ID token for Google-only accounts.
 */
export const deleteAccountSchema = z
  .object({
    password: z.string().min(1).max(128).optional(),
    googleIdToken: z.string().min(1).max(4096).optional(),
  })
  .strict()
  .refine((value) => value.password !== undefined || value.googleIdToken !== undefined, {
    message: 'Send a password or a Google ID token to confirm.',
  });
export type DeleteAccountInput = z.infer<typeof deleteAccountSchema>;

/** `202` body of `DELETE /users/me`: logging in again before `purgeAt` cancels the deletion. */
export const deleteAccountResponseSchema = z.object({
  status: z.literal('PENDING_DELETION'),
  requestedAt: z.string().datetime(),
  purgeAt: z.string().datetime(),
});
export type DeleteAccountResponse = z.infer<typeof deleteAccountResponseSchema>;
