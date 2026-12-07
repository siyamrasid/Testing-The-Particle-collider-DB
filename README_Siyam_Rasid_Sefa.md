# Siyam Rasid Sefa: Contribution to Collider DB (Team 09)

**Name:** Siyam Rasid Sefa
**ID:** 2511384042
**Course:** CSE311L, Particle Collider Event and Decay Database
**File:** `collider_db_additions_Siyam_Rasid_Sefa.sql`

## What I added

The base database (`collider_db.sql`) holds the CMS collision data: runs, detectors, events, particles, decays and flagged events. I extended it with **five new tables** that model the people and the upkeep around the experiment: who the researchers are, which experiments they run, how detectors are maintained and calibrated, and what analyses they produce.

The original seven tables are **not modified**. My script only creates its own five tables and links to the originals through foreign keys.

| Table | Purpose | Key columns | Links to |
|---|---|---|---|
| `researcher` | People working on the experiments | `researcher_id` (PK), `full_name`, `email` (UNIQUE), `specialization`, `hire_date` | n/a |
| `experiment` | Experiments led by a researcher | `experiment_id` (PK), `experiment_name`, `researcher_id`, `start_date`, `end_date`, `status` (default `Planned`), `description` | `researcher` |
| `detector_maintenance` | Maintenance jobs done on a detector | `maintenance_id` (PK), `detector_id`, `researcher_id`, `maintenance_date`, `maintenance_type`, `cost`, `remarks` | `detector`, `researcher` |
| `detector_calibration` | Calibration readings vs. expected values | `calibration_id` (PK), `detector_id`, `calibration_date`, `calibration_value`, `expected_value`, `status`, `notes` | `detector` |
| `analysisresult` | Results of analyses done on collision events | `analysis_id` (PK), `event_id`, `researcher_id`, `analysis_type`, `result_value`, `result_date`, `conclusion` | `collisionevent`, `researcher` |

### Relationships

```
researcher 1 ──< experiment
researcher 1 ──< detector_maintenance >── 1 detector
researcher 1 ──< analysisresult      >── 1 collisionevent
detector   1 ──< detector_calibration
```

- One researcher can lead many experiments, perform many maintenance jobs and produce many analysis results.
- One detector can have many maintenance records and many calibration records.
- One collision event can have many analysis results.

## Sample data

Each of the five tables contains **500 rows (2,500 in total)**. The data is **synthetic demonstration data** (for example, researcher emails look like `researcher0001@collider-demo.example`), generated to make the tables usable for queries and the CRUD demo. It is not real CERN personnel data. The original event data in the base tables comes from the CMS dimuon dataset (CERN Open Data).

## How to set it up

1. Import the base database first:
   ```bash
   mysql -u root -p < collider_db.sql
   ```
2. Then import my additions:
   ```bash
   mysql -u root -p < collider_db_additions_Siyam_Rasid_Sefa.sql
   ```

**Warning:** my script starts by dropping and recreating its five tables, so running it again resets them to the original 500 rows each. Any rows you added, edited or deleted in those tables are lost. The seven original tables are never touched.

Order matters: the foreign keys point to `detector` and `collisionevent`, so `collider_db.sql` must be imported first.

## CRUD examples on my tables

**Create**
```sql
INSERT INTO researcher (full_name, email, specialization, hire_date)
VALUES ('Dr. Test User', 'test.user@collider-demo.example', 'Data Quality', '2026-01-15');
```

**Read**
```sql
-- Experiments with their lead researcher
SELECT e.experiment_name, e.status, r.full_name
FROM experiment e
JOIN researcher r ON r.researcher_id = e.researcher_id
ORDER BY e.start_date DESC
LIMIT 20;
```

**Update**
```sql
UPDATE experiment
SET status = 'Completed', end_date = CURDATE()
WHERE experiment_id = 1;
```

**Delete**
```sql
-- A child row can be deleted directly
DELETE FROM detector_calibration WHERE calibration_id = 1;

-- A researcher that other tables still reference cannot be deleted
-- (foreign key error). Delete or reassign the dependent rows first.
```

## Useful queries

```sql
-- Total maintenance cost per detector
SELECT d.name, SUM(m.cost) AS total_cost
FROM detector_maintenance m
JOIN detector d ON d.detector_id = m.detector_id
GROUP BY d.name;

-- Calibrations that drifted from the expected value
SELECT detector_id, calibration_date,
       ROUND(calibration_value - expected_value, 6) AS drift
FROM detector_calibration
ORDER BY ABS(calibration_value - expected_value) DESC
LIMIT 10;

-- Researchers with the most analysis results
SELECT r.full_name, COUNT(*) AS analyses
FROM analysisresult a
JOIN researcher r ON r.researcher_id = a.researcher_id
GROUP BY r.full_name
ORDER BY analyses DESC
LIMIT 10;
```

## Credits

This work continues from Shammi Akter Zihadi's part of the project, and Md. Musfiqur Rahman Saikat's tables (`trigger`, `event_trigger`, `flag_review`) build on top of it. His `flag_review` table references `researcher`, so my script must be imported before his.
