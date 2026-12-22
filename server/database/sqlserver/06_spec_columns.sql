/*
  ALHW Portal - columns and lookup tables of the master table spec (SQL Server)

  Adds what the spec has and this database lacked. Columns the database
  already has under another name (e.g. user_id = id, created_date =
  created_at) are left as they are.

  - Master tables: created_by, updated_by; department_code, division_code,
    group_code (island group) and island_code. The codes are optional until
    codes are agreed for the existing rows.
  - tbl_user: id renamed to user_id; password_status, password_last_reset_by
  - tbl_project: stage_updated_date, created_by
  - tbl_project_file: status (1 = active), updated_by, updated_at
  - tbl_project_substage, tbl_project_expenditure: created_by
  - New tables mmt_project_stage (stages 0-4) and mmt_user_role, filled when empty

  Safe to run more than once. Run after 05_project_records.sql.
*/
SET XACT_ABORT ON;
SET NOCOUNT ON;
GO

BEGIN TRANSACTION;

-- created_by / updated_by on every master table
DECLARE @t SYSNAME, @sql NVARCHAR(MAX);
DECLARE masters CURSOR LOCAL FAST_FORWARD FOR
    SELECT name FROM (VALUES (N'mmt_funding_category'), (N'mmt_plan'), (N'mmt_division'), (N'mmt_department'),
                             (N'mmt_island_group'), (N'mmt_island'), (N'mmt_outcome_type'), (N'mmt_outcome_unit')) v(name);
OPEN masters;
FETCH NEXT FROM masters INTO @t;
WHILE @@FETCH_STATUS = 0
BEGIN
    IF OBJECT_ID(N'dbo.' + @t, N'U') IS NOT NULL AND COL_LENGTH(N'dbo.' + @t, N'created_by') IS NULL
    BEGIN
        SET @sql = N'ALTER TABLE dbo.' + QUOTENAME(@t) + N' ADD created_by INT NULL, updated_by INT NULL;';
        EXEC (@sql);
        PRINT 'Added created_by, updated_by to ' + @t;
    END
    FETCH NEXT FROM masters INTO @t;
END
CLOSE masters;
DEALLOCATE masters;

-- Codes of master rows
IF COL_LENGTH(N'dbo.mmt_department', N'department_code') IS NULL ALTER TABLE dbo.mmt_department ADD department_code NVARCHAR(10) NULL;
IF COL_LENGTH(N'dbo.mmt_division', N'division_code') IS NULL ALTER TABLE dbo.mmt_division ADD division_code NVARCHAR(10) NULL;
IF COL_LENGTH(N'dbo.mmt_island_group', N'group_code') IS NULL ALTER TABLE dbo.mmt_island_group ADD group_code NVARCHAR(10) NULL;
IF COL_LENGTH(N'dbo.mmt_island', N'island_code') IS NULL ALTER TABLE dbo.mmt_island ADD island_code NVARCHAR(10) NULL;

-- Users: key column named user_id (01_users.sql renames it too)
IF COL_LENGTH(N'dbo.tbl_user', N'id') IS NOT NULL AND COL_LENGTH(N'dbo.tbl_user', N'user_id') IS NULL
    EXEC sp_rename N'dbo.tbl_user.id', N'user_id', N'COLUMN';
IF COL_LENGTH(N'dbo.tbl_user', N'password_status') IS NULL
    ALTER TABLE dbo.tbl_user ADD password_status BIT NOT NULL CONSTRAINT DF_tbl_user_password_status DEFAULT (0);
IF COL_LENGTH(N'dbo.tbl_user', N'password_last_reset_by') IS NULL
    ALTER TABLE dbo.tbl_user ADD password_last_reset_by INT NULL;

-- Projects
IF COL_LENGTH(N'dbo.tbl_project', N'stage_updated_date') IS NULL ALTER TABLE dbo.tbl_project ADD stage_updated_date DATETIME NULL;
IF COL_LENGTH(N'dbo.tbl_project', N'created_by') IS NULL ALTER TABLE dbo.tbl_project ADD created_by INT NULL;

