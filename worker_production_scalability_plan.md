# Worker Directory — Production Reliability, Performance, and Scalability Plan

## Scope

This document reviews the current worker implementation in `main.py` and `tasks.py` and lists the changes recommended for a real deployment.

The current design is a PostgreSQL-backed polling worker using `asyncio`, `asyncpg`, `FOR UPDATE SKIP LOCKED`, transactions, and lease tokens. The goal is to maximize **correctness, throughput, fault tolerance, observability, and horizontal scalability** without introducing unnecessary infrastructure.

> **Important:** "maximum scalability" does not mean making every worker loop concurrent. It means creating a system that can safely scale horizontally, avoid duplicate work, minimize database contention, and degrade predictably under load.

---

# 1. Executive Summary

## Highest-priority problems

| Priority | Problem | Recommended fix |
|---|---|---|
| P0 | Fixed timeout can reclaim a legitimately long-running job | Use `lease_expires_at` + periodic lease heartbeat/renewal |
| P0 | Retry semantics are incomplete | Add `attempt_count`, `max_attempts`, `next_attempt_at`, and retry classification |
| P0 | At-least-once execution can still produce duplicate work | Make task execution idempotent and enforce database uniqueness |
| P0 | Worker can remain alive while dependencies are broken | Fail fast on required configuration/import/startup failures |
| P0 | Graceful shutdown is not fully coordinated with active jobs | Stop new claims, finish/timeout active work, then close resources |
| P1 | One worker connection is held across multiple task handlers | Acquire/release connections per handler or use bounded task concurrency |
| P1 | Pool size is disconnected from actual workload | Size pool from worker concurrency and DB capacity |
| P1 | Polling every fixed 5 seconds limits responsiveness and causes unnecessary DB polling | Configurable polling + exponential backoff; optionally PostgreSQL `LISTEN/NOTIFY` |
| P1 | Limited observability | Add structured logs, metrics, job duration, queue depth, failures, retries, and worker heartbeat |
| P1 | No explicit backpressure | Bound concurrency and prevent workers from overwhelming PostgreSQL |
| P1 | Placeholder handlers are invoked every cycle | Remove disabled handlers from the production registry |
| P2 | Large job result JSON may duplicate domain data | Store compact metadata/IDs instead of complete generated objects |
| P2 | Long explanatory comments are embedded in task code | Move architecture rationale to documentation |
| P2 | `tasks.py` is becoming a monolith | Split infrastructure and individual task handlers into modules |

---

# 2. Target Production Architecture

Recommended architecture:

```text
                         ┌──────────────────┐
                         │    FastAPI API   │
                         └────────┬─────────┘
                                  │
                       INSERT queued job
                                  │
                                  ▼
                  ┌──────────────────────────┐
                  │       PostgreSQL         │
                  │                          │
                  │ Job Queue                 │
                  │ - status                  │
                  │ - attempts                │
                  │ - lease_token             │
                  │ - lease_expires_at        │
                  │ - next_attempt_at         │
                  └────────────┬─────────────┘
                               │
                    claim with SKIP LOCKED
                               │
              ┌────────────────┴────────────────┐
              │                                 │
       Worker Replica 1                  Worker Replica N
              │                                 │
       ┌──────┴──────┐                   ┌──────┴──────┐
       │ bounded     │                   │ bounded     │
       │ task        │                   │ task        │
       │ concurrency │                   │ concurrency │
       └──────┬──────┘                   └──────┬──────┘
              │                                 │
              └──────────────┬──────────────────┘
                             │
                             ▼
                        PostgreSQL
```

For larger scale:

```text
API
 │
 ├── PostgreSQL job table
 │
 └── NOTIFY ──────────────┐
                           ▼
                     Worker replicas
                           │
                    claim from DB
                           │
                    bounded workers
                           │
                           ▼
                      PostgreSQL
```

For very high throughput, consider moving the queue to a dedicated broker such as RabbitMQ, Redis Streams, AWS SQS, Google Cloud Tasks/Pub/Sub, or another managed queue. PostgreSQL remains an excellent choice while the queue volume is moderate and the application already depends heavily on PostgreSQL.

---

# 3. P0 — Replace the Fixed Job Timeout With a Real Lease

## Current problem

