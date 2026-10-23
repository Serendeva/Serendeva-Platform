/** Emitted after a password reset or a password change committed: every earlier session of the account has been ended. */
export const PASSWORD_RESET_EVENT = 'user.password-reset';

export interface PasswordResetEvent {
  readonly userId: string;
}
