/**
 * Operator command for an account (#310, #315, SECURITY.md §2.5). No HTTP route can suspend an account or
 * act for someone who cannot sign in; this is the only way, and it runs in the API container, where the
 * configuration already is. With `$C` as defined in docs/DEPLOYMENT.md (compose with
 * `--env-file /opt/serendeva/.env.prod`):
 *
 *   $C exec api node dist/cli/account.js suspend someone@example.com --reason "Spam in garment names" --by dimath
 *   $C exec api node dist/cli/account.js lift someone@example.com --reason "Appeal accepted" --by dimath
 *   $C exec api node dist/cli/account.js erase someone@example.com --reason "Asked by email, 2026-12-23" --by dimath
 *   $C exec -T api node dist/cli/account.js export someone@example.com --reason "Access request" --by dimath > export.json
 *
 * `erase` and `export` serve the privacy requests of someone who cannot sign in (a suspended account):
 * `erase` requests deletion exactly as `DELETE /users/me` would (the purge erases the account 30 days
 * later), and `export` writes the owner's data export, and nothing else, to standard output.
 *
 * Both flags are required, once each: every action is recorded with who did it and why. Every reason is
 * shown to the owner (a suspension's in its email, all of them in their data export); the operator's name
 * never is. It boots only what the command needs (configuration, the database, tokens, email, the
 * export and the event bus): no HTTP server, no queue consumers, no schedules.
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
  type OperatorInput,
  type SuspensionOutcome,
} from '../modules/admin/account-suspension.service';
import { createEmailService } from '../modules/auth/services/email-provider';
import { EMAIL_SERVICE } from '../modules/auth/services/email.service';
import { formatEmailDate } from '../modules/auth/services/email-templates';
import { TokenService } from '../modules/auth/services/token.service';
import { DataExportAssembler } from '../modules/data-export/data-export.assembler';
import { UserNotFoundException } from '../modules/user/exceptions/user.exceptions';

@Module({
  imports: [ConfigModule, PrismaModule, EventEmitterModule.forRoot()],
  providers: [
    TokenService,
    DataExportAssembler,
    AccountSuspensionService,
    { provide: EMAIL_SERVICE, inject: [ConfigService], useFactory: createEmailService },
  ],
})
class AccountCommandModule {}

const USAGE = [
  'Usage: account <suspend|lift|erase|export> <email> --reason "<why>" --by <operator>',
  `  --reason  1 to ${SUSPENSION_REASON_MAX} characters on one line. The owner sees it: a suspension's in its`,
  '            email, every one in their data export.',
  `  --by      who is acting, 1 to ${SUSPENSION_ACTOR_MAX} characters; kept in the record, never shown to the owner`,
  '  export    writes the data export to standard output, nothing else: redirect it to a file.',
].join('\n');
const ACTIONS = ['suspend', 'lift', 'erase', 'export'] as const;
type Action = (typeof ACTIONS)[number];

export const EXIT_CODES = { done: 0, noAccount: 1, usage: 2, failed: 3, noticeFailed: 4 } as const;

interface Command {
  readonly action: Action;
  readonly email: string;
  readonly who: OperatorInput;
}

function isAction(value: string | undefined): value is Action {
  return ACTIONS.some((action) => action === value);
}

/**
 * The command, or `null` for anything malformed: a missing, empty or repeated flag (a repeat would
 * silently drop one reason), an unknown flag, an extra word.
 */
function parseCommand(argv: readonly string[]): Command | null {
  let parsed;
  try {
    parsed = parseArgs({
      args: [...argv],
      options: {
        reason: { type: 'string', multiple: true },
        by: { type: 'string', multiple: true },
      },
      allowPositionals: true,
      strict: true,
    });
  } catch {
    return null;
  }
  const [action, email, ...rest] = parsed.positionals;
  const { reason, by } = parsed.values;
  if (!isAction(action) || !email?.trim() || rest.length > 0) return null;
  if (reason?.length !== 1 || by?.length !== 1) return null;
  try {
    return { action, email, who: checkAction({ reason: reason[0] ?? '', actor: by[0] ?? '' }) };
  } catch (err) {
    if (err instanceof InvalidOperatorActionError) return null;
    throw err;
  }
}

function describe(action: 'suspend' | 'lift', outcome: SuspensionOutcome): string {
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

/** What to do after exit 4: only a suspend sends its email again when repeated. */
function noticeFailedLine(action: 'suspend' | 'lift'): string {
  return action === 'suspend'
    ? 'The notice email could not be sent; the suspension stands. Run the same suspend again to retry the email (it adds a second record), or tell the owner another way.'
    : 'The "active again" email could not be sent; the account is back on. A second lift sends nothing: tell the owner another way.';
}

/**
 * What the operator sees when the command fails unexpectedly: the error's kind only. A driver message can
 * hold a connection string, so the message itself is never printed.
 */
function failureLine(err: unknown): string {
  const kind = err instanceof Error ? err.name : typeof err;
  return `The command failed (${kind}). Check that the database is reachable and the API's configuration is complete.`;
}

async function run(
  service: AccountSuspensionService,
  command: Command,
  print: (line: string) => void,
): Promise<number> {
  const { action, email, who } = command;
  if (action === 'export') {
    // The file and nothing else: the operator redirects standard output into it.
    print(await service.exportData(email, who));
    return EXIT_CODES.done;
  }
  if (action === 'erase') {
    const outcome = await service.requestErasure(email, who);
    const when = formatEmailDate(outcome.erasureDate);
    print(
      outcome.changed
        ? `Account ${outcome.userId}: erasure requested. It is off now and is erased on or after ${when}.`
        : `Account ${outcome.userId} already had a deletion request; it is erased on or after ${when}.`,
    );
    return EXIT_CODES.done;
  }
  const outcome =
    action === 'suspend' ? await service.suspend(email, who) : await service.lift(email, who);
  print(describe(action, outcome));
  if (outcome.notice === 'failed') {
    print(noticeFailedLine(action));
    return EXIT_CODES.noticeFailed;
  }
  return EXIT_CODES.done;
}

/**
 * Runs one command and returns its exit code. `print` receives every line meant for the operator (for
 * `export`, the file itself).
 */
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
      // Nest writes warnings to standard output, which `export` keeps for the file alone; errors go to
      // standard error.
      logger: command.action === 'export' ? ['error'] : ['error', 'warn'],
      abortOnError: false,
    });
    return await run(app.get(AccountSuspensionService), command, print);
  } catch (err) {
    if (err instanceof UserNotFoundException) {
      print('No account with that email address.');
      return EXIT_CODES.noAccount;
    }
    if (err instanceof AccountBeingErasedError) {
      print('The account is being erased by the nightly purge; nothing was changed.');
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
