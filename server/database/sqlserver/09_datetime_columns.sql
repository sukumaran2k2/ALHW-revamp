/*
  ALHW Portal - date-time columns as DATETIME in Indian time (SQL Server)

  The tables used DATETIMEOFFSET, with the application writing UTC. Like the
  other portals, ALHW now keeps date-time columns as DATETIME holding Indian
  time (IST, +05:30), the time GETDATE() gives on the server.

  For every DATETIMEOFFSET column of a dbo table:
    1. drops its default, if it has one;
    2. moves each value to +05:30 (SWITCHOFFSET), so no time shifts;
    3. changes the column to DATETIME, keeping NULL / NOT NULL;
    4. puts the default back as GETDATE().
  A column that is part of an index is left as it is, with a message.

  The application does the same when it starts (src/db/upgrade.js). Safe to run
  more than once: a database without DATETIMEOFFSET columns is not changed.
  Back up first. Run after 08_planned_date_revisions.sql.
*/
SET XACT_ABORT ON;
SET NOCOUNT ON;
GO

BEGIN TRANSACTION;

DECLARE @table SYSNAME, @column SYSNAME, @nullable VARCHAR(3), @indexed INT, @hadDefault INT, @sql NVARCHAR(MAX);

DECLARE columns_cursor CURSOR LOCAL FAST_FORWARD FOR
    SELECT c.TABLE_NAME, c.COLUMN_NAME, c.IS_NULLABLE
    FROM INFORMATION_SCHEMA.COLUMNS c
    JOIN sys.tables t ON t.name = c.TABLE_NAME AND SCHEMA_NAME(t.schema_id) = c.TABLE_SCHEMA
    WHERE c.TABLE_SCHEMA = N'dbo' AND c.DATA_TYPE = N'datetimeoffset'
    ORDER BY c.TABLE_NAME, c.ORDINAL_POSITION;

OPEN columns_cursor;
FETCH NEXT FROM columns_cursor INTO @table, @column, @nullable;
WHILE @@FETCH_STATUS = 0
BEGIN
    SELECT @indexed = COUNT(*) FROM sys.index_columns
    WHERE object_id = OBJECT_ID(N'dbo.' + QUOTENAME(@table)) AND COL_NAME(object_id, column_id) = @column;

    IF @indexed > 0
        PRINT 'Skipped ' + @table + '.' + @column + ': part of an index';
    ELSE
    BEGIN
        SET @sql = N'';
        SELECT @sql += N'ALTER TABLE dbo.' + QUOTENAME(@table) + N' DROP CONSTRAINT ' + QUOTENAME(name) + N';'
        FROM sys.default_constraints
        WHERE parent_object_id = OBJECT_ID(N'dbo.' + QUOTENAME(@table)) AND COL_NAME(parent_object_id, parent_column_id) = @column;
        SET @hadDefault = CASE WHEN @sql = N'' THEN 0 ELSE 1 END;
        IF @hadDefault = 1 EXEC sp_executesql @sql;

        SET @sql = N'UPDATE dbo.' + QUOTENAME(@table) + N' SET ' + QUOTENAME(@column) + N' = SWITCHOFFSET(' + QUOTENAME(@column) + N', ''+05:30'') WHERE ' + QUOTENAME(@column) + N' IS NOT NULL;'
                 + N'ALTER TABLE dbo.' + QUOTENAME(@table) + N' ALTER COLUMN ' + QUOTENAME(@column) + N' DATETIME ' + CASE WHEN @nullable = 'YES' THEN N'NULL' ELSE N'NOT NULL' END + N';';
        EXEC sp_executesql @sql;

        IF @hadDefault = 1
        BEGIN
            SET @sql = N'ALTER TABLE dbo.' + QUOTENAME(@table) + N' ADD CONSTRAINT ' + QUOTENAME(N'DF_' + @table + N'_' + @column) + N' DEFAULT (GETDATE()) FOR ' + QUOTENAME(@column) + N';';
            EXEC sp_executesql @sql;
        END
        PRINT 'Changed ' + @table + '.' + @column + ' to DATETIME (IST)';
    END
    FETCH NEXT FROM columns_cursor INTO @table, @column, @nullable;
END
CLOSE columns_cursor;
DEALLOCATE columns_cursor;

COMMIT TRANSACTION;
GO