The current worker uses a fixed:

```python
STUCK_PROCESSING_JOB_TIMEOUT_MINUTES = 10
```

and reclaims jobs based on `started_at`.

This creates a race:

```text
Worker A claims job
      │
      ├── job takes > 10 minutes
      │
      ▼
Worker B sees "stuck" job
      │
      ├── reclaims it
      ├── creates a new lease token
      └── starts the same job
```

The existing `lease_token` helps prevent the stale worker from committing after losing ownership, but it does not prevent duplicate processing from occurring.

## Best fix

Add:

```text
lease_token UUID
lease_expires_at TIMESTAMPTZ
```

Use a short lease, for example:

```text
lease duration: 2–5 minutes
heartbeat: every 30–60 seconds
```

Claim:

```sql
UPDATE variant_generation_job
SET
    status = 'processing',
    started_at = COALESCE(started_at, now()),
    lease_token = $2,
    lease_expires_at = now() + interval '5 minutes',
    attempt_count = attempt_count + 1
WHERE job_id = $1;
```

The worker periodically renews:

```sql
UPDATE variant_generation_job
SET lease_expires_at = now() + interval '5 minutes'
WHERE job_id = $1
  AND lease_token = $2
  AND status = 'processing';
```

If the worker crashes, the lease naturally expires.

A new worker may then reclaim it.

## Critical rule

Every mutation made by the worker must verify ownership:

```sql
WHERE job_id = $1
  AND lease_token = $2
  AND status = 'processing'
```

Never trust the worker's in-memory ownership state.

---

# 4. P0 — Add Retry Semantics

The current implementation mostly transitions failed jobs directly to `failed`.

This is insufficient for transient infrastructure failures.

Distinguish:

### Permanent failures

Examples:

```text
ExamNotReadyError
NoExamQuestionsError
invalid request data
invalid strategy
missing required exam configuration
```

Action:

```text
FAILED
```

### Transient failures

Examples:

```text
temporary PostgreSQL failure
connection reset
temporary network failure
service unavailable
lock timeout
```

Action:

```text
RETRY
```

## Recommended columns

```sql
attempt_count INTEGER NOT NULL DEFAULT 0,
max_attempts INTEGER NOT NULL DEFAULT 3,
next_attempt_at TIMESTAMPTZ,
last_error TEXT
```

## Retry schedule

Use exponential backoff with jitter:

```text
attempt 1 → 5 seconds
attempt 2 → 15 seconds
attempt 3 → 45 seconds
attempt 4 → 2 minutes
```

Cap the maximum delay.

Add random jitter so thousands of workers don't retry simultaneously.

---

# 5. P0 — Make Job Execution Idempotent

A production queue should assume:

> A job may execute more than once.

Reasons include:

- worker crashes
- lease expiry
- process termination
- network failures
- database failover
- retry
- deployment during processing

Therefore, variant generation should be safe to retry.

## Recommended design

Associate generated work with the job/session:

```text
variant_generation_job
        │
        └── generation_session
                │
                ├── variant
                ├── variant_question
                └── variant_answer_option
```

Use database constraints to prevent duplicate logical work.

For example, where appropriate:

```sql
UNIQUE(job_id, variant_number)
```

or a uniqueness constraint based on the domain's actual identity.

Do not rely only on Python checks such as:

```python
if not already_exists:
    insert()
```

Database constraints are safer under concurrency.

---

# 6. P0 — Verify Transaction Ownership

The worker intentionally wraps generation and completion in one transaction.

Keep that architecture.

However, verify that:

```python
generate_variants_for_exam(...)
```

does not independently commit the work.

The desired model is:

```text
worker transaction
│
├── read exam
├── generate variants
├── write variants
├── write audit log
└── mark job completed
        │
        ▼
      COMMIT
```

If anything fails:

```text
ROLLBACK
```

This provides atomicity.

The service layer should perform database operations against the supplied connection without unexpectedly committing the outer transaction.

---

# 7. P0 — Make Failure Updates Lease-Aware

The success path already checks whether the lease is still valid.

Make failure handling equally strict.

Instead of ignoring the result of:

```sql
UPDATE variant_generation_job
SET status = 'failed'
WHERE job_id = $1
  AND lease_token = $2
```

