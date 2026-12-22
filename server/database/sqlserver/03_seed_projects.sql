/*
  ALHW Portal - starting project list (SQL Server), optional

  The 18 Central Plan Works the application also loads into an empty
  project table (tbl_project). Adds only projects whose code is not there yet, so it is
  safe to run more than once. Requires 02_auth_and_projects.sql.
*/
SET XACT_ABORT ON;
SET NOCOUNT ON;
GO

BEGIN TRANSACTION;

INSERT INTO dbo.tbl_project (project_code, name, cost, stage, criticality, status, created_at, updated_at)
SELECT v.project_code, v.name, v.cost, v.stage, v.criticality, N'Active', GETDATE(), GETDATE()
FROM (VALUES
    (N'CP1', N'Development of Junglighat Harbour PHASE-II', 78.93, N'Project Completed', N'Project Completed'),
    (N'CP10', N'Restoration of damaged Breakwater at Hut Bay in Little Andaman.', 80.98, N'Project Completed', N'Project Completed'),
    (N'CP11', N'Construction of Additional Approach and Wharf at Hut Bay in Little Andaman.', 45.55, N'Under Implementation', N'High Critical'),
    (N'CP12', N'Restoration of damaged Breakwater at Hut Bay — Placing of CC Blocks of size 1m×1m×1m and 8T Tetrapods from 800m to 1200m chainage at sea side of Breakwater at Hut Bay.', 14.66, N'Project Completed', N'Project Completed'),
    (N'CP13', N'Construction of sea wall / Shore protection work at Mus in Car Nicobar in Andaman & Nicobar Islands.', 49.19, N'Under Implementation', N'Not Available'),
    (N'CP14', N'Extension of berthing jetty at Campbell Bay in Great Nicobar.', 16.85, N'Under Implementation', N'Not Available'),
    (N'CP15', N'Installation & commission of satellite bandwidth of 512 kbps per Annum and WiFi LAN Network including Radio and Antennas in ALHW including internet charges, service tax etc.', 1.52, N'Project Completed', N'Project Completed'),
    (N'CP16', N'Acquisition of two numbers tugs.', 63.55, N'Project Completed', N'Project Completed'),
    (N'CP2', N'Development of Sea Route to Baratang Island in Andaman & Nicobar Islands.', 45.16, N'Project Completed', N'Project Completed'),
    (N'CP22', N'Conducting of Techno Feasibility study for Extension of New Dry Dock at Port Blair.', 0.27, N'Project Completed', N'Project Completed'),
    (N'CP3', N'Development of Infrastructure at Havelock Island — Phase I.', 32.10, N'Project Completed', N'Project Completed'),
    (N'CP4', N'Construction of Workshop Facility and Staff Quarters at Port Blair.', 18.75, N'Under Implementation', N'Not Available'),
    (N'CP5', N'Augmentation of Port Communication Equipment at Andaman & Nicobar Island Harbours.', 5.60, N'Project Completed', N'Project Completed'),
    (N'CP6', N'Construction of Jetty and Boat Landing Facility at Neil Island.', 22.40, N'Under Implementation', N'High Critical'),
    (N'CP7', N'Dredging and Improvement of Navigation Channel at Port Blair Harbour.', 55.00, N'Project Completed', N'Project Completed'),
    (N'CP8', N'Development of Ferry Terminal at Phoenix Bay, Port Blair.', 42.30, N'Under Implementation', N'Not Available'),
    (N'CP9', N'Installation of Navigational Aids and Marine Lighting at key harbour locations.', 3.80, N'Project Completed', N'Project Completed'),
    (N'CP23', N'Construction of Rescue and Salvage Vessel base at Port Blair.', 28.50, N'Under Implementation', N'High Critical')
) AS v (project_code, name, cost, stage, criticality)
WHERE NOT EXISTS (SELECT 1 FROM dbo.tbl_project p WHERE p.project_code = v.project_code);

PRINT CONCAT('Added ', @@ROWCOUNT, ' project(s)');

COMMIT TRANSACTION;
GO