-- Project files
IF COL_LENGTH(N'dbo.tbl_project_file', N'status') IS NULL
    ALTER TABLE dbo.tbl_project_file ADD status TINYINT NOT NULL CONSTRAINT DF_tbl_project_file_status DEFAULT (1);

-- created_by on sub-stage dates and expenditure; updated_by / updated_at on files
IF COL_LENGTH(N'dbo.tbl_project_substage', N'created_by') IS NULL ALTER TABLE dbo.tbl_project_substage ADD created_by INT NULL;
IF COL_LENGTH(N'dbo.tbl_project_expenditure', N'created_by') IS NULL ALTER TABLE dbo.tbl_project_expenditure ADD created_by INT NULL;
IF COL_LENGTH(N'dbo.tbl_project_file', N'updated_by') IS NULL ALTER TABLE dbo.tbl_project_file ADD updated_by INT NULL;
IF COL_LENGTH(N'dbo.tbl_project_file', N'updated_at') IS NULL ALTER TABLE dbo.tbl_project_file ADD updated_at DATETIME NULL;

-- Project stages
IF OBJECT_ID(N'dbo.mmt_project_stage', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.mmt_project_stage (
        stage_id     INT IDENTITY(1,1) NOT NULL,
        stage_name   NVARCHAR(100)     NOT NULL,
        status       BIT               NOT NULL CONSTRAINT DF_mmt_project_stage_status DEFAULT (1),
        created_by   INT               NULL,
        updated_by   INT               NULL,
        created_date DATETIME    NOT NULL,
        updated_date DATETIME    NOT NULL,
        CONSTRAINT PK_mmt_project_stage PRIMARY KEY (stage_id)
    );
    PRINT 'Created table mmt_project_stage';
END

-- User roles
IF OBJECT_ID(N'dbo.mmt_user_role', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.mmt_user_role (
        role_id      INT IDENTITY(1,1) NOT NULL,
        role_name    NVARCHAR(100)     NOT NULL,
        role_code    NVARCHAR(10)      NOT NULL,
        status       BIT               NOT NULL CONSTRAINT DF_mmt_user_role_status DEFAULT (1),
        created_by   INT               NULL,
        updated_by   INT               NULL,
        created_date DATETIME    NOT NULL,
        updated_date DATETIME    NOT NULL,
        CONSTRAINT PK_mmt_user_role PRIMARY KEY (role_id)
    );
    PRINT 'Created table mmt_user_role';
END

COMMIT TRANSACTION;
GO

-- Fill the new tables (a separate batch, once the columns above exist)
BEGIN TRANSACTION;

IF NOT EXISTS (SELECT 1 FROM dbo.mmt_project_stage)
BEGIN
    SET IDENTITY_INSERT dbo.mmt_project_stage ON;
    INSERT INTO dbo.mmt_project_stage (stage_id, stage_name, status, created_date, updated_date)
    SELECT v.id, v.name, 1, GETDATE(), GETDATE()
    FROM (VALUES (1, N'Project Planning'), (2, N'Under Tendering'),
                 (3, N'Under Implementation'), (4, N'Completed')) v(id, name);
    SET IDENTITY_INSERT dbo.mmt_project_stage OFF;
    PRINT 'Filled mmt_project_stage';
END

IF NOT EXISTS (SELECT 1 FROM dbo.mmt_user_role)
BEGIN
    INSERT INTO dbo.mmt_user_role (role_name, role_code, status, created_date, updated_date)
    SELECT v.name, v.code, 1, GETDATE(), GETDATE()
    FROM (VALUES (N'Super Admin', N'SA'), (N'Admin', N'ADMIN'), (N'Nodal Officer', N'NO')) v(name, code);
    PRINT 'Filled mmt_user_role';
END

-- Users who already changed their password have set one of their own
UPDATE dbo.tbl_user SET password_status = 1 WHERE password_status = 0 AND password_changed_at IS NOT NULL;

COMMIT TRANSACTION;
GO
