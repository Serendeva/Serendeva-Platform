/** The account fields that decide whether a sign-in may (re)activate it. */
export interface AccountState {
  readonly isActive: boolean;
  readonly suspendedAt: Date | null;
  readonly deletionRequestedAt: Date | null;
}

/**
 * True for an account that a sign-in must not switch on (#310): one an operator suspended, or one that
 * is inactive with no pending self-deletion (switched off by hand). A pending deletion is the only
 * inactive state a sign-in cancels (DATA_LIFECYCLE.md §4).
 */
export function isSwitchedOff(account: AccountState): boolean {
  return (
    account.suspendedAt !== null || (!account.isActive && account.deletionRequestedAt === null)
  );
}
