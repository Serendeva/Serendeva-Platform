/**
 * Operator command for account suspension (#310, #315, SECURITY.md §2.5). No HTTP route can suspend an
 * account; this is the only way, and it runs in the API container, where the configuration already
 * is. With `$C` as defined in docs/DEPLOYMENT.md (compose with `--env-file /opt/serendeva/.env.prod`):
 *
 *   $C exec api node dist/cli/account.js suspend someone@example.com --reason "Spam in garment names" --by dimath
 *   $C exec api node dist/cli/account.js lift someone@example.com --reason "Appeal accepted" --by dimath
 *
 * Both flags are required: each suspend and lift is recorded with who did it and why, and a suspension's
 * reason is emailed to the owner. It boots only what suspension needs (configuration, the database, the
 * token service, email and the event bus): no HTTP server, no queue consumers, no schedules.
 *
 * Exit codes: 0 done (or nothing to change), 1 no account with that address, 2 wrong arguments,
 * 3 the command failed (nothing changed), 4 done, but the notice email could not be sent.
 */
import { parseArgs } from 'node:util';
import { type INestApplicationContext, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ConfigModule } from '../config/config.module';
import { PrismaModule } from '../infrastructure/database/prisma.module';
import {
  AccountBeingErasedError,
  AccountSuspensionService,
  InvalidOperatorActionError,
  SUSPENSION_ACTOR_MAX,
  SUSPENSION_REASON_MAX,
  checkAction,
  type OperatorAction,
  type SuspensionOutcome,
} from '../modules/admin/account-suspension.service';
import { createEmailService } from '../modules/auth/services/email-provider';
import { EMAIL_SERVICE } from '../modules/auth/services/email.service';
import { TokenService } from '../modules/auth/services/token.service';
import { UserNotFoundException } from '../modules/user/exceptions/user.exceptions';

@Module({
  imports: [ConfigModule, PrismaModule, EventEmitterModule.forRoot()],
  providers: [
    TokenService,
    AccountSuspensionService,
    { provide: EMAIL_SERVICE, inject: [ConfigService], useFactory: createEmailService },
  ],
})
class AccountCommandModule {}

const USAGE = [
  'Usage: account <suspend|lift> <email> --reason "<why>" --by <operator>',
  `  --reason  1 to ${SUSPENSION_REASON_MAX} characters on one line; a suspension's reason is emailed to the owner`,
  `  --by      who is acting, 1 to ${SUSPENSION_ACTOR_MAX} characters; kept in the record, never shown to the owner`,
].join('\n');
const ACTIONS = ['suspend', 'lift'] as const;
type Action = (typeof ACTIONS)[number];

export const EXIT_CODES = { done: 0, noAccount: 1, usage: 2, failed: 3, noticeFailed: 4 } as const;

interface Command {
  readonly action: Action;
  readonly email: string;
  readonly who: OperatorAction;
}

function isAction(value: string | undefined): value is Action {
  return ACTIONS.some((action) => action === value);
}

/** The command, or `null` for anything malformed: a missing or empty flag, an unknown one, an extra word. */
function parseCommand(argv: readonly string[]): Command | null {
  let parsed;
  try {
    parsed = parseArgs({
      args: [...argv],
      options: { reason: { type: 'string' }, by: { type: 'string' } },
      allowPositionals: true,
      strict: true,
    });
  } catch {
    return null;
  }
  const [action, email, ...rest] = parsed.positionals;
  const { reason, by } = parsed.values;
  if (!isAction(action) || !email?.trim() || rest.length > 0) return null;
  if (reason === undefined || by === undefined) return null;
  try {
    return { action, email, who: checkAction({ reason, actor: by }) };
  } catch (err) {
    if (err instanceof InvalidOperatorActionError) return null;
    throw err;
  }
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
  const command = parseCommand(argv);
  if (!command) {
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
      command.action === 'suspend'
        ? await suspension.suspend(command.email, command.who)
        : await suspension.lift(command.email, command.who);
    print(describe(command.action, outcome));
    if (outcome.notice === 'failed') {
      print(
        'The notice email could not be sent; the change stands. Tell the owner another way, or run the same command again to retry the email.',
      );
      return EXIT_CODES.noticeFailed;
    }
    return EXIT_CODES.done;
  } catch (err) {
    if (err instanceof UserNotFoundException) {
      print('No account with that email address.');
      return EXIT_CODES.noAccount;
    }
    if (err instanceof AccountBeingErasedError) {
      print('The account is being erased by the nightly purge; it cannot be switched back on.');
      return EXIT_CODES.failed;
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
