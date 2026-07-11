# Description

This PR implements database schema and service layer changes to preserve exam variant generation history. When instructors regenerate variants, the system now archives the previous generation instead of deleting it, maintaining student-variant assignments and answer keys.

**Problem:** Regenerating variants deleted all previous variants, breaking student-variant assignments and losing answer keys.

**Solution:** Archive variants with `is_active` flag instead of deleting. New generation sessions track who generated variants, when, and with what parameters.

**Changes:**
- **Sub-task 4.1:** New `variant_generation_session` table, added `generation_id` FK to `exam_variant`, indexes, constraints, and migration scripts
- **Sub-task 4.2:** Service layer functions to create sessions, archive generations, and link variants. Updated router endpoints to pass user_id for audit trail

**Requirements Satisfied:** UR2.7 (Manage Variants), UR2.13 (Student-Variant Tracking), UR2.14 (Answer Key Preservation), FR1.4 (Audit Logging)

Closes #4 (Sub-tasks 4.1 and 4.2)

## Type of change

- [ ] Bug fix (non-breaking change which fixes an issue)
- [x] New feature (non-breaking change which adds functionality)
- [ ] Breaking change (fix or feature that would cause existing functionality to not work as expected)
- [x] This change requires a documentation update

# How Has This Been Tested?

**Database Schema Tests:**
- [x] Automated validation script (`infrastructure/database/migrations/quick_test.sh`)
- [x] Manual testing with fresh database (docker-compose down -v && up)
- [x] Manual testing with existing database (migration script applied)
- [x] Verified table creation, columns, foreign keys, indexes, and constraints

**Service Layer Tests:**
- [x] Unit tests for generation session creation (`test_create_generation_session_*`)
- [x] Unit tests for archive functionality (`test_archive_active_generation_*`)
- [x] Unit tests for active generation queries (`test_get_active_generation_id_*`)
- [x] Integration test verifying DELETE is NOT called (`test_regenerate_archives_instead_of_deletes`)
- [x] Backward compatibility tests with legacy variants

**Manual Testing:**
```bash
# Database schema
cd infrastructure/database/migrations && bash quick_test.sh

# Service layer
cd backend && pytest tests/test_variant_history.py -v

# Integration tests (optional)
cd backend && pytest tests/integration/test_variant_generation.py -v
```

# Checklist:

- [x] I have performed a self-review of my own code
- [x] I have commented my code where needed
- [x] I have made corresponding changes to the documentation
- [x] My changes generate no new warnings
- [x] I have added tests that prove my fix is effective or that my feature works
- [x] New and existing unit tests pass locally with my changes
- [x] Any dependent changes have been merged and published in downstream modules
- [ ] Any UI changes have been checked to work on desktop, tablet, and mobile (UI changes in Sub-task 4.4)

---

## Additional Notes

**Backward Compatibility:** Fully backward compatible. Legacy variants (no `generation_id`) continue to work. Migration script handles existing data.

**Performance:** No measurable impact. Indexes ensure fast queries. Storage increases slightly (~1KB per variant per regeneration).

**Documentation:**
- Database schema: `infrastructure/database/migrations/README.md`
- Service layer: `backend/app/services/VARIANT_HISTORY_CHANGES.md`
- Testing guide: `infrastructure/database/migrations/TESTING_GUIDE.md`

**Next Steps:** Sub-task 4.3 (API endpoints for history), Sub-task 4.4 (Frontend UI)
