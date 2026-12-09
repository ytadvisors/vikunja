-- Idempotent, ID+title-guarded backfill for Fleet HQ instance project types (#1852).
-- Safe to run multiple times; skips any row whose title does not match the expected project.
-- Does not delete, rename, or modify any existing Kanban views or buckets.

UPDATE projects SET project_type = 'job_c2c'
 WHERE id = 4 AND LOWER(TRIM(title)) = 'b job automation' AND project_type <> 'job_c2c';

UPDATE projects SET project_type = 'job_c2c'
 WHERE id = 77 AND LOWER(TRIM(title)) = 'c2c' AND project_type <> 'job_c2c';

UPDATE projects SET project_type = 'customer'
 WHERE id = 76 AND LOWER(TRIM(title)) = 'prospects' AND project_type <> 'customer';

UPDATE projects SET project_type = 'customer'
 WHERE id = 64 AND LOWER(TRIM(title)) = 'l leads' AND project_type <> 'customer';
