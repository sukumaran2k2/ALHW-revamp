/*
  ALHW Portal - master tables (SQL Server)

  Master tables (mmt_) hold the choices of the project form, laid out as in
  the Sagarmanthan Portal: <key>_id, <key>_name, sort_order and status
  (1 = in use, 0 = hidden from the form). Projects store the chosen name,
  so switching a row off does not change existing projects.

  Creates each table when missing and adds the old ALHW portal's choices to
  an empty table. Safe to run more than once. Run it on every new database:
  the project form needs these lists.

  To add a choice later, insert a row; to retire one, set status = 0.
*/
SET XACT_ABORT ON;
SET NOCOUNT ON;
GO

BEGIN TRANSACTION;

-- Funding Agency Category of a project
IF OBJECT_ID(N'dbo.mmt_funding_category', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.mmt_funding_category (
        funding_category_id INT IDENTITY(1,1) NOT NULL,
        funding_category_name NVARCHAR(200)     NOT NULL,
        sort_order         INT               NOT NULL CONSTRAINT DF_mmt_funding_category_sort_order DEFAULT (0),
        status             BIT               NOT NULL CONSTRAINT DF_mmt_funding_category_status DEFAULT (1),
        created_at         DATETIMEOFFSET    NOT NULL,
        updated_at         DATETIMEOFFSET    NOT NULL,
        CONSTRAINT PK_mmt_funding_category PRIMARY KEY (funding_category_id),
        CONSTRAINT UQ_mmt_funding_category_name UNIQUE (funding_category_name)
    );
    PRINT 'Created table mmt_funding_category';
END

-- Funding Agency of a project
IF OBJECT_ID(N'dbo.mmt_funding_agency', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.mmt_funding_agency (
        funding_agency_id   INT IDENTITY(1,1) NOT NULL,
        funding_agency_name NVARCHAR(200)     NOT NULL,
        funding_category_id INT               NOT NULL,
        sort_order          INT               NOT NULL CONSTRAINT DF_mmt_funding_agency_sort_order DEFAULT (0),
        status              BIT               NOT NULL CONSTRAINT DF_mmt_funding_agency_status DEFAULT (1),
        created_by          INT               NULL,
        updated_by          INT               NULL,
        created_at          DATETIMEOFFSET    NOT NULL,
        updated_at          DATETIMEOFFSET    NOT NULL,
        CONSTRAINT PK_mmt_funding_agency PRIMARY KEY (funding_agency_id),
        CONSTRAINT UQ_mmt_funding_agency_name UNIQUE (funding_agency_name),
        CONSTRAINT FK_mmt_funding_agency_category FOREIGN KEY (funding_category_id)
            REFERENCES dbo.mmt_funding_category (funding_category_id)
    );
    PRINT 'Created table mmt_funding_agency';
END

IF NOT EXISTS (SELECT 1 FROM dbo.mmt_funding_category)
BEGIN
    INSERT INTO dbo.mmt_funding_category (funding_category_name, sort_order, status, created_at, updated_at)
    SELECT v.name, v.sort_order, 1, SYSDATETIMEOFFSET(), SYSDATETIMEOFFSET()
    FROM (VALUES
        (N'AN Administration', 1),
        (N'Deposit Works', 2),
        (N'Andaman Lakshadweep Harbour Works', 3),
        (N'Sagarmala Development Company Limited', 4),
        (N'Sagarmala', 5)
    ) AS v (name, sort_order);
    PRINT 'Added 5 rows to mmt_funding_category';
END

-- Plan (Central / State Sector)
IF OBJECT_ID(N'dbo.mmt_plan', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.mmt_plan (
        plan_id            INT IDENTITY(1,1) NOT NULL,
        plan_name          NVARCHAR(200)     NOT NULL,
        sort_order         INT               NOT NULL CONSTRAINT DF_mmt_plan_sort_order DEFAULT (0),
        status             BIT               NOT NULL CONSTRAINT DF_mmt_plan_status DEFAULT (1),
        created_at         DATETIMEOFFSET    NOT NULL,
        updated_at         DATETIMEOFFSET    NOT NULL,
        CONSTRAINT PK_mmt_plan PRIMARY KEY (plan_id),
        CONSTRAINT UQ_mmt_plan_name UNIQUE (plan_name)
    );
    PRINT 'Created table mmt_plan';
END

IF NOT EXISTS (SELECT 1 FROM dbo.mmt_plan)
BEGIN
    INSERT INTO dbo.mmt_plan (plan_name, sort_order, status, created_at, updated_at)
    SELECT v.name, v.sort_order, 1, SYSDATETIMEOFFSET(), SYSDATETIMEOFFSET()
    FROM (VALUES
        (N'Central Plans', 1),
        (N'State Sector Plans', 2)
    ) AS v (name, sort_order);
    PRINT 'Added 2 rows to mmt_plan';
END

-- User Role (the old portal's table: role_id, role_name, role_code, ...)
IF OBJECT_ID(N'dbo.mmt_user_role', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.mmt_user_role (
        role_id            INT IDENTITY(1,1) NOT NULL,
        role_name          NVARCHAR(100)     NOT NULL,
        role_code          NVARCHAR(50)      NOT NULL,
        sort_order         INT               NOT NULL CONSTRAINT DF_mmt_user_role_sort_order DEFAULT (0),
        status             BIT               NOT NULL CONSTRAINT DF_mmt_user_role_status DEFAULT (1),
        created_by         INT               NOT NULL,
        created_date       DATETIMEOFFSET    NOT NULL CONSTRAINT DF_mmt_user_role_created_date DEFAULT (SYSDATETIMEOFFSET()),
        updated_by         INT               NULL,
        updated_date       DATETIMEOFFSET    NULL,
        CONSTRAINT PK_mmt_user_role PRIMARY KEY (role_id),
        CONSTRAINT UQ_mmt_user_role_name UNIQUE (role_name)
    );
    PRINT 'Created table mmt_user_role';
END
ELSE
BEGIN
    -- Existing table with the old date type: Sequelize cannot write to it
    IF EXISTS (
        SELECT 1 FROM sys.columns c JOIN sys.types t ON c.user_type_id = t.user_type_id
        WHERE c.object_id = OBJECT_ID(N'dbo.mmt_user_role') AND c.name = N'created_date' AND t.name <> N'datetimeoffset'
    )
    BEGIN
        DECLARE @drop NVARCHAR(MAX) = N'';
        SELECT @drop += N'ALTER TABLE dbo.mmt_user_role DROP CONSTRAINT ' + QUOTENAME(dc.name) + N';'
        FROM sys.default_constraints dc
        JOIN sys.columns c ON c.object_id = dc.parent_object_id AND c.column_id = dc.parent_column_id
        WHERE dc.parent_object_id = OBJECT_ID(N'dbo.mmt_user_role') AND c.name IN (N'created_date', N'updated_date');
        EXEC sp_executesql @drop;

        ALTER TABLE dbo.mmt_user_role ALTER COLUMN updated_date DATETIMEOFFSET NULL;
        ALTER TABLE dbo.mmt_user_role ALTER COLUMN created_date DATETIMEOFFSET NOT NULL;
        ALTER TABLE dbo.mmt_user_role ADD CONSTRAINT DF_mmt_user_role_created_date DEFAULT (SYSDATETIMEOFFSET()) FOR created_date;
        PRINT 'Changed mmt_user_role date columns to DATETIMEOFFSET';
    END
END

IF NOT EXISTS (SELECT 1 FROM dbo.mmt_user_role)
BEGIN
    INSERT INTO dbo.mmt_user_role (role_name, role_code, sort_order, status, created_by)
    VALUES (N'Super Admin', N'SA', 1, 1, 0),
           (N'Admin', N'ADMN', 2, 1, 0),
           (N'Nodal Officer', N'NO', 3, 1, 0);
    PRINT 'Added 3 rows to mmt_user_role';
END

-- Division
IF OBJECT_ID(N'dbo.mmt_division', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.mmt_division (
        division_id        INT IDENTITY(1,1) NOT NULL,
        division_name      NVARCHAR(200)     NOT NULL,
        sort_order         INT               NOT NULL CONSTRAINT DF_mmt_division_sort_order DEFAULT (0),
        status             BIT               NOT NULL CONSTRAINT DF_mmt_division_status DEFAULT (1),
        created_at         DATETIMEOFFSET    NOT NULL,
        updated_at         DATETIMEOFFSET    NOT NULL,
        CONSTRAINT PK_mmt_division PRIMARY KEY (division_id),
        CONSTRAINT UQ_mmt_division_name UNIQUE (division_name)
    );
    PRINT 'Created table mmt_division';
END

IF NOT EXISTS (SELECT 1 FROM dbo.mmt_division)
BEGIN
    INSERT INTO dbo.mmt_division (division_name, sort_order, status, created_at, updated_at)
    SELECT v.name, v.sort_order, 1, SYSDATETIMEOFFSET(), SYSDATETIMEOFFSET()
    FROM (VALUES
        (N'Island groups', 1),
        (N'Survey and Investigation and Consultancy', 2),
        (N'Sagarmala', 3)
    ) AS v (name, sort_order);
    PRINT 'Added 3 rows to mmt_division';
END

-- Department
IF OBJECT_ID(N'dbo.mmt_department', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.mmt_department (
        department_id      INT IDENTITY(1,1) NOT NULL,
        department_name    NVARCHAR(200)     NOT NULL,
        sort_order         INT               NOT NULL CONSTRAINT DF_mmt_department_sort_order DEFAULT (0),
        status             BIT               NOT NULL CONSTRAINT DF_mmt_department_status DEFAULT (1),
        created_at         DATETIMEOFFSET    NOT NULL,
        updated_at         DATETIMEOFFSET    NOT NULL,
        CONSTRAINT PK_mmt_department PRIMARY KEY (department_id),
        CONSTRAINT UQ_mmt_department_name UNIQUE (department_name)
    );
    PRINT 'Created table mmt_department';
END

IF NOT EXISTS (SELECT 1 FROM dbo.mmt_department)
BEGIN
    INSERT INTO dbo.mmt_department (department_name, sort_order, status, created_at, updated_at)
    SELECT v.name, v.sort_order, 1, SYSDATETIMEOFFSET(), SYSDATETIMEOFFSET()
    FROM (VALUES
        (N'Andaman Lakshadweep Harbour Works', 1),
        (N'Andaman and Nicobar Administration', 2)
    ) AS v (name, sort_order);
    PRINT 'Added 2 rows to mmt_department';
END

-- Island Group
IF OBJECT_ID(N'dbo.mmt_island_group', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.mmt_island_group (
        island_group_id    INT IDENTITY(1,1) NOT NULL,
        island_group_name  NVARCHAR(200)     NOT NULL,
        sort_order         INT               NOT NULL CONSTRAINT DF_mmt_island_group_sort_order DEFAULT (0),
        status             BIT               NOT NULL CONSTRAINT DF_mmt_island_group_status DEFAULT (1),
        created_at         DATETIMEOFFSET    NOT NULL,
        updated_at         DATETIMEOFFSET    NOT NULL,
        CONSTRAINT PK_mmt_island_group PRIMARY KEY (island_group_id),
        CONSTRAINT UQ_mmt_island_group_name UNIQUE (island_group_name)
    );
    PRINT 'Created table mmt_island_group';
END

IF NOT EXISTS (SELECT 1 FROM dbo.mmt_island_group)
BEGIN
    INSERT INTO dbo.mmt_island_group (island_group_name, sort_order, status, created_at, updated_at)
    SELECT v.name, v.sort_order, 1, SYSDATETIMEOFFSET(), SYSDATETIMEOFFSET()
    FROM (VALUES
        (N'Andaman Islands', 1),
        (N'Nicobar Islands', 2),
        (N'Lakshadweep Islands', 3)
    ) AS v (name, sort_order);
    PRINT 'Added 3 rows to mmt_island_group';
END

-- Island; island_group_id is optional (the old portal did not group islands)
IF OBJECT_ID(N'dbo.mmt_island', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.mmt_island (
        island_id          INT IDENTITY(1,1) NOT NULL,
        island_name        NVARCHAR(200)     NOT NULL,
        sort_order         INT               NOT NULL CONSTRAINT DF_mmt_island_sort_order DEFAULT (0),
        status             BIT               NOT NULL CONSTRAINT DF_mmt_island_status DEFAULT (1),
        island_group_id    INT               NULL,
        created_at         DATETIMEOFFSET    NOT NULL,
        updated_at         DATETIMEOFFSET    NOT NULL,
        CONSTRAINT PK_mmt_island PRIMARY KEY (island_id),
        CONSTRAINT UQ_mmt_island_name UNIQUE (island_name),
        CONSTRAINT FK_mmt_island_island_group FOREIGN KEY (island_group_id) REFERENCES dbo.mmt_island_group (island_group_id)
    );
    PRINT 'Created table mmt_island';
END

IF NOT EXISTS (SELECT 1 FROM dbo.mmt_island)
BEGIN
    INSERT INTO dbo.mmt_island (island_name, sort_order, status, created_at, updated_at)
    SELECT v.name, v.sort_order, 1, SYSDATETIMEOFFSET(), SYSDATETIMEOFFSET()
    FROM (VALUES
        (N'Baratang', 1),
        (N'Campbell Bay', 2),
        (N'Car Nicobar (Mus)', 3),
        (N'Castle Bay', 4),
        (N'Cinque Island', 5),
        (N'Diglipur', 6),
        (N'Dugong Creek', 7),
        (N'East Island', 8),
        (N'Hut Bay', 9),
        (N'Jolly Buoy Island', 10),
        (N'Long Island', 11),
        (N'Mayabunder', 12),
        (N'Pillomillo', 13),
        (N'Port Blair (Hub Port)', 14),
        (N'Port Meadow', 15),
        (N'Rangat', 16),
        (N'Shaheed Dweep (Neil Island)', 17),
        (N'Swaraj Dweep (Havelock)', 18)
    ) AS v (name, sort_order);
    PRINT 'Added 18 rows to mmt_island';
END

-- Outcome Type of the Actual Outcomes tab
IF OBJECT_ID(N'dbo.mmt_outcome_type', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.mmt_outcome_type (
        outcome_type_id    INT IDENTITY(1,1) NOT NULL,
        outcome_type_name  NVARCHAR(200)     NOT NULL,
        sort_order         INT               NOT NULL CONSTRAINT DF_mmt_outcome_type_sort_order DEFAULT (0),
        status             BIT               NOT NULL CONSTRAINT DF_mmt_outcome_type_status DEFAULT (1),
        created_at         DATETIMEOFFSET    NOT NULL,
        updated_at         DATETIMEOFFSET    NOT NULL,
        CONSTRAINT PK_mmt_outcome_type PRIMARY KEY (outcome_type_id),
        CONSTRAINT UQ_mmt_outcome_type_name UNIQUE (outcome_type_name)
    );
    PRINT 'Created table mmt_outcome_type';
END

IF NOT EXISTS (SELECT 1 FROM dbo.mmt_outcome_type)
BEGIN
    INSERT INTO dbo.mmt_outcome_type (outcome_type_name, sort_order, status, created_at, updated_at)
    SELECT v.name, v.sort_order, 1, SYSDATETIMEOFFSET(), SYSDATETIMEOFFSET()
    FROM (VALUES
        (N'Addition of port handling capacity (MTPA)', 1),
        (N'Addition of fishing craft capacity (Mechanized)', 2),
        (N'Addition of fishing craft capacity (Traditional)', 3),
        (N'Addition of cargo handling capacity of MMLP (MTPA)', 4),
        (N'Addition of cargo handling capacity of pipelines (MTPA)', 5),
        (N'Increase in cargo handled (MTPA)', 6),
        (N'Increase in total number of commercial vehicles', 7),
        (N'Rail Length (Kms)', 8),
        (N'Road Length (Kms)', 9),
        (N'Increase in total number of rakes handled', 10),
        (N'Actual investment made (Rs.Cr.)', 11),
        (N'Additional land industrialized (Acres)', 12),
        (N'Increase in sea-fish landing at fishing harbours (MTPA)', 13),
        (N'Employment generated', 14),
        (N'Addition in cruise passenger handling capacity', 15),
        (N'Upgraded Berthing Facilities', 16),
        (N'Number of persons skilled', 17),
        (N'Increase in cruise traffic (Passengers)', 18),
        (N'Infrastructure Addition', 19),
        (N'Length added (Kms)', 20)
    ) AS v (name, sort_order);
    PRINT 'Added 20 rows to mmt_outcome_type';
END

-- Outcome Unit of the Actual Outcomes tab
IF OBJECT_ID(N'dbo.mmt_outcome_unit', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.mmt_outcome_unit (
        outcome_unit_id    INT IDENTITY(1,1) NOT NULL,
        outcome_unit_name  NVARCHAR(200)     NOT NULL,
        sort_order         INT               NOT NULL CONSTRAINT DF_mmt_outcome_unit_sort_order DEFAULT (0),
        status             BIT               NOT NULL CONSTRAINT DF_mmt_outcome_unit_status DEFAULT (1),
        created_at         DATETIMEOFFSET    NOT NULL,
        updated_at         DATETIMEOFFSET    NOT NULL,
        CONSTRAINT PK_mmt_outcome_unit PRIMARY KEY (outcome_unit_id),
        CONSTRAINT UQ_mmt_outcome_unit_name UNIQUE (outcome_unit_name)
    );
    PRINT 'Created table mmt_outcome_unit';
END

IF NOT EXISTS (SELECT 1 FROM dbo.mmt_outcome_unit)
BEGIN
    INSERT INTO dbo.mmt_outcome_unit (outcome_unit_name, sort_order, status, created_at, updated_at)
    SELECT v.name, v.sort_order, 1, SYSDATETIMEOFFSET(), SYSDATETIMEOFFSET()
    FROM (VALUES
        (N'MTPA', 1),
        (N'MMTPA', 2),
        (N'kms', 3),
        (N'No. of Person', 4),
        (N'Tonnes', 5),
        (N'TEU', 6),
        (N'MW', 7)
    ) AS v (name, sort_order);
    PRINT 'Added 7 rows to mmt_outcome_unit';
END



COMMIT TRANSACTION;
GO
