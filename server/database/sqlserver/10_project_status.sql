/*
  ALHW Portal - project status as a number (SQL Server)

  tbl_project.status held text ('Active' | 'Dropped'). It is now TINYINT:
  1 = active, 0 = dropped, default 1 (PROJECT_STATUS in the application).

  If the column is still text:
    1. stops, changing nothing, if a value is neither Active nor Dropped;
    2. drops the column's default and any index on it;
    3. writes 1 for Active and 0 for Dropped;
    4. changes the column to TINYINT NOT NULL with default 1.

  The application does the same when it starts (src/db/upgrade.js). Safe to run
  more than once: a TINYINT column is not changed. tbl_project_drop_request.status
  (Pending | Approved | Rejected) stays text.
  Back up first. Run after 09_datetime_columns.sql.
*/
SET XACT_ABORT ON;
SET NOCOUNT ON;
GO

IF EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = 'dbo' AND TABLE_NAME = 'tbl_project' AND COLUMN_NAME = 'status'
      AND DATA_TYPE IN ('nvarchar', 'varchar', 'nchar', 'char')
)
BEGIN
    IF EXISTS (
        SELECT 1 FROM dbo.tbl_project
        WHERE status IS NULL OR LOWER(status) NOT IN ('active', 'dropped', '1', '0')
    )
    BEGIN
        RAISERROR('tbl_project.status has values that are neither Active nor Dropped: nothing changed.', 16, 1);
        RETURN;
    END;

    BEGIN TRANSACTION;

    DECLARE @sql NVARCHAR(MAX) = N'';

    SELECT @sql += N'DROP INDEX ' + QUOTENAME(i.name) + N' ON dbo.tbl_project;'
    FROM sys.indexes i
    JOIN sys.index_columns ic ON ic.object_id = i.object_id AND ic.index_id = i.index_id
    WHERE i.object_id = OBJECT_ID('dbo.tbl_project') AND COL_NAME(ic.object_id, ic.column_id) = 'status'
      AND i.is_unique_constraint = 0 AND i.is_primary_key = 0;

    SELECT @sql += N'ALTER TABLE dbo.tbl_project DROP CONSTRAINT ' + QUOTENAME(dc.name) + N';'
    FROM sys.default_constraints dc
    WHERE dc.parent_object_id = OBJECT_ID('dbo.tbl_project')
      AND COL_NAME(dc.parent_object_id, dc.parent_column_id) = 'status';

    EXEC sp_executesql @sql;

    UPDATE dbo.tbl_project
    SET status = CASE WHEN LOWER(status) IN ('dropped', '0') THEN '0' ELSE '1' END;

    ALTER TABLE dbo.tbl_project ALTER COLUMN status TINYINT NOT NULL;
    ALTER TABLE dbo.tbl_project ADD CONSTRAINT DF_tbl_project_status DEFAULT (1) FOR status;

    COMMIT TRANSACTION;
    PRINT 'tbl_project.status: text to TINYINT (1 = active, 0 = dropped)';
END;
GO