verify that exactly one row was changed.

Conceptually:

```python
result = await conn.execute(...)

if result != "UPDATE 1":
    logger.warning(
        "Job %s was no longer owned when failure was recorded",
        job_id,
    )
```

This prevents stale workers from modifying newer attempts.

---

# 8. P0 — Fail Fast on Broken Infrastructure

Currently, missing `DATABASE_URL` can leave the worker alive but idle.

That is undesirable in production.

A worker requiring PostgreSQL should normally behave as:

```text
startup
  ↓
validate configuration
  ↓
validate imports
  ↓
connect to DB
  ↓
start worker
```

If a required dependency is missing:

```text
log error
exit non-zero
```

Do not allow:

```text
container = RUNNING
worker = effectively broken
jobs = accumulating
```

Similarly, avoid handling required application imports inside every task invocation.

Import required services at startup or during a startup validation phase.

---

# 9. P1 — Improve Connection Pool Sizing

The current code uses:

```python
max_size=max(10, concurrency + 1)
```

This may create more DB connections than the worker actually needs.

Pool size should be based on:

```text
worker replicas
×
per-replica concurrency
```

and the PostgreSQL server's connection capacity.

Example:

```text
PostgreSQL max connections: 100

API pool budget:             40
Worker pool budget:          30
Admin/migrations:            10
Reserve:                     20
```

Never independently scale worker replicas without considering total database connections.

## Recommended approach

Make these configurable:

```text
WORKER_CONCURRENCY
WORKER_DB_POOL_MIN
WORKER_DB_POOL_MAX
```

Start conservatively.

---

# 10. P1 — Do Not Hold One DB Connection Across All Task Types

The current `other_task_handlers` loop acquires a connection and holds it while all handlers run.

Prefer:

```python
for task in handlers:
    async with pool.acquire() as conn:
        await task(conn)
```

This allows the connection to return to the pool between handlers.

For larger workloads, each task type can have its own bounded concurrency.

---

# 11. P1 — Add Explicit Backpressure

More concurrency is not automatically faster.

The bottleneck may be:

```text
PostgreSQL
CPU
memory
disk I/O
variant-generation algorithm
```

If 20 workers all perform expensive generation, the database may become slower rather than faster.

Use bounded concurrency:

```text
WORKER_CONCURRENCY=2
```

Then measure.

Scale horizontally only when throughput improves.

A useful deployment model is:

```text
1 container
2–4 concurrent jobs
```

followed by multiple replicas when needed.

---

# 12. P1 — Add Queue Depth Monitoring

You need to know when workers are falling behind.

Measure:

```sql
SELECT
    status,
    COUNT(*)
FROM variant_generation_job
GROUP BY status;
```

Monitor:

```text
queued jobs
processing jobs
failed jobs
retrying jobs
oldest queued job age
average job duration
P95 job duration
P99 job duration
```

The most useful scalability signal is often:

```text
oldest queued job age
```

rather than raw queue count.

---

# 13. P1 — Make Polling Configurable

Replace:

```python
timeout=5.0
```

with:

```text
WORKER_POLL_INTERVAL=5
```

Then support different values for environments.

Use backoff when queues are empty:

```text
0.5 sec
1 sec
2 sec
4 sec
5 sec max
```

When a job is found:

```text
immediately claim next job
```

This gives:

- low latency when busy
- low DB load when idle

---

# 14. P1 — Consider PostgreSQL LISTEN/NOTIFY

Polling is simple and reliable, but it creates unnecessary database queries when the queue is empty.

A better PostgreSQL-only architecture can be:

```text
API
 │
 ├── INSERT job
 │
 └── NOTIFY worker_jobs
              │
              ▼
           Worker
              │
              └── claim job with SKIP LOCKED
```

Important:

`NOTIFY` should be an optimization, not the source of truth.

The database job table remains authoritative.

The worker should still periodically poll as a fallback in case a notification is missed or the worker was disconnected.

---

# 15. P1 — Add Structured Logging

Use structured fields rather than relying entirely on formatted strings.

Every job log should ideally contain:

```text
task_type
job_id
exam_id
worker_id
attempt
status
duration_ms
```

Example:

```text
task=variant_generation
job_id=184
exam_id=22
worker_id=worker-3
attempt=2
status=completed
duration_ms=842
```

