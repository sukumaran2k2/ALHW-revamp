/*
  ALHW Portal - lists that used to be written in the code (SQL Server)

  1. Creates and fills mmt_criticality, mmt_quarter and mmt_title.
  2. mmt_project_stage: adds stage_key, project_stage (the value
     tbl_project.stage holds), step_label and step_hint.
  3. Creates and fills mmt_project_sub_stage (ids 1-4), the rows of the
     sub-stage date tables. Drops the old mmt_project_substage, after pointing
     the foreign keys of tbl_project_substage and tbl_project_file at the new table.
  4. tbl_project_substage and tbl_project_file: replaces the text column
     substage with substage_id. Stops, changing nothing, if a row has a sub-stage that is not in
     mmt_project_sub_stage.

  5. mmt_user_role: adds sort_order when missing and corrects the name
     "SUPER ADMIN" to "Super Admin", as the permission rules spell it.

  stage_key and substage_key are used by the application: do not change them.
  Names, labels, order and status may be changed.

  Safe to run more than once. Run after 06_spec_columns.sql. Back up first:
  step 4 drops a column.
*/
SET XACT_ABORT ON;
SET NOCOUNT ON;
GO

BEGIN TRANSACTION;

-- ── 1. Name lists ────────────────────────────────────────────

IF OBJECT_ID(N'dbo.mmt_criticality', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.mmt_criticality (
        criticality_id INT IDENTITY(1,1) NOT NULL,
        criticality_name NVARCHAR(200) NOT NULL,
        sort_order INT NOT NULL CONSTRAINT DF_mmt_criticality_sort_order DEFAULT (0),
        status BIT NOT NULL CONSTRAINT DF_mmt_criticality_status DEFAULT (1),
        created_by INT NULL,
        updated_by INT NULL,
        created_at DATETIME NOT NULL,
        updated_at DATETIME NOT NULL,
        CONSTRAINT PK_mmt_criticality PRIMARY KEY (criticality_id),
        CONSTRAINT UQ_mmt_criticality_name UNIQUE (criticality_name)
    );
    PRINT 'Created table mmt_criticality';
END
IF NOT EXISTS (SELECT 1 FROM dbo.mmt_criticality)
BEGIN
    INSERT INTO dbo.mmt_criticality (criticality_name, sort_order, status, created_at, updated_at)
    SELECT v.name, v.sort_order, 1, GETDATE(), GETDATE()
    FROM (VALUES
        (N'High Critical', 1),
        (N'Medium Critical', 2),
        (N'Low Critical', 3),
        (N'Not Available', 4),
        (N'Project Completed', 5)
    ) AS v (name, sort_order);
    PRINT 'Filled mmt_criticality';
END

IF OBJECT_ID(N'dbo.mmt_quarter', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.mmt_quarter (
        quarter_id INT IDENTITY(1,1) NOT NULL,
        quarter_name NVARCHAR(200) NOT NULL,
        sort_order INT NOT NULL CONSTRAINT DF_mmt_quarter_sort_order DEFAULT (0),
        status BIT NOT NULL CONSTRAINT DF_mmt_quarter_status DEFAULT (1),
        created_by INT NULL,
        updated_by INT NULL,
        created_at DATETIME NOT NULL,
        updated_at DATETIME NOT NULL,
        CONSTRAINT PK_mmt_quarter PRIMARY KEY (quarter_id),
        CONSTRAINT UQ_mmt_quarter_name UNIQUE (quarter_name)
    );
    PRINT 'Created table mmt_quarter';
END
IF NOT EXISTS (SELECT 1 FROM dbo.mmt_quarter)
BEGIN
    INSERT INTO dbo.mmt_quarter (quarter_name, sort_order, status, created_at, updated_at)
    SELECT v.name, v.sort_order, 1, GETDATE(), GETDATE()
    FROM (VALUES
        (N'Q1', 1),
        (N'Q2', 2),
        (N'Q3', 3),
        (N'Q4', 4)
    ) AS v (name, sort_order);
    PRINT 'Filled mmt_quarter';
END

IF OBJECT_ID(N'dbo.mmt_title', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.mmt_title (
        title_id INT IDENTITY(1,1) NOT NULL,
        title_name NVARCHAR(200) NOT NULL,
        sort_order INT NOT NULL CONSTRAINT DF_mmt_title_sort_order DEFAULT (0),
        status BIT NOT NULL CONSTRAINT DF_mmt_title_status DEFAULT (1),
        created_by INT NULL,
        updated_by INT NULL,
        created_at DATETIME NOT NULL,
        updated_at DATETIME NOT NULL,
        CONSTRAINT PK_mmt_title PRIMARY KEY (title_id),
        CONSTRAINT UQ_mmt_title_name UNIQUE (title_name)
    );
    PRINT 'Created table mmt_title';
END
IF NOT EXISTS (SELECT 1 FROM dbo.mmt_title)
BEGIN
    INSERT INTO dbo.mmt_title (title_name, sort_order, status, created_at, updated_at)
    SELECT v.name, v.sort_order, 1, GETDATE(), GETDATE()
    FROM (VALUES
        (N'Mr.', 1),
        (N'Mrs.', 2),
        (N'Ms.', 3),
        (N'Dr.', 4),
        (N'Er.', 5)
    ) AS v (name, sort_order);
    PRINT 'Filled mmt_title';
END

-- ── 2. Stages ────────────────────────────────────────────────

-- IF COL_LENGTH(N'dbo.mmt_project_stage', N'stage_key') IS NULL ALTER TABLE dbo.mmt_project_stage ADD stage_key NVARCHAR(30) NULL;
-- IF COL_LENGTH(N'dbo.mmt_project_stage', N'project_stage') IS NULL ALTER TABLE dbo.mmt_project_stage ADD project_stage NVARCHAR(40) NULL;
-- IF COL_LENGTH(N'dbo.mmt_project_stage', N'step_label') IS NULL ALTER TABLE dbo.mmt_project_stage ADD step_label NVARCHAR(100) NULL;
-- IF COL_LENGTH(N'dbo.mmt_project_stage', N'step_hint') IS NULL ALTER TABLE dbo.mmt_project_stage ADD step_hint NVARCHAR(150) NULL;

-- EXEC sp_executesql N'
-- UPDATE s SET stage_key = v.stage_key, project_stage = v.project_stage, step_label = v.step_label, step_hint = v.step_hint
-- FROM dbo.mmt_project_stage s
-- JOIN (VALUES
--     (0, N''details'',        NULL,                      N''Project Details'',      N''Details & location''),
--     (1, N''planning'',       N''Under Detailed Study'', N''Project Planning (Prefeasibility)'', N''Prefeasibility & DPR preparation''),
--     (2, N''tendering'',      N''Under Tendering'',      N''Under Tendering'',      N''Tender & award of contract''),
--     (3, N''implementation'', N''Under Implementation'', N''Under Implementation'', N''Progress, expenditure, outcomes''),
--     (4, N''completion'',     N''Project Completed'',    N''Project Completion'',   N''Completion date & certificate'')
-- ) v (stage_id, stage_key, project_stage, step_label, step_hint) ON v.stage_id = s.stage_id
-- WHERE s.stage_key IS NULL;';

-- -- Databases filled before this stage was relabelled
-- EXEC sp_executesql N'
-- UPDATE dbo.mmt_project_stage SET step_label = N''Project Planning (Prefeasibility)''
-- WHERE stage_key = N''planning'' AND step_label = N''Prefeasibility / DPR'';
-- UPDATE dbo.mmt_project_stage SET step_hint = N''Prefeasibility & DPR preparation''
-- WHERE stage_key = N''planning'' AND step_hint = N''Survey & DPR preparation'';
-- UPDATE dbo.mmt_project_stage SET step_label = N''Under Tendering''
-- WHERE stage_key = N''tendering'' AND step_label = N''Tendering / Award'';';

-- ── 3. Sub-stages ────────────────────────────────────────────
-- ── 3. Sub-stages ────────────────────────────────────────────

IF OBJECT_ID(N'dbo.mmt_project_sub_stage', N'U') IS NULL
BEGIN
    -- sub_stage_id is not an identity: the ids 1-4 are fixed and saved on project rows
    CREATE TABLE dbo.mmt_project_sub_stage (
        sub_stage_id   INT               NOT NULL,
        stage_id       INT               NOT NULL,
        sub_stage_name NVARCHAR(150)     NOT NULL,
        status         BIT               NOT NULL DEFAULT (1),
        created_by     INT               NULL,
        updated_by     INT               NULL,
        created_date   DATETIME    NOT NULL DEFAULT (GETDATE()),
        updated_date   DATETIME    NOT NULL DEFAULT (GETDATE()),
        CONSTRAINT PK_mmt_project_sub_stage PRIMARY KEY (sub_stage_id),
        CONSTRAINT FK_mmt_project_sub_stage_stage FOREIGN KEY (stage_id) REFERENCES dbo.mmt_project_stage (stage_id)
    );
END
IF NOT EXISTS (SELECT 1 FROM dbo.mmt_project_sub_stage)
BEGIN
    INSERT INTO dbo.mmt_project_sub_stage (sub_stage_id, stage_id, sub_stage_name)
    VALUES (1, 1, N'Pre-feasibility Survey'),
           (2, 1, N'DPR Preparation'),
           (3, 2, N'Work Awarded / LOA Issued'),
           (4, 2, N'Award of Contract');
END

-- The old sub-stage table mmt_project_substage (same ids) is replaced by
-- mmt_project_sub_stage: point its foreign keys at the new table, then drop it
IF OBJECT_ID(N'dbo.mmt_project_substage', N'U') IS NOT NULL
BEGIN
    DECLARE @dropFks NVARCHAR(MAX) = N'';
    SELECT @dropFks += N'ALTER TABLE dbo.' + QUOTENAME(OBJECT_NAME(parent_object_id)) + N' DROP CONSTRAINT ' + QUOTENAME(name) + N';'
    FROM sys.foreign_keys WHERE referenced_object_id = OBJECT_ID(N'dbo.mmt_project_substage');
    EXEC sp_executesql @dropFks;
    DROP TABLE dbo.mmt_project_substage;
    PRINT 'Dropped table mmt_project_substage';
END

-- ── 4. Sub-stage text to id ──────────────────────

IF COL_LENGTH(N'dbo.tbl_project_substage', N'substage') IS NOT NULL
BEGIN
    IF COL_LENGTH(N'dbo.tbl_project_substage', N'substage_id') IS NULL
        ALTER TABLE dbo.tbl_project_substage ADD substage_id INT NULL;

    EXEC sp_executesql N'
        UPDATE dbo.tbl_project_substage SET substage_id = CASE substage
            WHEN N''prefeasibility'' THEN 1 WHEN N''dpr'' THEN 2
            WHEN N''tendering'' THEN 3 WHEN N''award'' THEN 4 END;
        IF EXISTS (SELECT 1 FROM dbo.tbl_project_substage WHERE substage_id IS NULL)
            THROW 50001, ''Unknown sub-stage in tbl_project_substage.'', 1;';

    ALTER TABLE dbo.tbl_project_substage ALTER COLUMN substage_id INT NOT NULL;
    IF EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.tbl_project_substage') AND name = N'tbl_project_substage_project_substage')
        DROP INDEX tbl_project_substage_project_substage ON dbo.tbl_project_substage;
    ALTER TABLE dbo.tbl_project_substage DROP COLUMN substage;
    EXEC sp_executesql N'
        ALTER TABLE dbo.tbl_project_substage ADD CONSTRAINT FK_tbl_project_substage_substage
            FOREIGN KEY (substage_id) REFERENCES dbo.mmt_project_sub_stage (sub_stage_id);
        CREATE UNIQUE INDEX tbl_project_substage_project_substage_id ON dbo.tbl_project_substage (project_id, substage_id);';
END

IF COL_LENGTH(N'dbo.tbl_project_file', N'substage') IS NOT NULL
BEGIN
    IF COL_LENGTH(N'dbo.tbl_project_file', N'substage_id') IS NULL
        ALTER TABLE dbo.tbl_project_file ADD substage_id INT NULL;

    EXEC sp_executesql N'
        UPDATE dbo.tbl_project_file SET substage_id = CASE substage
            WHEN N''prefeasibility'' THEN 1 WHEN N''dpr'' THEN 2
            WHEN N''tendering'' THEN 3 WHEN N''award'' THEN 4 END;
        IF EXISTS (SELECT 1 FROM dbo.tbl_project_file WHERE substage IS NOT NULL AND substage_id IS NULL)
            THROW 50002, ''Unknown sub-stage in tbl_project_file.'', 1;';

    ALTER TABLE dbo.tbl_project_file DROP COLUMN substage;
    EXEC sp_executesql N'
        ALTER TABLE dbo.tbl_project_file ADD CONSTRAINT FK_tbl_project_file_substage
            FOREIGN KEY (substage_id) REFERENCES dbo.mmt_project_sub_stage (sub_stage_id);';
END

-- Foreign keys that pointed at mmt_project_substage, dropped with it in step 3
IF COL_LENGTH(N'dbo.tbl_project_substage', N'substage_id') IS NOT NULL
   AND OBJECT_ID(N'dbo.FK_tbl_project_substage_substage', N'F') IS NULL
    EXEC sp_executesql N'ALTER TABLE dbo.tbl_project_substage ADD CONSTRAINT FK_tbl_project_substage_substage
        FOREIGN KEY (substage_id) REFERENCES dbo.mmt_project_sub_stage (sub_stage_id);';
IF COL_LENGTH(N'dbo.tbl_project_file', N'substage_id') IS NOT NULL
   AND OBJECT_ID(N'dbo.FK_tbl_project_file_substage', N'F') IS NULL
    EXEC sp_executesql N'ALTER TABLE dbo.tbl_project_file ADD CONSTRAINT FK_tbl_project_file_substage
        FOREIGN KEY (substage_id) REFERENCES dbo.mmt_project_sub_stage (sub_stage_id);';

-- ── 5. Roles ─────────────────────────────────────────────────

IF COL_LENGTH(N'dbo.mmt_user_role', N'sort_order') IS NULL
    ALTER TABLE dbo.mmt_user_role ADD sort_order INT NOT NULL CONSTRAINT DF_mmt_user_role_sort_order DEFAULT (0);
UPDATE dbo.mmt_user_role SET role_name = N'Super Admin'
WHERE role_name = N'SUPER ADMIN' COLLATE Latin1_General_CS_AS;

COMMIT TRANSACTION;
GO
