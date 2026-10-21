/** Emitted when an account is deactivated (account deletion requested); live connections must end. */
export const USER_DEACTIVATED_EVENT = 'user.deactivated';

export interface UserDeactivatedEvent {
  readonly userId: string;
}
