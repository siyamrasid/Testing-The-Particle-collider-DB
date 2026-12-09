# CSE311L Lab 06 — Collider DB implementation guide

This extension adapts **Database Automation (Stored Procedures and Triggers)** to the existing `collider_db` schema. It is additive: import the original three SQL files first, then this extension.

## Import order

1. `sql/1_collider_db.sql`
2. `sql/2_collider_db_additions_Siyam_Rasid_Sefa.sql`
3. `sql/3_collider_db_add_saikat_FIXED.sql`
4. `sql/4_collider_db_lab06_automation.sql`

In phpMyAdmin, select the `collider_db` database, open **Import**, and import the fourth file. The script uses `DELIMITER $$` for stored routines and triggers.

## Stored procedures

| Lab concept | Procedure | Purpose |
|---|---|---|
| No parameters | `GetHighEnergyCollisions()` | Lists collision events above 50 GeV with detector and run information |
| IN parameter | `GetCollisionsAboveEnergy(IN p_min_energy)` | Returns events at or above a caller-supplied energy |
| OUT parameter | `CountFlaggedCollisions(OUT p_flagged_count)` | Returns the number of rows in `flaggedevent` |
| IN + OUT parameters | `GetRunEnergyStats(...)` | Returns event count, average energy and maximum energy for a run |
| IF / ELSE | `ClassifyCollisionEnergy(...)` | Classifies an event as STANDARD, HIGH, ULTRA_HIGH, UNKNOWN or NOT_FOUND |
| Multi-result challenge | `RunColliderResearchReport()` | Returns top-energy events, detector activity and researcher analysis workload |

Example calls:

```sql
CALL GetHighEnergyCollisions();
CALL GetCollisionsAboveEnergy(75);

CALL CountFlaggedCollisions(@flag_count);
SELECT @flag_count AS total_flagged_collisions;

CALL GetRunEnergyStats(1, @event_count, @avg_energy, @max_energy);
SELECT @event_count, @avg_energy, @max_energy;

CALL ClassifyCollisionEnergy(12, @energy_class);
SELECT @energy_class;

CALL RunColliderResearchReport();
```

## Triggers

The original database already contains two INSERT triggers:

- `trg_flag_before`: sets `collisionevent.is_flagged = 1` when `total_energy > 50`.
- `trg_flag_after`: inserts a record into `flaggedevent` when `total_energy > 50`.

The Lab 06 extension preserves those triggers and adds:

- `trg_validate_collision_before_insert`: rejects negative energy and sets the initial flag state.
- `trg_validate_collision_before_update`: rejects negative energy and recalculates `is_flagged` after an update.
- `trg_audit_collision_after_update`: records old/new energy, old/new flag state, database user and timestamp in `collision_energy_audit`. When an event crosses above 50 GeV, it also adds a row to `flaggedevent`.

**Scientific-data choice:** negative energy is rejected with `SIGNAL SQLSTATE '45000'` rather than silently replaced with an arbitrary value. This preserves the integrity of the recorded measurement.

## Demonstrate the triggers

Choose an existing event ID and save its original energy first:

```sql
SELECT event_id, total_energy, is_flagged
FROM collisionevent
WHERE event_id = 12;

SET @old_energy = (
  SELECT total_energy FROM collisionevent WHERE event_id = 12
);

UPDATE collisionevent
SET total_energy = @old_energy + 1
WHERE event_id = 12;

SELECT *
FROM collision_energy_audit
WHERE event_id = 12
ORDER BY audit_id DESC;

-- Restore the original energy after the demonstration.
UPDATE collisionevent
SET total_energy = @old_energy
WHERE event_id = 12;
```

A negative-energy update should fail:

```sql
UPDATE collisionevent
SET total_energy = -1
WHERE event_id = 12;
```

Inspect the objects:

```sql
SHOW PROCEDURE STATUS WHERE Db = DATABASE();
SHOW TRIGGERS FROM collider_db;
SELECT * FROM collision_energy_audit ORDER BY changed_at DESC;
```

## Notes

- This extension expects the database name `collider_db` and the tables/columns in the repository's three existing SQL imports.
- The audit table intentionally has no foreign key to `collisionevent`, so historical audit rows are not erased by deleting an event.
- `flaggedevent` remains a historical record. Lowering an event's energy does not delete its earlier flag record.
- The trigger definitions use multiple triggers for different timings/events on `collisionevent`. Use a current MySQL/MariaDB release that supports multiple triggers for the same table/event/timing.
- The SQL file is a manual database migration. It does not automatically execute when the Node.js server starts.


## Use Lab 06 from the web dashboard

After importing all four SQL files and starting the Node.js app, open localhost:3000 and choose **Lab 06 · Procedures & Triggers** in the left sidebar.

The Lab 06 panel is connected to Express routes in server.js; the routes call the actual MySQL stored procedures rather than reimplementing their logic in JavaScript.

| Dashboard control | Database feature |
|---|---|
| Insert test collision | collisionevent INSERT triggers validate energy and set the flag; the existing AFTER INSERT trigger records high-energy events |
| Run parameterized procedure | GetCollisionsAboveEnergy(?) |
| Show high-energy events | GetHighEnergyCollisions() |
| Count flagged events | CountFlaggedCollisions(OUT ...) |
| Get run statistics | GetRunEnergyStats(IN, OUT, OUT, OUT) |
| Classify energy | ClassifyCollisionEnergy(IN, OUT) |
| Generate multi-part report | RunColliderResearchReport() |
| View trigger audit log | Reads collision_energy_audit, populated by trg_audit_collision_after_update |

To demonstrate the update audit trigger, open the normal collisionevent table, edit an event's total_energy, save it, then return to the Lab 06 panel and choose **View trigger audit log**. The edit is performed by the existing CRUD interface; MySQL executes the audit trigger automatically.

The app does not create or import SQL objects on startup. If the fourth SQL file has not been imported, Lab 06 endpoints will return a database error explaining that the procedure or audit table is missing.