This makes logs easy to query in production systems.

---

# 16. P1 — Add Metrics

At minimum track:

### Counters

```text
worker_jobs_claimed_total
worker_jobs_completed_total
worker_jobs_failed_total
worker_jobs_retried_total
worker_jobs_lease_lost_total
worker_job_errors_total
```

### Histograms

```text
worker_job_duration_seconds
worker_queue_wait_seconds
worker_db_query_duration_seconds
```

### Gauges

```text
worker_active_jobs
worker_queue_depth
worker_pool_connections
```

Use Prometheus/OpenTelemetry-compatible instrumentation if your deployment environment supports it.

---

# 17. P1 — Add Worker Heartbeats

A process can be alive but unhealthy.

Track:

```text
worker_id
last_seen_at
status
```

Workers periodically update their heartbeat.

This lets you detect:

```text
container exists
but
worker is stuck
```

A heartbeat should never be used as the job lease itself. Keep worker health and job ownership separate.

---

# 18. P1 — Improve Graceful Shutdown

Desired behavior:

```text
SIGTERM
   │
   ├── stop accepting new jobs
   │
   ├── allow current jobs to finish
   │
   ├── renew active leases while finishing
   │
   ├── close DB pool
   │
   └── exit
```

Do not immediately terminate active work.

Also make the Docker stop grace period long enough for expected job completion.

If jobs can legitimately run for a long time, provide a maximum shutdown grace period and let unfinished work be reclaimed using the lease mechanism.

---

# 19. P1 — Separate Permanent and Transient Exceptions

Do not treat every `Exception` identically.

Recommended categories:

```text
PermanentJobError
TransientJobError
LeaseLostError
InfrastructureError
ProgrammingError
```

Then:

```text
PermanentJobError
    → failed

TransientJobError
    → retry

LeaseLostError
    → rollback / stop

InfrastructureError
    → retry/backoff

Unexpected programming error
    → fail safely + alert
```

This makes production behavior much more predictable.

---

# 20. P1 — Add Poison-Job Protection

A permanently broken job must not monopolize a worker.

Use:

```text
attempt_count >= max_attempts
```

then:

```text
FAILED
```

or move it to a dead-letter table.

Recommended metadata:

```text
failed_at
last_error
attempt_count
```

This allows operators to inspect the job and optionally replay it after fixing the underlying issue.

---

# 21. P1 — Optimize Database Queries

The worker relies heavily on queue queries.

Make sure the job table has indexes aligned with claim conditions.

For example, a partial index can be appropriate:

```sql
CREATE INDEX CONCURRENTLY idx_variant_job_queue
ON variant_generation_job (created_at)
WHERE status = 'queued';
```

If retry scheduling is added:

```sql
CREATE INDEX CONCURRENTLY idx_variant_job_ready
ON variant_generation_job (next_attempt_at, created_at)
WHERE status IN ('queued', 'retrying');
```

For processing leases:

```sql
CREATE INDEX CONCURRENTLY idx_variant_job_expired
ON variant_generation_job (lease_expires_at)
WHERE status = 'processing';
```

Verify actual indexes using `EXPLAIN (ANALYZE, BUFFERS)` rather than adding indexes blindly.

---

# 22. Optimize Queue Claiming

The claim query should:

1. use an appropriate partial index
2. avoid scanning completed jobs
3. claim the smallest possible batch
4. use `FOR UPDATE SKIP LOCKED`
5. commit the claim quickly

For maximum throughput, consider claiming small batches:

```text
claim 1
```

for expensive jobs, or:

```text
claim 5–20
```

for cheap jobs.

Do not claim huge batches because it increases lock duration and makes shutdown/recovery harder.

---

# 23. Keep Transactions Short

Do not perform unrelated slow operations inside a database transaction.

Good:

```text
BEGIN
  read
  generate database data
  write
  mark completed
COMMIT
```

Bad:

```text
BEGIN
  database work
  HTTP request
  external API call
  sleep
  expensive CPU work
COMMIT
```

Long transactions increase:

- lock duration
- MVCC bloat
- contention
- deadlock risk
- connection occupancy

Keep transactions focused on atomic database state transitions.

---

# 24. Watch CPU-Bound Work in Asyncio

