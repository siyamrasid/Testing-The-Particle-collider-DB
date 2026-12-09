# Collider DB: Team 09 (CSE311L)

A web app with full **Create, Read, Update, Delete** on a real MySQL database.
Event data comes from the CMS dimuon dataset (CERN Open Data, Run2010B).

```
Browser (public/index.html)  ──fetch /api/...──►  Express server (server.js)  ──SQL──►  MySQL (collider_db)
```

## Run it locally

**1. Install:** Node.js (v18+) and MySQL (XAMPP works).

**2. Create the database.** Import the four files in `sql/`, in this order:
```
1_collider_db.sql
2_collider_db_additions_Siyam_Rasid_Sefa.sql
3_collider_db_add_saikat_FIXED.sql
4_collider_db_lab06_automation.sql
```
With XAMPP: open phpMyAdmin → Import, one file at a time. Or from a terminal:
```bash
mysql -u root -p < sql/1_collider_db.sql
mysql -u root -p < sql/2_collider_db_additions_Siyam_Rasid_Sefa.sql
mysql -u root -p < sql/3_collider_db_add_saikat_FIXED.sql
mysql -u root -p < sql/4_collider_db_lab06_automation.sql
```

**3. Configure the connection.** Copy `.env.example` to `.env` and set your MySQL user and password (XAMPP default: user `root`, empty password).

**4. Start the app:**
```bash
npm install
npm start
```
Open **http://localhost:3000**.

## What the app does

| Operation | UI | HTTP route | SQL |
|---|---|---|---|
| Create | "+ Add new row" | `POST /api/:table` | `INSERT` |
| Read | table view, search, sort, pages | `GET /api/:table` | `SELECT … WHERE … ORDER BY … LIMIT` |
| Update | "Edit" button | `PUT /api/:table/:id` | `UPDATE … WHERE pk = ?` |
| Delete | "Delete" button | `DELETE /api/:table/:id` | `DELETE … WHERE pk = ?` |

It works on all 15 tables (7 original, 5 from Siyam Rasid Sefa, 3 from Md. Musfiqur Rahman Saikat). The column list and primary keys are read from the database itself, so the forms always match the schema.

Database rules are shown as readable messages: a bad foreign key, a duplicate email, or deleting a row that other tables still use.

## Demo script (15 minutes)

1. **Read:** open `collisionevent`, search, sort by `total_energy`.
2. **Create:** add a `researcher`, then add an `experiment` that uses its ID. Check the rows in phpMyAdmin.
3. **Trigger:** add a `collisionevent` with `total_energy` over 50. The row appears with `is_flagged = 1` and a new row appears in `flaggedevent`.
4. **Update:** edit the experiment's `status`.
5. **Delete:** delete the experiment, then the researcher. Try deleting the researcher first to show the foreign key protection.

## Files

- `server.js`: backend, all four operations
- `public/index.html`: frontend
- `sql/`: database scripts (import in numbered order)
- `legacy-dashboard/`: the earlier read-only browser demo (SQLite in the browser, not connected to MySQL)

## Changes made to the SQL files

- `1_collider_db.sql`: trigger now writes to `flaggedevent` (lowercase). The old `FlaggedEvent` fails on Linux/Mac/cloud hosts, where table names are case-sensitive.
- `3_…_FIXED.sql`: added backticks around the reserved word `trigger`, added missing semicolons, fixed `DROP TABLE flag_event` → `flag_review`, and re-mapped `flag_review.flag_id` to IDs that exist in `flaggedevent` (2 to 55).


## CSE311L Lab 06 — Database Automation

The additive Lab 06 extension introduces stored procedures (no-parameter, IN, OUT, IN+OUT, IF/ELSE and a multi-result research report), collision-energy validation triggers, and an update audit trail. It preserves the original INSERT triggers. See [`LAB06_TESTING_GUIDE.md`](LAB06_TESTING_GUIDE.md) for procedure calls, trigger demonstrations and cleanup commands.


## Lab 06 dashboard integration

The **Lab 06 · Automation** navigation item connects the stored procedures and trigger-generated records to the web UI through Express API routes:

- High-energy events and caller-selected energy threshold
- Collision classification and run energy statistics
- Flag count and trigger-generated `flaggedevent` records
- Collision update audit history
- Three-part research report

The existing `collisionevent` CRUD form also demonstrates the validation and audit triggers: inserting/updating a negative energy value is rejected by MySQL; changing an event's energy recalculates its flag and records the update in `collision_energy_audit`.

The Lab 06 SQL migration must be imported into `collider_db` before using these routes. The dashboard integration is not a substitute for running the SQL migration.