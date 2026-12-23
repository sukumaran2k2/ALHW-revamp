/*
  ALHW Portal - project details and stage workbench records (SQL Server)

  Requires dbo.tbl_user and dbo.tbl_project (run 01_users.sql and
  02_auth_and_projects.sql first). Safe to run more than once: a column or
  table that already exists is left as it is.

  1. Adds the Project Details, tendering and completion columns to tbl_project.
  2. Drops what earlier versions created for revising sub-stage dates
     (08_planned_date_revisions.sql has the current table):
     tbl_project_substage_revision and tbl_project_substage.revised_start /
     revised_end, and tbl_project.tender_calls (no longer recorded).
  3. Creates the tables for what the stage workbench records per project:
       tbl_project_cost_revision      every change of the project cost
       tbl_project_substage           Prefeasibility / DPR and Tendering / Award dates
                                      (planned and actual)
       tbl_project_activity          Milestone & Delay
       tbl_project_expenditure        Expenditure Details (one row per month)
       tbl_project_outcome            Actual Outcomes
       tbl_project_file               uploaded documents, images and certificates

  Amounts are in rupees crore. Allowed values (sub-stage keys, quarters, file
  categories, ranges) are checked by the application, not by the database.
  Foreign keys use NO ACTION, as in 02_auth_and_projects.sql.

  Uploaded files are stored on the API server's disk (UPLOAD_DIR); the
  database keeps their names only.
*/
SET XACT_ABORT ON;
SET NOCOUNT ON;
GO

BEGIN TRANSACTION;

-- ── 1. New columns on tbl_project ────────────────────────────

DECLARE @columns TABLE (name SYSNAME, definition NVARCHAR(200));
INSERT INTO @columns (name, definition) VALUES
    -- Project Details form
    (N'reference_number',       N'NVARCHAR(100) NULL'),
    (N'brief',                  N'NVARCHAR(2000) NULL'),
    (N'funding_category',       N'NVARCHAR(100) NULL'),
    (N'funding_agency',         N'NVARCHAR(200) NULL'),
    (N'plan_type',              N'NVARCHAR(50) NULL'),     -- Central Plans | State Sector Plans (PLAN is a reserved word)
    (N'division',               N'NVARCHAR(100) NULL'),
    (N'department',             N'NVARCHAR(100) NULL'),
    (N'island_group',           N'NVARCHAR(50) NULL'),
    (N'island',                 N'NVARCHAR(100) NULL'),
    (N'latitude',               N'DECIMAL(9,6) NULL'),
    (N'longitude',              N'DECIMAL(9,6) NULL'),
    (N'expected_start_date',    N'DATE NULL'),
    (N'expected_end_date',      N'DATE NULL'),
    -- Tendering / award
    (N'awarded_cost',           N'DECIMAL(12,2) NULL'),
    -- Completion
    (N'actual_completion_date', N'DATE NULL'),
    (N'closure_cost',           N'DECIMAL(12,2) NULL');

DECLARE @name SYSNAME, @definition NVARCHAR(200), @sql NVARCHAR(400);
DECLARE column_cursor CURSOR LOCAL FAST_FORWARD FOR SELECT name, definition FROM @columns;
OPEN column_cursor;
FETCH NEXT FROM column_cursor INTO @name, @definition;
WHILE @@FETCH_STATUS = 0
BEGIN
    IF COL_LENGTH(N'dbo.tbl_project', @name) IS NULL
    BEGIN
        SET @sql = N'ALTER TABLE dbo.tbl_project ADD ' + QUOTENAME(@name) + N' ' + @definition + N';';
        EXEC sp_executesql @sql;
        PRINT 'Added column tbl_project.' + @name;
    END
    FETCH NEXT FROM column_cursor INTO @name, @definition;
END
CLOSE column_cursor;
DEALLOCATE column_cursor;

-- ── 2. Workbench record tables ───────────────────────────────