`asyncio` does not make CPU-heavy Python work concurrent.

If variant generation performs significant CPU-bound computation:

```text
asyncio task
    ↓
CPU-heavy Python
    ↓
event loop blocked
```

For CPU-heavy generation, use:

```text
ProcessPoolExecutor
```

or separate worker processes/containers.

For I/O-heavy work, async concurrency is appropriate.

Measure before changing this.

---

# 25. Keep Expensive Task Types Separate

If variant generation is CPU-heavy and analytics is DB-heavy, don't necessarily give them the same worker pool.

A better production architecture could be:

```text
worker-variants
    └── high CPU / controlled concurrency

worker-analytics
    └── DB-oriented concurrency

worker-csv
    └── parsing / I/O
```

This prevents one task class from starving another.

This is especially valuable when the system scales.

---

# 26. Do Not Run Placeholder Handlers in Production

The current handlers include no-op implementations for:

```text
generate_answer_keys
import_csv_results
```

Do not repeatedly invoke them if they aren't implemented.

Instead, register only enabled handlers:

```python
TASK_HANDLERS = [
    ("analytics", compute_analytics),
]
```

Then add handlers when they become functional.

---

# 27. Reduce Job Result Duplication

The worker currently serializes generated variants into the job's JSON result.

Avoid storing complete domain objects if the same data is already in normalized tables.

Prefer:

```json
{
  "exam_id": 123,
  "variant_count": 5,
  "variant_ids": [101, 102, 103, 104, 105]
}
```

over copying every variant/question/answer object into the job record.

This reduces:

- PostgreSQL storage
- WAL volume
- JSON serialization
- network transfer
- query size

---

# 28. Add Timeouts to Individual Operations

A production worker should not allow an operation to hang indefinitely.

Use explicit timeouts where appropriate:

```text
database command timeout
job execution timeout
shutdown timeout
lease renewal timeout
```

Do not set the job timeout so low that legitimate work is reclaimed.

A useful distinction is:

```text
command timeout
lease timeout
maximum job runtime
```

These are different concepts and should not be represented by one number.

---

# 29. Add Database Lock/Deadlock Handling

With multiple worker replicas, contention becomes normal.

Handle transient database errors such as:

```text
deadlock detected
serialization failure
connection reset
temporary unavailable
```

with bounded retries and jitter.

Do not retry every database exception indiscriminately.

---

# 30. Protect Against Database Overload

Worker scaling must respect PostgreSQL capacity.

Use:

```text
API connection budget
+
worker connection budget
+
migration/admin budget
+
reserved capacity
<
PostgreSQL connection limit
```

Do not let autoscaling create unlimited database connections.

For larger deployments, consider a connection pooler such as PgBouncer where appropriate.

---

# 31. Add Deployment-Level Autoscaling Signals

If running in Kubernetes or another orchestrator, scale based on workload.

Useful signals:

```text
queue depth
oldest queued job age
active jobs
job latency
CPU
```

Example:

```text
queue depth > 50
    → increase workers

queue depth = 0
    → reduce workers
```

Do not scale purely on CPU if queue latency is your actual user-facing bottleneck.

---

# 32. Add Database Constraints for State Integrity

Your application should not rely entirely on Python to enforce valid state.

Consider constraints such as:

```text
status ∈ allowed states
attempt_count >= 0
max_attempts >= 1
completed_at only when completed/failed
lease_token required while processing
```

Use PostgreSQL constraints where practical.

---

# 33. Use Explicit Job State Transitions

Define a state machine:

```text
queued
  │
  ▼
processing
  │
  ├───────────────┐
  │               │
  ▼               ▼
completed       retrying
                  │
                  ▼
              processing
                  │
                  ▼
                failed
```

Avoid arbitrary status changes.

Document which transitions are valid.

---

# 34. Avoid Race Conditions in Reclamation

A reclaim operation should be atomic.

Use:

```sql
WHERE
    status = 'processing'
    AND lease_expires_at < now()
```

inside the same transaction that establishes the new lease.

Never:

```text
SELECT expired job
     ↓
application code
     ↓
UPDATE job
```

without protection.

Otherwise two workers can reclaim the same job.

---

# 35. Add Integration Tests for Concurrency

At minimum, test:

