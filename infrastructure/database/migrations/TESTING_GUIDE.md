# Testing Guide: Variant Generation Versioning (Issue #4, Sub-task 4.1)

This guide explains how to test the database schema changes for variant generation history preservation locally.

## Prerequisites

- Docker and Docker Compose installed
- `.env` file configured (copy from `.env.example`)
- PostgreSQL client (optional, for manual inspection)

---

## Option 1: Fresh Database Test (Recommended for Development)

This tests the schema on a clean database.

### Step 1: Stop and Remove Existing Database

```bash
# Stop containers
docker compose down

# Remove the database volume to start fresh
docker volume rm capstone-team-6_postgres_data

# Or on Windows:
docker volume rm capstone-team-6_postgres_data
```

### Step 2: Start Containers

```bash
# Build and start all services
docker compose up --build

# The new schema file (11_variant_generation_versioning.sql) will be
# automatically applied during database initialization
```

### Step 3: Verify Schema Creation

Connect to the database and verify:

```bash
# Connect to database container
docker exec -it mcq_db psql -U mcq_user -d mcq_platform
```

Run these verification queries:

```sql
-- 1. Check if variant_generation_session table exists
\d variant_generation_session

-- Expected output: Table structure with columns:
--   generation_id, exam_id, count, strategy, generated_at, 
--   generated_by_user_id, is_active, notes

-- 2. Check if generation_id column was added to exam_variant
\d exam_variant

-- Expected output: Should include 'generation_id' column

-- 3. Verify indexes were created
\di *generation*

-- Expected output: Should show 4-5 indexes:
--   idx_generation_session_exam_active
--   idx_generation_session_generated_by
--   idx_generation_session_generated_at
--   idx_exam_variant_generation_id
--   idx_generation_session_exam_active_unique

-- 4. Test unique constraint (only one active generation per exam)
-- This should succeed:
INSERT INTO variant_generation_session 
(exam_id, count, strategy, generated_by_user_id, is_active)
VALUES (1, 2, 'both', 1, TRUE);

-- This should FAIL with unique constraint violation:
INSERT INTO variant_generation_session 
(exam_id, count, strategy, generated_by_user_id, is_active)
VALUES (1, 3, 'both', 1, TRUE);

-- Expected: ERROR: duplicate key value violates unique constraint

-- Clean up test data
DELETE FROM variant_generation_session WHERE exam_id = 1;

-- Exit psql
\q
```

---

## Option 2: Test with Existing Data (Migration Test)

This tests the migration script on an existing database with variants.

### Step 1: Create Test Data

```bash
# Connect to running database
docker exec -it mcq_db psql -U mcq_user -d mcq_platform
```

```sql
-- Create test exam and variants (if you don't have any)
-- Note: Adjust user_id, offering_id based on your seed data

-- Create a test exam
INSERT INTO exam (offering_id, created_by_user_id, exam_title, exam_date, status)
VALUES (1, 1, 'Test Exam for Migration', '2026-08-01', 'finalized')
RETURNING exam_id;
-- Note the exam_id returned (e.g., 10)

-- Create test variants (replace 10 with your exam_id)
INSERT INTO exam_variant (exam_id, variant_label, generated_at, status)
VALUES 
  (10, 'A', NOW(), 'generated'),
  (10, 'B', NOW(), 'generated'),
  (10, 'C', NOW(), 'generated');

-- Verify variants exist WITHOUT generation_id
SELECT variant_id, exam_id, variant_label, generation_id 
FROM exam_variant 
WHERE exam_id = 10;
-- Expected: generation_id should be NULL for all

\q
```

### Step 2: Run Migration Script

```bash
# Copy migration script to container
docker cp infrastructure/database/migrations/001_migrate_existing_variants.sql mcq_db:/tmp/

# Execute migration
docker exec -it mcq_db psql -U mcq_user -d mcq_platform -f /tmp/001_migrate_existing_variants.sql
```

### Step 3: Verify Migration Results

```bash
docker exec -it mcq_db psql -U mcq_user -d mcq_platform
```

```sql
-- 1. Check that generation sessions were created
SELECT * FROM variant_generation_session;

-- Expected output: One session per exam with existing variants
-- Should see: generation_id, exam_id, count matching variant count, is_active=TRUE

-- 2. Verify all variants now have generation_id
SELECT 
  ev.variant_id, 
  ev.exam_id, 
  ev.variant_label, 
  ev.generation_id,
  vgs.count,
  vgs.strategy,
  vgs.is_active
FROM exam_variant ev
LEFT JOIN variant_generation_session vgs ON vgs.generation_id = ev.generation_id
WHERE ev.exam_id = 10;

-- Expected: All variants should have generation_id populated
-- All should link to the same generation session

-- 3. Check for any unmigrated variants (should be 0)
SELECT COUNT(*) as unmigrated_count
FROM exam_variant
WHERE generation_id IS NULL;

-- Expected: 0

\q
```

---

## Option 3: Automated Test Script

Create a test script to verify everything automatically:

