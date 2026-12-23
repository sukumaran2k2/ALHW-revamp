/*
  ALHW Portal - rename tables to the Sagarmanthan naming (SQL Server)

  Transaction tables are named tbl_<singular>, master tables mmt_<singular>.
  Databases set up with the earlier scripts have the old names (users,
  projects, ...): this renames each one, and its indexes named
  <old table>_... to <new table>_... Constraint names (PK_, FK_, DF_, UQ_)
  are left as they are; the application never refers to them.

  Run it first, before 01_users.sql. On an empty database, or one already
  renamed, it changes nothing, so it is safe to run more than once. The
  application does the same on startup (src/db/upgrade.js).
*/
SET XACT_ABORT ON;
SET NOCOUNT ON;
GO

BEGIN TRANSACTION;

DECLARE @renames TABLE (old_name SYSNAME, new_name SYSNAME);
INSERT INTO @renames (old_name, new_name) VALUES
    (N'users',                      N'tbl_user'),
    (N'user_sessions',              N'tbl_user_session'),
    (N'password_reset_tokens',      N'tbl_password_reset_token'),
    (N'projects',                   N'tbl_project'),
    (N'project_drop_requests',      N'tbl_project_drop_request'),
    (N'project_cost_revisions',     N'tbl_project_cost_revision'),
    (N'project_substages',          N'tbl_project_substage'),
    (N'project_substage_revisions', N'tbl_project_substage_revision'),
    (N'project_activities',         N'tbl_project_activity'),
    (N'project_expenditures',       N'tbl_project_expenditure'),
    -- (N'project_outcomes',           N'tbl_project_outcome'),
    (N'project_files',              N'tbl_project_file');

DECLARE @old SYSNAME, @new SYSNAME, @index SYSNAME, @target NVARCHAR(600), @renamed SYSNAME;

DECLARE table_cursor CURSOR LOCAL FAST_FORWARD FOR SELECT old_name, new_name FROM @renames;
OPEN table_cursor;
FETCH NEXT FROM table_cursor INTO @old, @new;
WHILE @@FETCH_STATUS = 0
BEGIN
    IF OBJECT_ID(N'dbo.' + @old, N'U') IS NOT NULL AND OBJECT_ID(N'dbo.' + @new, N'U') IS NULL
    BEGIN
        SET @target = N'dbo.' + QUOTENAME(@old);
        EXEC sp_rename @target, @new;
        PRINT 'Renamed table ' + @old + ' to ' + @new;

        DECLARE index_cursor CURSOR LOCAL FAST_FORWARD FOR
            SELECT i.name FROM sys.indexes i
            WHERE i.object_id = OBJECT_ID(N'dbo.' + @new) AND i.name LIKE REPLACE(@old, N'_', N'[_]') + N'[_]%';
        OPEN index_cursor;
        FETCH NEXT FROM index_cursor INTO @index;
        WHILE @@FETCH_STATUS = 0
        BEGIN
            SET @renamed = @new + SUBSTRING(@index, LEN(@old) + 1, 128);
            SET @target = N'dbo.' + QUOTENAME(@new) + N'.' + QUOTENAME(@index);
            EXEC sp_rename @target, @renamed, N'INDEX';
            PRINT '  renamed index ' + @index + ' to ' + @renamed;
            FETCH NEXT FROM index_cursor INTO @index;
        END
        CLOSE index_cursor;
        DEALLOCATE index_cursor;
    END
    FETCH NEXT FROM table_cursor INTO @old, @new;
END
CLOSE table_cursor;
DEALLOCATE table_cursor;

COMMIT TRANSACTION;
GO