```text
Two workers claiming one job
Worker crash after claim
Lease expiry
Lease renewal
Stale worker completion
Stale worker failure
Retry
Maximum retry count
Duplicate job execution
Concurrent analytics refresh
Database connection failure
SIGTERM during active job
```

These tests are more important than simply testing that individual functions return the right values.

---

# 36. Load Test the Worker

Before deployment, test:

```text
10 jobs
100 jobs
1,000 jobs
10,000 jobs
```

Measure:

```text
throughput jobs/sec
P50 latency
P95 latency
P99 latency
DB CPU
DB connections
worker CPU
worker memory
queue wait time
```

Then determine the optimal:

```text
worker concurrency
pool size
number of replicas
poll interval
```

Do not assume maximum concurrency is maximum throughput.

---

# 37. Separate Queue Latency From Processing Latency

Measure:

```text
queue_wait =
started_at - created_at

processing_time =
completed_at - started_at

total_latency =
completed_at - created_at
```

This tells you whether the bottleneck is:

```text
too few workers
```

or:

```text
jobs themselves are too slow
```

That distinction is critical for scaling decisions.

---

# 38. Add Correlation IDs

Propagate a request/job correlation ID:

```text
HTTP request
   ↓
job_id
   ↓
worker logs
   ↓
audit log
```

Then a user action can be traced through:

```text
API
→ database
→ worker
→ generated variants
→ audit log
```

This is especially useful when debugging production failures.

---

# 39. Add Security Boundaries

Worker containers should use:

```text
non-root user
read-only filesystem where possible
minimal Linux capabilities
secret injection rather than hardcoded credentials
```

Only provide the worker with the database credentials and configuration it actually needs.

Do not mount unnecessary host paths.

---

# 40. Container Improvements

The worker container should ideally have:

```text
small base image
pinned dependencies
non-root user
health/readiness strategy
proper SIGTERM handling
reasonable stop grace period
restart policy
resource limits
```

Set resource limits so one pathological job cannot consume the entire host.

Example conceptual deployment:

```text
CPU request:     0.25–0.5
CPU limit:       1–2
Memory request:  256–512 MB
Memory limit:    512 MB–1 GB
```

Actual values should come from load testing.

---

# 41. Dependency and Version Management

Pin compatible dependency versions.

Especially ensure:

```text
Python version
asyncpg
FastAPI
Pydantic
PostgreSQL client behavior
```

are tested together.

Do not allow production containers to silently resolve different dependency versions.

---

# 42. Make Configuration Environment-Based

Move operational parameters out of source code:

```text
DATABASE_URL
WORKER_CONCURRENCY
WORKER_DB_POOL_MIN
WORKER_DB_POOL_MAX
WORKER_POLL_INTERVAL
WORKER_LEASE_SECONDS
WORKER_HEARTBEAT_SECONDS
WORKER_MAX_ATTEMPTS
WORKER_MAX_JOB_SECONDS
WORKER_SHUTDOWN_GRACE_SECONDS
```

Keep reasonable defaults for development.

---

# 43. Recommended Configuration

A starting point:

```env
WORKER_CONCURRENCY=2
WORKER_DB_POOL_MIN=1
WORKER_DB_POOL_MAX=4

WORKER_POLL_INTERVAL=2
WORKER_LEASE_SECONDS=300
WORKER_HEARTBEAT_SECONDS=60

WORKER_MAX_ATTEMPTS=3
WORKER_MAX_JOB_SECONDS=900

WORKER_SHUTDOWN_GRACE_SECONDS=30
```

These are starting values, not universal production values.

Benchmark and tune them.

---

# 44. Recommended Module Structure

As the worker grows, move from:

```text
worker/
├── main.py
└── tasks.py
```

to:

```text
worker/
├── __init__.py
├── main.py
├── runtime.py
├── polling.py
├── leases.py
├── retry.py
├── health.py
├── metrics.py
│
├── tasks/
│   ├── __init__.py
│   ├── variant_generation.py
│   ├── answer_keys.py
│   ├── csv_imports.py
│   └── analytics.py
│
└── tests/
    ├── test_leases.py
    ├── test_retry.py
    ├── test_variant_generation.py
    ├── test_analytics.py
    └── test_shutdown.py
```