-- Every change of the approved project cost, with the reason
IF OBJECT_ID(N'dbo.tbl_project_cost_revision', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.tbl_project_cost_revision (
        id            INT IDENTITY(1,1) NOT NULL,
        project_id    INT               NOT NULL,
        previous_cost DECIMAL(12,2)     NOT NULL,
        revised_cost  DECIMAL(12,2)     NOT NULL,
        remarks       NVARCHAR(300)     NOT NULL,
        revised_by    INT               NULL,
        created_at    DATETIME    NOT NULL,
        CONSTRAINT PK_tbl_project_cost_revision PRIMARY KEY (id),
        CONSTRAINT FK_tbl_project_cost_revision_project FOREIGN KEY (project_id) REFERENCES dbo.tbl_project (id),
        CONSTRAINT FK_tbl_project_cost_revision_revised_by FOREIGN KEY (revised_by) REFERENCES dbo.tbl_user (user_id)
    );
    CREATE INDEX tbl_project_cost_revision_project_id ON dbo.tbl_project_cost_revision (project_id);
    PRINT 'Created table tbl_project_cost_revision';
END

-- Databases made by earlier versions of this script have a sub-stage revision
-- table and revised date columns that are no longer used: drop them.
-- (Revisions are now in tbl_project_date_revision, see 08.)
IF OBJECT_ID(N'dbo.tbl_project_substage_revision', N'U') IS NOT NULL
BEGIN
    DROP TABLE dbo.tbl_project_substage_revision;
    PRINT 'Dropped table tbl_project_substage_revision';
END
IF COL_LENGTH(N'dbo.tbl_project_substage', N'revised_start') IS NOT NULL
BEGIN
    EXEC sp_executesql N'ALTER TABLE dbo.tbl_project_substage DROP COLUMN revised_start;';
    PRINT 'Dropped column tbl_project_substage.revised_start';
END
IF COL_LENGTH(N'dbo.tbl_project_substage', N'revised_end') IS NOT NULL
BEGIN
    EXEC sp_executesql N'ALTER TABLE dbo.tbl_project_substage DROP COLUMN revised_end;';
    PRINT 'Dropped column tbl_project_substage.revised_end';
END
IF COL_LENGTH(N'dbo.tbl_project', N'tender_calls') IS NOT NULL
BEGIN
    EXEC sp_executesql N'ALTER TABLE dbo.tbl_project DROP COLUMN tender_calls;';
    PRINT 'Dropped column tbl_project.tender_calls';
END

-- One row of the sub-stage date tables: planned and actual dates.
-- substage is one of prefeasibility | dpr | tendering | award;
-- 07_lists_from_database.sql replaces it with substage_id.
IF OBJECT_ID(N'dbo.tbl_project_substage', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.tbl_project_substage (
        id             INT IDENTITY(1,1) NOT NULL,
        project_id     INT               NOT NULL,
        substage       NVARCHAR(30)      NOT NULL,
        planned_start  DATE              NULL,
        planned_end    DATE              NULL,
        actual_start   DATE              NULL,
        actual_end     DATE              NULL,
        not_applicable BIT               NOT NULL CONSTRAINT DF_tbl_project_substage_not_applicable DEFAULT (0),   -- "DPR Not Applicable"
        updated_by     INT               NULL,
        created_at     DATETIME    NOT NULL,
        updated_at     DATETIME    NOT NULL,
        CONSTRAINT PK_tbl_project_substage PRIMARY KEY (id),
        CONSTRAINT FK_tbl_project_substage_project FOREIGN KEY (project_id) REFERENCES dbo.tbl_project (id),
        CONSTRAINT FK_tbl_project_substage_updated_by FOREIGN KEY (updated_by) REFERENCES dbo.tbl_user (user_id)
    );
    CREATE UNIQUE INDEX tbl_project_substage_project_substage ON dbo.tbl_project_substage (project_id, substage);
    PRINT 'Created table tbl_project_substage';
END

-- Milestone & Delay. progress is a percentage.
IF OBJECT_ID(N'dbo.tbl_project_activity', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.tbl_project_activity (
        id                 INT IDENTITY(1,1) NOT NULL,
        project_id         INT               NOT NULL,
        activity           NVARCHAR(500)     NOT NULL,
        start_date         DATE              NOT NULL,
        end_date           DATE              NOT NULL,
        revised_start_date DATE              NULL,
        revised_end_date   DATE              NULL,
        progress           INT               NULL,
        updated_by         INT               NULL,
        created_at         DATETIME    NOT NULL,
        updated_at         DATETIME    NOT NULL,
        CONSTRAINT PK_tbl_project_activity PRIMARY KEY (id),
        CONSTRAINT FK_tbl_project_activity_project FOREIGN KEY (project_id) REFERENCES dbo.tbl_project (id),
        CONSTRAINT FK_tbl_project_activity_updated_by FOREIGN KEY (updated_by) REFERENCES dbo.tbl_user (user_id)
    );
    CREATE INDEX tbl_project_activity_project_id ON dbo.tbl_project_activity (project_id);
    PRINT 'Created table tbl_project_activity';
END

-- Expenditure Details: one row per month. financial_year like 2026-27,
-- month 1..12, year the calendar year of that month, quarter Q1..Q4
IF OBJECT_ID(N'dbo.tbl_project_expenditure', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.tbl_project_expenditure (
        id             INT IDENTITY(1,1) NOT NULL,
        project_id     INT               NOT NULL,
        amount         DECIMAL(12,2)     NOT NULL,
        financial_year NVARCHAR(9)       NOT NULL,
        updated_by     INT               NULL,
        created_at     DATETIME    NOT NULL,
        updated_at     DATETIME    NOT NULL,
        month          TINYINT           NULL,
        year           INT               NULL,
        quarter        NVARCHAR(2)       NOT NULL,
        CONSTRAINT PK_tbl_project_expenditure PRIMARY KEY (id),
        CONSTRAINT FK_tbl_project_expenditure_project FOREIGN KEY (project_id) REFERENCES dbo.tbl_project (id),
        CONSTRAINT FK_tbl_project_expenditure_updated_by FOREIGN KEY (updated_by) REFERENCES dbo.tbl_user (user_id),
        CONSTRAINT CK_tbl_project_expenditure_month CHECK (month IS NULL OR month BETWEEN 1 AND 12)
    );
    PRINT 'Created table tbl_project_expenditure';
END

-- Expenditure was once entered per quarter: add month and year, and replace the
-- one-row-per-quarter index with one row per month
IF COL_LENGTH(N'dbo.tbl_project_expenditure', N'month') IS NULL
    ALTER TABLE dbo.tbl_project_expenditure ADD month TINYINT NULL;
IF COL_LENGTH(N'dbo.tbl_project_expenditure', N'year') IS NULL
    ALTER TABLE dbo.tbl_project_expenditure ADD year INT NULL;
IF OBJECT_ID(N'dbo.CK_tbl_project_expenditure_month', N'C') IS NULL
    EXEC sp_executesql N'ALTER TABLE dbo.tbl_project_expenditure ADD CONSTRAINT CK_tbl_project_expenditure_month CHECK (month IS NULL OR month BETWEEN 1 AND 12);';
IF EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.tbl_project_expenditure') AND name = N'tbl_project_expenditure_project_year_quarter')
    DROP INDEX tbl_project_expenditure_project_year_quarter ON dbo.tbl_project_expenditure;
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.tbl_project_expenditure') AND name = N'tbl_project_expenditure_project_year_month')
    EXEC sp_executesql N'CREATE UNIQUE INDEX tbl_project_expenditure_project_year_month ON dbo.tbl_project_expenditure (project_id, financial_year, month);';

-- Actual Outcomes: expected and achieved values of a measurable outcome
-- IF OBJECT_ID(N'dbo.tbl_project_outcome', N'U') IS NULL
-- BEGIN
--     CREATE TABLE dbo.tbl_project_outcome (
--         id             INT IDENTITY(1,1) NOT NULL,
--         project_id     INT               NOT NULL,
--         outcome_type   NVARCHAR(200)     NOT NULL,
--         year           INT               NOT NULL,
--         unit           NVARCHAR(50)      NOT NULL,
--         expected_value DECIMAL(18,2)     NOT NULL,
--         actual_value   DECIMAL(18,2)     NULL,
--         updated_by     INT               NULL,
--         created_at     DATETIME    NOT NULL,
--         updated_at     DATETIME    NOT NULL,
--         CONSTRAINT PK_tbl_project_outcome PRIMARY KEY (id),
--         CONSTRAINT FK_tbl_project_outcome_project FOREIGN KEY (project_id) REFERENCES dbo.tbl_project (id),
--         CONSTRAINT FK_tbl_project_outcome_updated_by FOREIGN KEY (updated_by) REFERENCES dbo.tbl_user (user_id)
--     );
--     CREATE INDEX tbl_project_outcome_project_id ON dbo.tbl_project_outcome (project_id);
--     PRINT 'Created table tbl_project_outcome';
-- END

-- Uploaded files. category: document | image | substage | completion_certificate.
-- stored_name is the file's path under the server's UPLOAD_DIR.
IF OBJECT_ID(N'dbo.tbl_project_file', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.tbl_project_file (
        id            INT IDENTITY(1,1) NOT NULL,
        project_id    INT               NOT NULL,
        category      NVARCHAR(30)      NOT NULL,
        substage      NVARCHAR(30)      NULL,       -- for category = substage
        title         NVARCHAR(200)     NULL,       -- Document Name, for category = document
        original_name NVARCHAR(255)     NOT NULL,
        stored_name   NVARCHAR(100)     NOT NULL,
        mime_type     NVARCHAR(100)     NOT NULL,
        size_bytes    INT               NOT NULL,
        uploaded_by   INT               NULL,
        created_at    DATETIME    NOT NULL,
        CONSTRAINT PK_tbl_project_file PRIMARY KEY (id),
        CONSTRAINT FK_tbl_project_file_project FOREIGN KEY (project_id) REFERENCES dbo.tbl_project (id),
        CONSTRAINT FK_tbl_project_file_uploaded_by FOREIGN KEY (uploaded_by) REFERENCES dbo.tbl_user (user_id)
    );
    CREATE INDEX tbl_project_file_project_category ON dbo.tbl_project_file (project_id, category);
    PRINT 'Created table tbl_project_file';
END

COMMIT TRANSACTION;
GO
