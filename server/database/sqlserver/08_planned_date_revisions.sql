/*
  ALHW Portal - history of the planned dates of sub-stages (SQL Server)

  Creates tbl_project_date_revision: one row for every change made with
  "Revise" on the Project Planning and Under Tendering screens.
  tbl_project_substage.planned_start / planned_end hold the latest dates.

  Not named tbl_project_substage_revision: 05_project_records.sql and the
  application drop that table, which an earlier version used.

  Safe to run more than once. Run after 07_lists_from_database.sql.
*/
SET XACT_ABORT ON;
SET NOCOUNT ON;
GO

BEGIN TRANSACTION;

IF OBJECT_ID(N'dbo.tbl_project_date_revision', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.tbl_project_date_revision (
        id             INT IDENTITY(1,1) NOT NULL,
        project_id     INT               NOT NULL,
        substage_id    INT               NOT NULL,
        previous_start DATE              NULL,
        previous_end   DATE              NULL,
        revised_start  DATE              NULL,
        revised_end    DATE              NULL,
        remarks        NVARCHAR(300)     NOT NULL,
        revised_by     INT               NULL,
        created_at     DATETIMEOFFSET    NOT NULL,
        CONSTRAINT PK_tbl_project_date_revision PRIMARY KEY (id),
        CONSTRAINT FK_tbl_project_date_revision_project FOREIGN KEY (project_id) REFERENCES dbo.tbl_project (id),
               CONSTRAINT FK_tbl_project_date_revision_substage FOREIGN KEY (substage_id) REFERENCES dbo.mmt_project_sub_stage (sub_stage_id),
        CONSTRAINT FK_tbl_project_date_revision_revised_by FOREIGN KEY (revised_by) REFERENCES dbo.tbl_user (user_id)
    );
    CREATE INDEX tbl_project_date_revision_project_id ON dbo.tbl_project_date_revision (project_id);
    PRINT 'Created table tbl_project_date_revision';
END

COMMIT TRANSACTION;
GO