Responsibilities:

```text
main.py
    startup/shutdown only

runtime.py
    worker lifecycle

polling.py
    queue polling/dispatch

leases.py
    claim/renew/reclaim

retry.py
    retry classification/backoff

health.py
    heartbeat/readiness

metrics.py
    observability

tasks/
    actual business operations
```

---

# 45. Recommended Job Table Model

A production-oriented job table should approximately contain:

```text
job_id
task_type

status

created_at
started_at
completed_at

attempt_count
max_attempts
next_attempt_at

lease_token
lease_expires_at

requested_by_user_id
exam_id

result
error_message
```

Optional:

```text
worker_id
last_heartbeat_at
failed_at
priority
correlation_id
```

---

# 46. Priority Queues

If some operations must be faster than others, add:

```text
priority
```

and claim:

```sql
ORDER BY priority DESC, created_at ASC
```

Use this sparingly.

Do not allow low-priority jobs to starve forever.

A fair scheduler may need aging:

```text
effective_priority =
base_priority + waiting_time_factor
```

---

# 47. Batch Processing

For cheap tasks, batch processing can dramatically reduce database round trips.

Instead of:

```text
claim 1
process 1

claim 1
process 1

claim 1
process 1
```

you can:

```text
claim 20
process batch
commit
```

But for expensive variant generation, small batches or one job at a time are usually safer.

Use batching based on task characteristics.

---

# 48. Caching

Do not add caching blindly.

For analytics, your existing:

```text
exam_analytics_cache
```

is appropriate because analytics are expensive and relatively stable between updates.

For variant generation, caching should not replace database consistency.

Prefer:

```text
database = source of truth
cache = optimization
```

---

# 49. Analytics Worker Improvements

The current analytics architecture is conceptually strong because the queue claim and cache update occur in one transaction.

Keep that.

Improve it with:

```text
retry handling
metrics
duration tracking
queue age
batching where safe
database indexes
```

Also make sure multiple refresh requests for the same exam collapse into one queue entry where possible.

Instead of:

```text
exam 123
exam 123
exam 123
exam 123
```

prefer:

```text
exam 123 → one pending refresh
```

This is a major scalability optimization for frequently updated results.

Use a unique constraint or upsert strategy to coalesce duplicate refresh requests.

---

# 50. CSV Import Worker Improvements

When implemented, do not process arbitrary CSVs inside one giant transaction.

Prefer:

```text
upload
  ↓
validate
  ↓
create import job
  ↓
stream/parse
  ↓
batch inserts
  ↓
commit batches
  ↓
update progress
```

For very large files, use PostgreSQL bulk loading where safe.

Validate file size and row limits.

Make each import idempotent.

---

# 51. Answer-Key Worker Improvements

When implemented:

```text
claim variant
  ↓
calculate answer key
  ↓
persist
  ↓
mark complete
```

Use a unique constraint or state check so two workers cannot generate conflicting answer keys.

If the answer key is deterministic, retries should be naturally idempotent.

---

# 52. When PostgreSQL Queueing Stops Being Appropriate

PostgreSQL is a good choice while:

```text
job volume is moderate
jobs are relatively durable
the application already uses PostgreSQL
```

Consider a dedicated queue when you reach requirements such as:

```text
very high job throughput
large burst traffic
many independent task types
millions of queued messages
complex routing
delayed delivery
priority scheduling
large-scale horizontal worker fleets
```

At that point, consider:

```text
RabbitMQ
Redis Streams
AWS SQS
Google Cloud Tasks/Pub/Sub
Azure Service Bus
```

Do not migrate merely because a message broker is more fashionable.

---

# 53. Recommended Production Evolution

## Phase 1 — Current project

Keep:

```text
PostgreSQL queue
asyncio worker
FOR UPDATE SKIP LOCKED
```

Add:

```text
real leases
retries
idempotency
metrics
structured logs
tests
```

## Phase 2 — Higher traffic

Add:

```text
LISTEN/NOTIFY
horizontal worker replicas
queue-depth autoscaling
separate task pools
```

## Phase 3 — Large scale

If PostgreSQL queue contention becomes a bottleneck:

```text
dedicated durable message broker
```

while PostgreSQL remains the system of record.

---