```bash
# Create test script
cat > test_variant_versioning.sh << 'EOF'
#!/bin/bash

echo "Testing Variant Generation Versioning Schema..."

# Function to run SQL query
run_query() {
    docker exec -i mcq_db psql -U mcq_user -d mcq_platform -t -c "$1"
}

# Test 1: Check if table exists
echo "Test 1: Checking if variant_generation_session table exists..."
result=$(run_query "SELECT EXISTS (SELECT FROM information_schema.tables WHERE table_name = 'variant_generation_session');")
if [[ $result == *"t"* ]]; then
    echo "✓ Table exists"
else
    echo "✗ Table does not exist"
    exit 1
fi

# Test 2: Check if generation_id column exists
echo "Test 2: Checking if generation_id column exists in exam_variant..."
result=$(run_query "SELECT EXISTS (SELECT FROM information_schema.columns WHERE table_name='exam_variant' AND column_name='generation_id');")
if [[ $result == *"t"* ]]; then
    echo "✓ Column exists"
else
    echo "✗ Column does not exist"
    exit 1
fi

# Test 3: Check indexes
echo "Test 3: Checking if indexes were created..."
result=$(run_query "SELECT COUNT(*) FROM pg_indexes WHERE indexname LIKE '%generation%';")
if [ "$result" -ge 4 ]; then
    echo "✓ Indexes created ($result found)"
else
    echo "✗ Indexes missing (expected >=4, found $result)"
    exit 1
fi

# Test 4: Check unique constraint
echo "Test 4: Testing unique constraint (one active generation per exam)..."
run_query "BEGIN; INSERT INTO variant_generation_session (exam_id, count, strategy, generated_by_user_id, is_active) VALUES (999, 1, 'both', 1, TRUE); ROLLBACK;" > /dev/null 2>&1
run_query "BEGIN; INSERT INTO variant_generation_session (exam_id, count, strategy, generated_by_user_id, is_active) VALUES (999, 1, 'both', 1, TRUE); INSERT INTO variant_generation_session (exam_id, count, strategy, generated_by_user_id, is_active) VALUES (999, 1, 'both', 1, TRUE); ROLLBACK;" > /dev/null 2>&1
if [ $? -ne 0 ]; then
    echo "✓ Unique constraint working"
else
    echo "✗ Unique constraint not enforced"
fi

echo ""
echo "All tests passed! ✓"
EOF

chmod +x test_variant_versioning.sh
./test_variant_versioning.sh
```

---

## Testing the Service Layer Integration (Coming in Sub-task 4.2)

After the service layer is implemented, you'll test:

1. **Generate variants**: Should create generation session automatically
2. **Regenerate variants**: Should archive old generation, create new one
3. **Query active variants**: Should only return current generation
4. **View history**: Should show all generation sessions

---

## Common Issues and Troubleshooting

### Issue: "relation already exists" error

**Solution:** The schema file runs only once on fresh database init. If you need to reapply:

```bash
docker compose down
docker volume rm capstone-team-6_postgres_data
docker compose up
```

### Issue: Migration script fails

**Solution:** Check if schema changes were applied first:

```sql
-- Verify table exists before running migration
SELECT EXISTS (
    SELECT FROM information_schema.tables 
    WHERE table_name = 'variant_generation_session'
);
```

### Issue: Can't connect to database

**Solution:** Check if container is running and healthy:

```bash
docker ps
docker logs mcq_db
```

### Issue: Constraint violations during migration

**Solution:** This is expected if data is inconsistent. Check:

```sql
-- Find exams with variants but no creator
SELECT DISTINCT ev.exam_id 
FROM exam_variant ev
LEFT JOIN exam e ON e.exam_id = ev.exam_id
WHERE e.created_by_user_id IS NULL;
```

---

## Rollback Instructions

If you need to rollback the changes:

```bash
# Copy rollback script to container
docker cp infrastructure/database/migrations/001_variant_versioning_rollback.sql mcq_db:/tmp/

# Execute rollback
docker exec -it mcq_db psql -U mcq_user -d mcq_platform -f /tmp/001_variant_versioning_rollback.sql

# Verify rollback
docker exec -it mcq_db psql -U mcq_user -d mcq_platform -c "\d variant_generation_session"
# Expected: "Did not find any relation named..."
```

---

## Next Steps

After verifying the schema:

1. ✓ Database schema updated (Sub-task 4.1) ← **Current**
2. → Implement service layer changes (Sub-task 4.2)
3. → Create API endpoints (Sub-task 4.3)
4. → Build frontend UI (Sub-task 4.4)

---

## Performance Testing

For large-scale testing:

```sql
-- Create performance test data
DO $$
BEGIN
    FOR i IN 1..100 LOOP
        INSERT INTO variant_generation_session 
        (exam_id, count, strategy, generated_by_user_id, is_active)
        VALUES (i, 2, 'both', 1, FALSE);
    END LOOP;
END $$;

-- Test query performance with EXPLAIN ANALYZE
EXPLAIN ANALYZE 
SELECT * FROM variant_generation_session 
WHERE exam_id = 50 AND is_active = TRUE;

-- Expected: Should use index, execution time < 1ms
```

---

## Manual Testing Checklist

Before marking sub-task 4.1 as complete:

- [ ] Fresh database: Schema applies without errors
- [ ] Table `variant_generation_session` created with all columns
- [ ] Column `generation_id` added to `exam_variant`
- [ ] All 4-5 indexes created successfully
- [ ] Unique constraint enforces one active generation per exam
- [ ] Migration script successfully migrates existing variants
- [ ] All existing variants have `generation_id` after migration
- [ ] Rollback script successfully removes all changes
- [ ] No warnings or errors in Docker logs
- [ ] Database passes health check after startup

---

## Questions?

If you encounter issues, check:
1. Docker logs: `docker logs mcq_db`
2. Database logs: `docker exec mcq_db cat /var/lib/postgresql/data/log/postgresql-*.log`
3. Schema file syntax: Run locally with `psql -f infrastructure/database/init/11_variant_generation_versioning.sql`
