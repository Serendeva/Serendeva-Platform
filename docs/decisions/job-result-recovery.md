# Recovering a job result the API missed

- **Decision ID:** D-3 (engineering audit, 2026-12-15)
- **Status:** accepted (owner approved 2026-12-15)
- **Date:** 2026-12-15
- **Repositories:** Platform only. No change to the cross-repo contract (the schema hash `4dc408f2…` is unchanged; `removeOnComplete` is not in it).

## Context

The worker returns its result as the BullMQ return value, and the API learns of it through a `QueueEvents` listener (`modules/jobs/queue-events.listener.ts`). That listener starts at "now": an event emitted while the API is not connected (a deploy, a restart, a crash) is never delivered. The design already repairs this: `assets:sweep-orphans` looks at rows the database still shows open and asks BullMQ what happened (`reconcileJob`): still waiting or running is left alone, finished gets its real result applied, and only a job BullMQ no longer has is failed `TIMED_OUT`.

Two settings undermined it. Finished jobs left BullMQ after **1 hour** (`DEFAULT_JOB_OPTIONS.removeOnComplete.age = 3600`), and the reconcile ran **once a night** (02:30). A row only becomes a candidate after 60 minutes queued (15 minutes running), so by the time the sweep ran, BullMQ had dropped the finished job, `reconcileJob` saw it as missing, and a job that **succeeded** was recorded as failed `TIMED_OUT` (the garment marked failed, the user told, the files in R2 orphaned). Found by reading the code during the audit; not reproduced end to end.

## Problem

Close that window without a new queue, a new dependency, a contract change, or a second delivery path.

## Options considered

| Option | For | Against |
|---|---|---|
| A. Keep the nightly sweep as is | nothing to do | a deploy can turn a successful job into a failed one |
| B. Persist the last seen event id and resume `QueueEvents` from it | misses nothing across a restart | new state to store and reason about, still only helps after a restart |
| C. Keep finished jobs longer **and** reconcile every few minutes | one retention number and one schedule; repairs every cause (deploy, crash, Redis blip) | a little more Redis memory (bounded by the existing `count: 1000`) |
| D. Turn on the signed HTTP callback fallback in the worker | a second delivery path | AI-repo change, coordination, and the callback is deliberately unused today |

## Decision

Option C.

1. `removeOnComplete.age` becomes **24 hours** (`count: 1000` stays, so Redis memory is still bounded). A test pins the invariant: retention must exceed the 60-minute stale threshold plus the reconcile interval plus an hour of margin.
2. A new schedule `jobs-reconcile` runs **every 10 minutes**. It is the same job type, `assets:sweep-orphans`, with data `{ only: 'stale-jobs' }`, and the handler then runs only the stale-job part (no R2 walk, no deletes). Any other data runs the full sweep, so a typo cannot skip the R2 clean-up. Reusing the job type avoids a schema change: platform job types are listed in the contract schema, so a new one would need a contract version bump and an AI-repo sync.
3. The nightly full sweep stays as it was.

## Reasons

- Repairs the whole class of "event missed", not just restarts, and needs no new moving part.
- Recovery happens at most about 70 minutes after enqueue (60 to become a candidate, then the next 10-minute run), instead of after the next night, and the finished job is still in BullMQ when it does.
- The scoped run is cheap (one indexed query plus a BullMQ lookup per candidate), so every 10 minutes is affordable.

## Consequences

- Redis keeps finished jobs, with their payload and return value, for up to 24 hours. This is inside the 30-day retention of the same data in `processing_jobs` (`DATA_LIFECYCLE.md` §3), and `count: 1000` still caps it. An outage of the API longer than about 22 hours can still lose a result; that is the documented limit.
- The 60-minute and 15-minute stale thresholds are unchanged.
- `QueueEvents` still starts at "now"; if recovery within 10 minutes of the API starting is wanted, option B can be added later.

## Implementation plan (done in this change)

`DEFAULT_JOB_OPTIONS` (`packages/types/src/contracts.ts`), the `jobs-reconcile` schedule and its `data` (`platform.schedule.ts`, `QueueService.syncSchedules`, which now also updates a schedule whose data changed), the scoped run in `AssetsSweepOrphansHandler.handle`, tests, `CONTRACTS_AND_EVENTS.md` §2.2 and `OPERATIONS_AND_RELIABILITY.md` §4.1.
