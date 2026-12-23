/*
  ALHW Portal - sub-stages of Under Tendering (SQL Server)

  1. mmt_project_sub_stage: adds sort_order and not_applicable_label.
  2. tbl_project: adds tech_sanction_cost.
  3. Adds the new Under Tendering sub-stages (stage_id 2) and puts the
     existing ones in order. Existing ids do not change, so saved dates and
     files stay with their sub-stage.

  Safe to run more than once. Run after 10_project_status.sql.
*/
SET XACT_ABORT ON;
SET NOCOUNT ON;
GO

BEGIN TRANSACTION;

IF COL_LENGTH(N'dbo.mmt_project_sub_stage', N'sort_order') IS NULL
    ALTER TABLE dbo.mmt_project_sub_stage ADD sort_order INT NOT NULL CONSTRAINT DF_mmt_project_sub_stage_sort_order DEFAULT (0);
IF COL_LENGTH(N'dbo.mmt_project_sub_stage', N'not_applicable_label') IS NULL
    ALTER TABLE dbo.mmt_project_sub_stage ADD not_applicable_label NVARCHAR(100) NULL;
IF COL_LENGTH(N'dbo.tbl_project', N'tech_sanction_cost') IS NULL
    ALTER TABLE dbo.tbl_project ADD tech_sanction_cost DECIMAL(12,2) NULL;

-- Run as dynamic SQL: the columns above do not exist yet when this batch is compiled
EXEC sp_executesql N'
DECLARE @rows TABLE (name NVARCHAR(150) NOT NULL, sort_order INT NOT NULL, na_label NVARCHAR(100) NULL);
INSERT INTO @rows (name, sort_order, na_label) VALUES
    (N''Tech. Sanction obtained'', 1, NULL),
    (N''Tender Document approved'', 2, N''Not Applicable''),
    (N''Tender Notice Issued'', 3, N''Not Applicable''),
    (N''Technical Evaluation completed'', 4, N''Not Applicable''),
    (N''Financial Evaluation completed'', 5, N''Not Applicable''),
    (N''Sanction of Competent Authority obtained for Award'', 6, N''Not Applicable''),
    (N''Work Awarded / LOA Issued'', 7, NULL),
    (N''Award of Contract'', 8, NULL),
    (N''Contract Agreement Signed'', 9, NULL);

-- Rows already there: order and checkbox only
UPDATE s SET sort_order = r.sort_order, not_applicable_label = r.na_label, updated_date = GETDATE()
FROM dbo.mmt_project_sub_stage s
JOIN @rows r ON r.name = s.sub_stage_name
WHERE s.stage_id = 2;

-- New rows, under the next free ids
DECLARE @lastId INT = (SELECT ISNULL(MAX(sub_stage_id), 0) FROM dbo.mmt_project_sub_stage);
INSERT INTO dbo.mmt_project_sub_stage
    (sub_stage_id, stage_id, sub_stage_name, sort_order, not_applicable_label, status, created_date, updated_date)
SELECT @lastId + ROW_NUMBER() OVER (ORDER BY r.sort_order), 2, r.name, r.sort_order, r.na_label, 1, GETDATE(), GETDATE()
FROM @rows r
WHERE NOT EXISTS (SELECT 1 FROM dbo.mmt_project_sub_stage s WHERE s.stage_id = 2 AND s.sub_stage_name = r.name);
PRINT CONCAT(''Added '', @@ROWCOUNT, '' sub-stage(s)'');';

COMMIT TRANSACTION;
GO

SELECT sub_stage_id, sub_stage_name, sort_order, not_applicable_label, status
FROM dbo.mmt_project_sub_stage
WHERE stage_id = 2
ORDER BY sort_order, sub_stage_id;
