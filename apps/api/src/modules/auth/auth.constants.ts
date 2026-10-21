/**
 * Valid Argon2id hash (same cost params as PasswordService) with no corresponding real
 * password. Used to run a dummy verify on every rejection path that would otherwise fast-fail
 * without hashing (unknown email, a Google-only account with no passwordHash) so their latency is
 * statistically indistinguishable from the wrong-password-on-real-account path -- otherwise a
 * fast-fail is a timing oracle for account existence/type.
 */
export const DUMMY_PASSWORD_HASH =
  '$argon2id$v=19$m=65536,p=4,t=3$Gq0Hak76d5Nf/8bYz3F+/g$A7qDY+/h68wt/8+EW5vsx5xEyXUGAEuWSxxuchXHYZM';
