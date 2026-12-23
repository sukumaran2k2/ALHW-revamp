# Database scripts

SQL scripts for the tables added for sign-in security, roles, projects, drop requests and the project stage workbench. Use them when a DBA needs to review or apply the schema by hand, for example on a server where the application's database user may not create tables.

The application does the same on startup: `src/db/upgrade.js` renames old tables and updates existing ones, `sequelize.sync()` creates any missing table, and the master tables are filled when empty. You don't need the scripts for local development.

## Table names

Tables follow the Sagarmanthan Portal's naming:

- **`tbl_`** transaction tables, singular: `tbl_user`, `tbl_user_session`, `tbl_password_reset_token`, `tbl_project`, `tbl_project_drop_request`, `tbl_project_cost_revision`, `tbl_project_date_revision`, `tbl_project_substage`, `tbl_project_activity`, `tbl_project_expenditure`, `tbl_project_outcome`, `tbl_project_file`.
- **`mmt_`** master tables, the choices of the project form: `mmt_funding_category`, `mmt_plan`, `mmt_division`, `mmt_department`, `mmt_island_group`, `mmt_island`, `mmt_outcome_type`, `mmt_outcome_unit`, `mmt_criticality`, `mmt_quarter`, `mmt_title`, `mmt_project_sub_stage`, plus the lookup lists `mmt_project_stage` and `mmt_user_role`. Each has `<key>_id`, `<key>_name`, `sort_order` and `status` (1 = in use). Add a row to offer a new choice; set `status = 0` to retire one. Projects store the chosen name.

## SQL Server (`sqlserver/`)

Run them in this order:

| Script | What it does |
|---|---|
| `00_rename_tables.sql` | For a database set up before the renaming: renames the old tables (`users`, `projects`, …) to their `tbl_` names, with their indexes. Changes nothing on an empty or already renamed database. |
| `01_users.sql` | Updates `tbl_user`: renames the key column `id` to `user_id`, drops the old `login_id` column (users sign in with their email), removes the old two-role CHECK constraint, moves "Site Officer" users to "Nodal Officer", and adds `failed_login_count`, `locked_until`, `last_login_at` and `password_changed_at`. On an empty database it creates the table instead. |
| `02_auth_and_projects.sql` | Creates `tbl_user_session`, `tbl_password_reset_token`, `tbl_project` and `tbl_project_drop_request`, with their keys and indexes. |
| `03_seed_projects.sql` | Optional. Adds the 18 starting projects. It skips any project code that is already there. |
| `04_master_tables.sql` | Creates the `mmt_` master tables and fills each empty one with the old portal's choices. |
| `05_project_records.sql` | Adds the Project Details, tendering and completion columns to `tbl_project` (reference number, brief, scope, funding, plan, division, department, island, latitude/longitude, expected dates, awarded cost, actual completion date, closure cost). Drops the old sub-stage revision table and revised date columns, if present. Creates `tbl_project_cost_revision`, `tbl_project_substage` (planned and actual dates), `tbl_project_activity`, `tbl_project_expenditure` (one row per month: `month`, `year`), `tbl_project_outcome` and `tbl_project_file`. On an existing `tbl_project_expenditure` it adds `month` and `year` and replaces the old one-row-per-quarter unique index with one per month. |
| `06_spec_columns.sql` | Adds what the master table spec has and the database lacked: `created_by`/`updated_by` and codes (`department_code`, `division_code`, `group_code`, `island_code`) on the master tables, `password_status` and `password_last_reset_by` on `tbl_user`, `stage_updated_date` and `created_by` on `tbl_project`, `status`, `updated_by` and `updated_at` on `tbl_project_file`, `created_by` on `tbl_project_substage` and `tbl_project_expenditure`. Creates and fills `mmt_project_stage` (stages 1–4) and `mmt_user_role`. |
| `07_lists_from_database.sql` | Moves lists that used to be in the code into the database: creates and fills `mmt_criticality`, `mmt_quarter`, `mmt_title` and `mmt_project_sub_stage`, adds `stage_key`, `project_stage`, `step_label` and `step_hint` to `mmt_project_stage`, and replaces the text column `substage` of `tbl_project_substage` and `tbl_project_file` with `substage_id`. Drops the old `mmt_project_substage` table after pointing its foreign keys at `mmt_project_sub_stage` (same ids 1–4). Back up first: it drops a column and a table. |
| `08_planned_date_revisions.sql` | Creates `tbl_project_date_revision`, the history of the planned dates revised on the Project Planning and Under Tendering screens. `tbl_project_substage` holds the latest dates. Adds back its sub-stage foreign key if it was lost when `mmt_project_substage` was dropped. |
| `09_datetime_columns.sql` | Changes every `DATETIMEOFFSET` column to `DATETIME` holding Indian time (+05:30), as in the other portals: moves each value to +05:30 first, so no time shifts, and puts defaults back as `GETDATE()`. Changes nothing on a database that has no `DATETIMEOFFSET` columns. Back up first. |
| `10_project_status.sql` | Changes `tbl_project.status` from text (`Active` / `Dropped`) to `TINYINT`: 1 = active, 0 = dropped, default 1. Stops without changing anything if a value is neither. Changes nothing once the column is a number. `tbl_project_drop_request.status` stays text. Back up first. |
| `11_tendering_substages.sql` | Adds `sort_order` and `not_applicable_label` to `mmt_project_sub_stage` and `tech_sanction_cost` to `tbl_project`, then adds the new Under Tendering sub-stages (Tech. Sanction obtained to Contract Agreement Signed). Existing sub-stage ids do not change. |

```bash
for f in 00_rename_tables 01_users 02_auth_and_projects 03_seed_projects 04_master_tables 05_project_records 06_spec_columns 07_lists_from_database 08_planned_date_revisions 09_datetime_columns 10_project_status 11_tendering_substages; do
  sqlcmd -S <host>,1433 -U <user> -d <database> -C -b -i database/sqlserver/$f.sql || break
done
```

You can also open the scripts in SSMS or Azure Data Studio and run them there.

- You can run each script more than once. Each step checks first, and each script runs in a transaction, so a failure changes nothing.
- They create the same tables the application creates. Index names match the ones Sequelize uses, so the server doesn't add duplicate indexes when it starts.
- Date-time columns are `DATETIME` in Indian time (IST, +05:30), the time `GETDATE()` gives. The application reads and writes them in IST wherever it runs (`DB_TIME_ZONE`, default `Asia/Kolkata`, and `DB_UTC_OFFSET`, default `+05:30`).
- Allowed values (roles, stages, statuses, progress 0–100) are checked by the application, not by the database. Roles, stages, sub-stages, criticality, quarters and titles are checked against their master tables.
- `stage_key`, `substage_key` and the three role names are used by the application's rules: do not change them. `project_stage` is the value saved on projects: change it only together with `tbl_project.stage`.

Uploaded files (documents, site images, certificates) are not stored in the database. The API keeps them on disk under `UPLOAD_DIR` (default `server/uploads`, at most `UPLOAD_MAX_MB` per file, default 10). Back that folder up with the database. In Docker it is the `uploads` volume.

When a model in `src/models/` changes, update these scripts in the same commit.
