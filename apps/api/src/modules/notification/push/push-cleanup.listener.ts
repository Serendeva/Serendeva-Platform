import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  PASSWORD_RESET_EVENT,
  type PasswordResetEvent,
} from '../../../common/events/password-reset.event';
import {
  USER_DEACTIVATED_EVENT,
  type UserDeactivatedEvent,
} from '../../../common/events/user-deactivated.event';
import { PushTokenService } from './push-token.service';

/**
 * Forgets an account's phones when it can no longer vouch for them: a deletion was requested, or the
 * password was reset or changed (all sessions ended, and whoever held the phones may not be the owner;
 * after a change the phone that made it registers its token again with its new session). Runs after
 * the commit; the sender also skips deactivated accounts, so a lost event does not leave pushes going out.
 */
@Injectable()
export class PushCleanupListener {
  private readonly logger = new Logger(PushCleanupListener.name);

  constructor(private readonly tokens: PushTokenService) {}

  @OnEvent(USER_DEACTIVATED_EVENT)
  async onDeactivated({ userId }: UserDeactivatedEvent): Promise<void> {
    await this.forget(userId);
  }

  @OnEvent(PASSWORD_RESET_EVENT)
  async onPasswordReset({ userId }: PasswordResetEvent): Promise<void> {
    await this.forget(userId);
  }

  private async forget(userId: string): Promise<void> {
    try {
      await this.tokens.removeAllForUser(userId);
    } catch (err) {
      this.logger.warn(`Could not forget push tokens of ${userId}: ${String(err)}`);
    }
  }
}
