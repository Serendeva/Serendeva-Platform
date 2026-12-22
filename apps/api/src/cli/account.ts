/**
 * Operator command for account suspension (#310, SECURITY.md §2.5). No HTTP route can suspend an
 * account; this is the only way, and it runs in the API container, where the configuration already
 * is. With `$C` as defined in docs/DEPLOYMENT.md (compose with `--env-file /opt/serendeva/.env.prod`):
 *
 *   $C exec api node dist/cli/account.js suspend someone@example.com
 *   $C exec api node dist/cli/account.js lift someone@example.com
 *
 * It boots only what suspension needs (configuration, the database, the token service and the event
 * bus): no HTTP server, no queue consumers, no schedules. Exit codes: 0 done (or nothing to change),
 * 1 no account with that address, 2 wrong arguments, 3 the command failed (the reason is printed).
 */
import { type INestApplicationContext, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ConfigModule } from '../config/config.module';
import { PrismaModule } from '../infrastructure/database/prisma.module';
import {
  AccountSuspensionService,
  type SuspensionOutcome,
} from '../modules/admin/account-suspension.service';
import { TokenService } from '../modules/auth/services/token.service';
import { UserNotFoundException } from '../modules/user/exceptions/user.exceptions';

@Module({
  imports: [ConfigModule, PrismaModule, EventEmitterModule.forRoot()],
  providers: [TokenService, AccountSuspensionService],
})
class AccountCommandModule {}

const USAGE = 'Usage: account <suspend|lift> <email>';
const ACTIONS = ['suspend', 'lift'] as const;
type Action = (typeof ACTIONS)[number];

export const EXIT_CODES = { done: 0, noAccount: 1, usage: 2, failed: 3 } as const;

function isAction(value: string | undefined): value is Action {
  return ACTIONS.some((action) => action === value);
}

function describe(action: Action, outcome: SuspensionOutcome): string {
  if (action === 'suspend') {
    return outcome.changed
      ? `Account ${outcome.userId} suspended: sign-in refused, every session ended, phones forgotten.`
      : `Account ${outcome.userId} was already suspended; every session ended again.`;
  }
  if (!outcome.changed) {
    return outcome.deletionPending
      ? `Account ${outcome.userId} is not suspended; its deletion request is pending, so it stays off until the owner signs in (which cancels the deletion) or the purge erases it.`
      : `Account ${outcome.userId} is not switched off; nothing changed.`;
  }
  return outcome.deletionPending
    ? `Account ${outcome.userId}: suspension lifted, but its deletion request is still pending, so it stays off until the owner signs in (which cancels the deletion) or the purge erases it.`
    : `Account ${outcome.userId} switched back on; the owner signs in afresh.`;
}

/**
 * What the operator sees when the command fails unexpectedly: the error's kind only. A driver message can
 * hold a connection string, so the message itself is never printed.
 */
function failureLine(err: unknown): string {
  const kind = err instanceof Error ? err.name : typeof err;
  return `The command failed (${kind}). Check that the database is reachable and the API's configuration is complete.`;
}

/** Runs one command and returns its exit code. `print` receives every line meant for the operator. */
export async function runAccountCommand(
  argv: readonly string[],
  print: (line: string) => void,
): Promise<number> {
  const [action, email, ...rest] = argv;
  if (!isAction(action) || !email?.trim() || rest.length > 0) {
    print(USAGE);
    return EXIT_CODES.usage;
  }

  let app: INestApplicationContext | undefined;
  try {
    // abortOnError false: a boot failure (configuration, database) is reported here with its own exit
    // code instead of Nest ending the process with 1, which means "no such account".
    app = await NestFactory.createApplicationContext(AccountCommandModule, {
      logger: ['error', 'warn'],
      abortOnError: false,
    });
    const suspension = app.get(AccountSuspensionService);
    const outcome =
      action === 'suspend' ? await suspension.suspend(email) : await suspension.lift(email);
    print(describe(action, outcome));
    return EXIT_CODES.done;
  } catch (err) {
    if (err instanceof UserNotFoundException) {
      print('No account with that email address.');
      return EXIT_CODES.noAccount;
    }
    print(failureLine(err));
    return EXIT_CODES.failed;
  } finally {
    // A failing close must not turn a finished command into a crash or change its exit code.
    await app?.close().catch(() => undefined);
  }
}

// Run only as a script (`node dist/cli/account.js …`), never on import (the tests import it).
if (require.main === module) {
  runAccountCommand(process.argv.slice(2), (line) => process.stdout.write(`${line}\n`)).then(
    (code) => process.exit(code),
    (err: unknown) => {
      process.stderr.write(`${failureLine(err)}\n`);
      process.exit(EXIT_CODES.failed);
    },
  );
}