# 54. Anti-Patterns to Avoid

Do not:

```text
❌ infinitely retry failed jobs
❌ use one fixed timeout for every failure condition
❌ allow unlimited worker concurrency
❌ create an oversized DB connection pool
❌ hold transactions open during external network calls
❌ rely only on in-memory state
❌ rely only on worker heartbeats for job ownership
❌ trust application-level uniqueness without DB constraints
❌ store huge duplicate JSON blobs unnecessarily
❌ treat all exceptions as retryable
❌ let broken workers remain "healthy"
❌ scale workers without measuring DB capacity
❌ introduce Celery/RabbitMQ/etc. without an actual requirement
```

---

# 55. Final Recommended Priority List

If implementing this in the MCQ Exam Management Platform, do it in this order:

## P0 — Must fix

1. Replace timeout-based ownership with `lease_expires_at`.
2. Add lease heartbeat/renewal.
3. Make every state mutation lease-aware.
4. Add retry state and exponential backoff.
5. Make variant generation idempotent.
6. Verify outer transaction ownership.
7. Add database uniqueness constraints.
8. Fail fast on missing required configuration/dependencies.
9. Add concurrency/lease failure integration tests.

## P1 — Strongly recommended

10. Add queue depth and queue-age metrics.
11. Add structured logs.
12. Add job duration metrics.
13. Add worker heartbeat.
14. Add graceful shutdown coordination.
15. Make polling configurable.
16. Add exponential polling backoff.
17. Size DB pools from actual concurrency.
18. Add database query/index analysis.
19. Add transient DB error handling.
20. Add poison-job/dead-letter handling.
21. Add explicit backpressure.
22. Separate CPU-heavy and DB-heavy workloads if measurements justify it.

## P2 — Scalability improvements

23. PostgreSQL `LISTEN/NOTIFY`.
24. Horizontal worker replicas.
25. Queue-depth-based autoscaling.
26. Task-specific worker pools.
27. Batch processing where appropriate.
28. Queue coalescing for duplicate analytics refreshes.
29. Connection pooling strategy at deployment level.
30. Dedicated message broker only when PostgreSQL becomes the bottleneck.

---

# 56. Definition of "Production Ready"

The worker should not be considered production-ready until it can demonstrate:

```text
✓ Multiple workers can safely claim jobs concurrently
✓ A crashed worker's jobs are eventually reclaimed
✓ A slow legitimate worker does not lose its lease
✓ A stale worker cannot modify a newer attempt
✓ Transient errors retry automatically
✓ Permanent errors do not retry forever
✓ Duplicate execution does not corrupt data
✓ Database transactions remain atomic
✓ Worker shutdown does not corrupt active jobs
✓ Broken configuration causes an obvious deployment failure
✓ Queue backlog is observable
✓ Job latency is measurable
✓ Worker health is observable
✓ Database connection usage is bounded
✓ Worker concurrency is bounded
✓ Poison jobs cannot starve the queue
✓ Load tests establish actual throughput limits
✓ Horizontal worker scaling has been tested
```

---

# 57. Recommended End State

The ideal system for this project is:

```text
                       ┌──────────────┐
                       │    FastAPI   │
                       └──────┬───────┘
                              │
                         enqueue job
                              │
                              ▼
                 ┌─────────────────────────┐
                 │       PostgreSQL        │
                 │                         │
                 │ durable job state       │
                 │ retries                 │
                 │ leases                  │
                 │ idempotency             │
                 └───────────┬─────────────┘
                             │
                   LISTEN/NOTIFY + polling
                             │
              ┌──────────────┼──────────────┐
              ▼              ▼              ▼
          Worker 1       Worker 2       Worker N
              │              │              │
          bounded        bounded        bounded
          concurrency    concurrency    concurrency
              │              │              │
              └──────────────┼──────────────┘
                             │
                       PostgreSQL
                             │
                 ┌───────────┴───────────┐
                 │                       │
             Metrics                 Audit logs
                 │                       │
                 └───────────┬───────────┘
                             │
                       Monitoring
```

This gives you:

**durability + concurrency safety + retries + horizontal scaling + observability + controlled database load + graceful recovery.**

For the current MCQ platform, this is a stronger target than immediately replacing the worker with a larger task-queue framework.
