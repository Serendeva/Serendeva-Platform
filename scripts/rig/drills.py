"""Worker-side failure drills for the local rig (BL-122). Not run by hand: `pnpm rig:drills` sends it into the worker
container (`docker exec -i ... python - <drill>`), where Redis, BullMQ and the worker are the real ones.

    mismatch   a job whose contract major version is not the worker's: the worker must answer with a coded FAILED result
               (CONTRACT_VERSION_MISMATCH, not retryable) after a single attempt.
    failing    a job that fails the same way on every attempt (the S3 server is stopped by the caller): after the
               configured attempts it must end in BullMQ's `failed` state, with its attempt count and reason kept.

Each drill prints one JSON line. The jobs are raw BullMQ jobs with no database row, so the API ignores them.
"""

import asyncio
import json
import sys
import time
import uuid
from datetime import UTC, datetime

from bullmq import Job, Queue

from shared.contracts import CONTRACT_VERSION
from worker.config import settings

ATTEMPTS = 3  # the platform's default (DEFAULT_JOB_OPTIONS.attempts)
BACKOFF_MS = 1000  # shorter than the platform's, so the drill takes seconds, not minutes
TIMEOUT_S = 180


def envelope(job_id: str, contract_version: str, data: dict[str, object]) -> dict[str, object]:
    return {
        "contractVersion": contract_version,
        "jobId": job_id,
        "traceId": f"trace_{job_id}",
        "userId": "user_drill",
        "enqueuedAt": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%S.000Z"),
        "data": data,
    }


async def run(queue_name: str, job_type: str, contract_version: str, data: dict[str, object]) -> dict[str, object]:
    options: dict[str, object] = {"connection": settings.REDIS_URL}
    if settings.QUEUE_PREFIX:
        options["prefix"] = settings.QUEUE_PREFIX
    queue = Queue(queue_name, options)
    job_id = f"drill_{uuid.uuid4().hex[:12]}"
    try:
        await queue.add(
            job_type,
            envelope(job_id, contract_version, data),
            {"jobId": job_id, "attempts": ATTEMPTS, "backoff": {"type": "exponential", "delay": BACKOFF_MS},
             "removeOnComplete": False, "removeOnFail": False},
        )
        deadline = time.monotonic() + TIMEOUT_S
        while time.monotonic() < deadline:
            job = await Job.fromId(queue, job_id)
            state = await job.getState() if job else "missing"
            if state in ("completed", "failed"):
                returned = job.returnvalue if job else None
                return {
                    "state": state,
                    "attemptsMade": job.attemptsMade if job else None,
                    "failedReason": job.failedReason if job else None,
                    "result": returned,
                    "seconds": round(TIMEOUT_S - (deadline - time.monotonic()), 1),
                }
            await asyncio.sleep(0.5)
        return {"state": "timeout"}
    finally:
        await queue.close()


async def main(drill: str) -> None:
    if drill == "mismatch":
        outcome = await run("avatar", "avatar:generate", "99.0.0", {"avatarId": "avatar_drill", "measurements": {}})
    elif drill == "failing":
        garment = {"garmentId": "garment_drill", "originalImageKey": "users/user_drill/garments/garment_drill/original.jpg",
                   "options": {"generate3d": False}}
        outcome = await run("garment", "garment:process", CONTRACT_VERSION, garment)
    else:
        raise SystemExit(f"unknown drill: {drill}")
    print(json.dumps(outcome))


asyncio.run(main(sys.argv[1] if len(sys.argv) > 1 else ""))
