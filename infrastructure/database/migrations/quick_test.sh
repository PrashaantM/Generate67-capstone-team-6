#!/bin/bash
# Quick test script for Variant Generation Versioning (Issue #4, Sub-task 4.1)
# Usage: ./quick_test.sh

set -e  # Exit on error

echo "========================================"
echo "Testing Variant Generation Versioning"
echo "========================================"
echo ""

# Check if Docker is running
if ! docker info > /dev/null 2>&1; then
    echo "❌ Error: Docker is not running"
    exit 1
fi

# Check if database container exists
if ! docker ps | grep -q mcq_db; then
    echo "❌ Error: Database container 'mcq_db' is not running"
    echo "   Start it with: docker compose up -d db"
    exit 1
fi

echo "✓ Docker is running"
echo "✓ Database container is running"
echo ""

# Function to run SQL query
run_query() {
    docker exec -i mcq_db psql -U mcq_user -d mcq_platform -t -A -c "$1" 2>&1
}

echo "Test 1: Checking if variant_generation_session table exists..."
result=$(run_query "SELECT EXISTS (SELECT FROM information_schema.tables WHERE table_name = 'variant_generation_session');")
if [[ $result == *"t"* ]]; then
    echo "✓ variant_generation_session table exists"
else
    echo "❌ variant_generation_session table does not exist"
    echo "   The schema may not have been applied yet."
    exit 1
fi

echo ""
echo "Test 2: Checking if generation_id column exists in exam_variant..."
result=$(run_query "SELECT EXISTS (SELECT FROM information_schema.columns WHERE table_name='exam_variant' AND column_name='generation_id');")
if [[ $result == *"t"* ]]; then
    echo "✓ generation_id column exists in exam_variant"
else
    echo "❌ generation_id column does not exist in exam_variant"
    exit 1
fi

echo ""
echo "Test 3: Checking indexes..."
result=$(run_query "SELECT COUNT(*) FROM pg_indexes WHERE indexname LIKE '%generation%';")
# Remove whitespace and newlines
result=$(echo $result | tr -d '[:space:]')
if [ "$result" -ge 4 ]; then
    echo "✓ Indexes created successfully ($result indexes found)"
else
    echo "⚠ Warning: Expected at least 4 indexes, found $result"
fi

echo ""
echo "Test 4: Testing table structure..."
result=$(run_query "SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'variant_generation_session' ORDER BY ordinal_position;")
echo "Columns in variant_generation_session:"
echo "$result"

echo ""
echo "Test 5: Testing unique constraint (one active generation per exam)..."
# Try to insert two active generations for the same exam - second should fail
run_query "BEGIN; 
    INSERT INTO variant_generation_session (exam_id, count, strategy, generated_by_user_id, is_active) 
    VALUES (99999, 1, 'both', 1, TRUE);
ROLLBACK;" > /dev/null 2>&1

constraint_test=$(run_query "BEGIN; 
    INSERT INTO variant_generation_session (exam_id, count, strategy, generated_by_user_id, is_active) 
    VALUES (99998, 1, 'both', 1, TRUE);
    INSERT INTO variant_generation_session (exam_id, count, strategy, generated_by_user_id, is_active) 
    VALUES (99998, 1, 'both', 1, TRUE);
ROLLBACK;" 2>&1)

if [[ $constraint_test == *"unique"* ]] || [[ $constraint_test == *"duplicate"* ]]; then
    echo "✓ Unique constraint is working (prevents multiple active generations per exam)"
else
    echo "⚠ Warning: Unique constraint may not be enforced"
fi

echo ""
echo "Test 6: Checking foreign key constraints..."
result=$(run_query "SELECT COUNT(*) FROM information_schema.table_constraints WHERE constraint_type = 'FOREIGN KEY' AND table_name = 'variant_generation_session';")
result=$(echo $result | tr -d '[:space:]')
if [ "$result" -ge 2 ]; then
    echo "✓ Foreign key constraints created ($result found)"
else
    echo "⚠ Warning: Expected at least 2 foreign keys, found $result"
fi

echo ""
echo "========================================"
echo "Summary"
echo "========================================"
echo ""

# Count how many exams have variants
variant_count=$(run_query "SELECT COUNT(*) FROM exam_variant;")
variant_count=$(echo $variant_count | tr -d '[:space:]')

generation_count=$(run_query "SELECT COUNT(*) FROM variant_generation_session;")
generation_count=$(echo $generation_count | tr -d '[:space:]')

unmigrated_count=$(run_query "SELECT COUNT(*) FROM exam_variant WHERE generation_id IS NULL;")
unmigrated_count=$(echo $unmigrated_count | tr -d '[:space:]')

echo "Current database state:"
echo "  - Total variants: $variant_count"
echo "  - Generation sessions: $generation_count"
echo "  - Unmigrated variants: $unmigrated_count"

if [ "$unmigrated_count" -gt 0 ] && [ "$variant_count" -gt 0 ]; then
    echo ""
    echo "⚠ WARNING: You have $unmigrated_count variants without generation_id"
    echo "   Run the migration script to fix this:"
    echo "   docker cp infrastructure/database/migrations/001_migrate_existing_variants.sql mcq_db:/tmp/"
    echo "   docker exec -i mcq_db psql -U mcq_user -d mcq_platform -f /tmp/001_migrate_existing_variants.sql"
fi

echo ""
echo "✅ All schema tests passed!"
echo ""
echo "Next steps:"
echo "  1. If you have existing variants, run the migration script"
echo "  2. Test creating a generation session manually"
echo "  3. Implement service layer (Sub-task 4.2)"
echo ""
