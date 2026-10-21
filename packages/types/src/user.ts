import { z } from 'zod';
import type { Role } from './enums';

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'must be a #RRGGBB hex color');

export const registerSchema = z
  .object({
    email: z.string().email().toLowerCase(),
    password: z.string().min(8).max(128),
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
    newPassword: z.string().min(8).max(128),
  })
  .strict();
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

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
  readonly skinTone: string | null;
  readonly bodyDataConsent: boolean;
  readonly createdAt: string;
}

/** How long a deleted account waits before its data is purged (DATA_LIFECYCLE.md §4). */
export const ACCOUNT_DELETION_GRACE_DAYS = 30;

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
