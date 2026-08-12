-- construction-automation: schema + seed data
-- Seed values are transcribed from Maharashtra PWD SSR_2022-23.pdf (page refs noted per section)
-- Run via SSMS or sqlcmd on AKVP\SQLEXPRESS using an account with CREATE DATABASE permission

IF DB_ID(N'construction-automation') IS NULL
BEGIN
    CREATE DATABASE [construction-automation];
END
GO

USE [construction-automation];
GO

-- ============================================================
-- Users (login by email or mobile number; role drives admin CRUD access)
-- ============================================================
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[Users]') AND type = 'U')
BEGIN
CREATE TABLE [dbo].[Users](
  [id] INT IDENTITY(1,1) PRIMARY KEY,
  [user_name] NVARCHAR(256) NOT NULL,
  [mobile_number] NVARCHAR(20) NOT NULL UNIQUE,
  [email] NVARCHAR(256) NOT NULL UNIQUE,
  [password_hash] NVARCHAR(256) NOT NULL,
  [is_active] BIT NOT NULL DEFAULT 1,
  [role] NVARCHAR(50) NOT NULL DEFAULT 'User', -- 'Admin' | 'User'
  [created_at] DATETIME DEFAULT GETDATE(),
  -- Derived from id, not application-generated: uniqueness is structural (tied to the
  -- IDENTITY column), so there's nothing to race, retry, or duplicate-check separately.
  [user_code] AS ('USR' + RIGHT('00000' + CAST([id] AS VARCHAR(10)), 5)) PERSISTED UNIQUE
);
END
GO

-- ============================================================
-- Reference data sources (dimension for SOR provenance)
-- ============================================================
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[SORSources]') AND type = 'U')
BEGIN
CREATE TABLE [dbo].[SORSources](
  [id] INT IDENTITY(1,1) PRIMARY KEY,
  [code] NVARCHAR(50) NOT NULL UNIQUE,
  [name] NVARCHAR(256) NOT NULL,
  [authority] NVARCHAR(128),
  [region] NVARCHAR(128),
  [effective_from] DATE,
  [effective_to] DATE,
  [created_at] DATETIME DEFAULT GETDATE()
);
END
GO

-- ============================================================
-- Project master
-- ============================================================
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[Projects]') AND type = 'U')
BEGIN
CREATE TABLE [dbo].[Projects](
  [id] INT IDENTITY(1,1) PRIMARY KEY,
  [name] NVARCHAR(256) NOT NULL,
  [project_type] NVARCHAR(50),         -- Residential / Commercial / Institutional / Industrial
  [location] NVARCHAR(256),
  [area_category] NVARCHAR(100),        -- drives AreaCategoryPremiums lookup (Corporation/Municipal Council/etc.)
  [sor_source_id] INT NULL,
  [description] NVARCHAR(MAX),
  [is_active] BIT NOT NULL DEFAULT 1,
  [is_deleted] BIT NOT NULL DEFAULT 0,   -- soft delete: deleting a project never removes the row, see ProjectsHistory
  [created_by] INT NULL,
  [created_at] DATETIME DEFAULT GETDATE(),
  CONSTRAINT FK_Projects_SORSource FOREIGN KEY (sor_source_id) REFERENCES SORSources(id),
  CONSTRAINT FK_Projects_CreatedBy FOREIGN KEY (created_by) REFERENCES Users(id)
);
END
GO

-- ============================================================
-- Projects history — full before/after snapshot on every create/update/delete/restore,
-- so "who changed what and when" is answerable without relying on Projects itself
-- (which only ever reflects current state).
-- ============================================================
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[ProjectsHistory]') AND type = 'U')
BEGIN
CREATE TABLE [dbo].[ProjectsHistory](
  [id] INT IDENTITY(1,1) PRIMARY KEY,
  [project_id] INT NOT NULL,
  [action] NVARCHAR(20) NOT NULL,        -- created | updated | deleted | restored
  [changed_by] INT NULL,
  [changed_at] DATETIME NOT NULL DEFAULT GETDATE(),
  [old_values] NVARCHAR(MAX) NULL,       -- JSON snapshot of the row before this change (NULL for 'created')
  [new_values] NVARCHAR(MAX) NULL,       -- JSON snapshot of the row after this change
  CONSTRAINT FK_ProjectsHistory_Project FOREIGN KEY (project_id) REFERENCES Projects(id),
  CONSTRAINT FK_ProjectsHistory_ChangedBy FOREIGN KEY (changed_by) REFERENCES Users(id)
);
END
GO

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[ProjectWings]') AND type = 'U')
BEGIN
CREATE TABLE [dbo].[ProjectWings](
  [id] INT IDENTITY(1,1) PRIMARY KEY,
  [project_id] INT NOT NULL,
  [wing_name] NVARCHAR(128) NOT NULL,
  CONSTRAINT FK_Wings_Project FOREIGN KEY (project_id) REFERENCES Projects(id) ON DELETE CASCADE
);
END
GO

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[ProjectFloors]') AND type = 'U')
BEGIN
CREATE TABLE [dbo].[ProjectFloors](
  [id] INT IDENTITY(1,1) PRIMARY KEY,
  [wing_id] INT NOT NULL,
  [floor_number] INT NOT NULL,          -- 0 = ground, negative = basement, per SSR floor-lift convention
  [floor_label] NVARCHAR(64),
  [built_up_area_sqm] DECIMAL(18,2) NULL,
  CONSTRAINT FK_Floors_Wing FOREIGN KEY (wing_id) REFERENCES ProjectWings(id) ON DELETE CASCADE
);
END
GO

-- ============================================================
-- SOR items (SSR p.153+: chapter/item_no/analysis_ref/description/unit/completed_rate/labour_rate)
-- ============================================================
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[SOR_Items]') AND type = 'U')
BEGIN
CREATE TABLE [dbo].[SOR_Items](
  [id] INT IDENTITY(1,1) PRIMARY KEY,
  [source_id] INT NOT NULL,
  [chapter] NVARCHAR(128),              -- e.g. 'Excavation', 'Brick Work'
  [item_no] NVARCHAR(50) NOT NULL,      -- e.g. '21.02'
  [analysis_ref] NVARCHAR(50),          -- e.g. 'BDA1' - points to Analysis-of-Rates annexure (not yet supplied)
  [description] NVARCHAR(MAX) NOT NULL,
  [additional_spec_ref] NVARCHAR(256),  -- e.g. 'Bd.A.1 Page No.259' - IS/PWD spec cross-reference
  [unit] NVARCHAR(50),
  [completed_rate] DECIMAL(18,2) NULL,  -- all-in rate excl. GST
  [labour_rate] DECIMAL(18,2) NULL,     -- labour-only component excl. GST
  [effective_year] NVARCHAR(20),
  [is_active] BIT NOT NULL DEFAULT 1,
  [created_at] DATETIME NOT NULL DEFAULT GETDATE(),
  [created_by] INT NULL,
  [updated_at] DATETIME NULL,
  [updated_by] INT NULL,
  CONSTRAINT FK_SORItems_Source FOREIGN KEY (source_id) REFERENCES SORSources(id),
  CONSTRAINT FK_SORItems_CreatedBy FOREIGN KEY (created_by) REFERENCES Users(id),
  CONSTRAINT FK_SORItems_UpdatedBy FOREIGN KEY (updated_by) REFERENCES Users(id),
  CONSTRAINT UQ_SORItems_Source_Item UNIQUE (source_id, item_no)
);
END
GO

-- ============================================================
-- Material basic rates (SSR p.8 Section iii)
-- ============================================================
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[Materials]') AND type = 'U')
BEGIN
CREATE TABLE [dbo].[Materials](
  [id] INT IDENTITY(1,1) PRIMARY KEY,
  [source_id] INT NOT NULL,
  [name] NVARCHAR(256) NOT NULL,
  [unit] NVARCHAR(50) NOT NULL,         -- e.g. 'Per M.T.'
  [basic_rate] DECIMAL(18,2) NOT NULL,
  [excludes_gst] BIT DEFAULT 1,
  [effective_year] NVARCHAR(20),
  [is_active] BIT NOT NULL DEFAULT 1,
  [created_at] DATETIME NOT NULL DEFAULT GETDATE(),
  [created_by] INT NULL,
  [updated_at] DATETIME NULL,
  [updated_by] INT NULL,
  CONSTRAINT FK_Materials_Source FOREIGN KEY (source_id) REFERENCES SORSources(id),
  CONSTRAINT FK_Materials_CreatedBy FOREIGN KEY (created_by) REFERENCES Users(id),
  CONSTRAINT FK_Materials_UpdatedBy FOREIGN KEY (updated_by) REFERENCES Users(id)
);
END
GO

-- ============================================================
-- Labour & Equipment constants
-- ============================================================
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[LabourConstants]') AND type = 'U')
BEGIN
CREATE TABLE [dbo].[LabourConstants](
  [id] INT IDENTITY(1,1) PRIMARY KEY,
  [source_id] INT NOT NULL,
  [category] NVARCHAR(128) NOT NULL,    -- e.g. 'Mazdoor', 'Mason', 'Bar Bender'
  [unit_productivity] DECIMAL(18,4) NULL,
  [rate] DECIMAL(18,2) NOT NULL,
  [is_active] BIT NOT NULL DEFAULT 1,
  [created_at] DATETIME NOT NULL DEFAULT GETDATE(),
  [created_by] INT NULL,
  [updated_at] DATETIME NULL,
  [updated_by] INT NULL,
  CONSTRAINT FK_Labour_Source FOREIGN KEY (source_id) REFERENCES SORSources(id),
  CONSTRAINT FK_Labour_CreatedBy FOREIGN KEY (created_by) REFERENCES Users(id),
  CONSTRAINT FK_Labour_UpdatedBy FOREIGN KEY (updated_by) REFERENCES Users(id)
);
END
GO

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[EquipmentConstants]') AND type = 'U')
BEGIN
CREATE TABLE [dbo].[EquipmentConstants](
  [id] INT IDENTITY(1,1) PRIMARY KEY,
  [source_id] INT NOT NULL,
  [name] NVARCHAR(256) NOT NULL,
  [hourly_rate] DECIMAL(18,2) NULL,
  [productivity] DECIMAL(18,4) NULL,
  [is_active] BIT NOT NULL DEFAULT 1,
  [created_at] DATETIME NOT NULL DEFAULT GETDATE(),
  [created_by] INT NULL,
  [updated_at] DATETIME NULL,
  [updated_by] INT NULL,
  CONSTRAINT FK_Equipment_Source FOREIGN KEY (source_id) REFERENCES SORSources(id),
  CONSTRAINT FK_Equipment_CreatedBy FOREIGN KEY (created_by) REFERENCES Users(id),
  CONSTRAINT FK_Equipment_UpdatedBy FOREIGN KEY (updated_by) REFERENCES Users(id)
);
END
GO

-- ============================================================
-- Floor-lift rule (SSR p.11 Section ii): +1% per floor above ground, floors 1-4;
-- above 4th floor is_se_discretionary=1 (Superintending Engineer decides)
-- ============================================================
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[FloorLiftRules]') AND type = 'U')
BEGIN
CREATE TABLE [dbo].[FloorLiftRules](
  [id] INT IDENTITY(1,1) PRIMARY KEY,
  [source_id] INT NOT NULL,
  [floor_number] INT NOT NULL,
  [percent_increase] DECIMAL(5,2) NOT NULL,
  [is_se_discretionary] BIT DEFAULT 0,
  [is_active] BIT NOT NULL DEFAULT 1,
  [created_at] DATETIME NOT NULL DEFAULT GETDATE(),
  [created_by] INT NULL,
  [updated_at] DATETIME NULL,
  [updated_by] INT NULL,
  CONSTRAINT FK_FloorLift_Source FOREIGN KEY (source_id) REFERENCES SORSources(id),
  CONSTRAINT FK_FloorLift_CreatedBy FOREIGN KEY (created_by) REFERENCES Users(id),
  CONSTRAINT FK_FloorLift_UpdatedBy FOREIGN KEY (updated_by) REFERENCES Users(id),
  CONSTRAINT UQ_FloorLift_Source_Floor UNIQUE (source_id, floor_number)
);
END
GO

-- ============================================================
-- Transportation / lead charge bands (SSR p.11 Section iii):
-- 30-50km @5km steps, 50-100km @10km steps, 100-200km @25km steps.
-- Engine interpolates linearly for distances between stored band points.
-- ============================================================
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[TransportBands]') AND type = 'U')
BEGIN
CREATE TABLE [dbo].[TransportBands](
  [id] INT IDENTITY(1,1) PRIMARY KEY,
  [source_id] INT NOT NULL,
  [material_type] NVARCHAR(128) NOT NULL, -- e.g. 'Bulk Bitumen', 'General Material (Statement C1)'
  [distance_km] DECIMAL(10,2) NOT NULL,
  [rate] DECIMAL(18,4) NOT NULL,
  [statement_ref] NVARCHAR(20),           -- 'C1' (transport) or 'C2' (loading/unloading/stacking)
  [is_active] BIT NOT NULL DEFAULT 1,
  [created_at] DATETIME NOT NULL DEFAULT GETDATE(),
  [created_by] INT NULL,
  [updated_at] DATETIME NULL,
  [updated_by] INT NULL,
  CONSTRAINT FK_Transport_Source FOREIGN KEY (source_id) REFERENCES SORSources(id),
  CONSTRAINT FK_Transport_CreatedBy FOREIGN KEY (created_by) REFERENCES Users(id),
  CONSTRAINT FK_Transport_UpdatedBy FOREIGN KEY (updated_by) REFERENCES Users(id)
);
END
GO

-- ============================================================
-- Area category premiums (SSR p.1 Section A(ii))
-- ============================================================
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[AreaCategoryPremiums]') AND type = 'U')
BEGIN
CREATE TABLE [dbo].[AreaCategoryPremiums](
  [id] INT IDENTITY(1,1) PRIMARY KEY,
  [source_id] INT NOT NULL,
  [category_name] NVARCHAR(256) NOT NULL,
  [percent_increase] DECIMAL(5,2) NOT NULL,
  [is_active] BIT NOT NULL DEFAULT 1,
  [created_at] DATETIME NOT NULL DEFAULT GETDATE(),
  [created_by] INT NULL,
  [updated_at] DATETIME NULL,
  [updated_by] INT NULL,
  CONSTRAINT FK_AreaPremium_Source FOREIGN KEY (source_id) REFERENCES SORSources(id),
  CONSTRAINT FK_AreaPremium_CreatedBy FOREIGN KEY (created_by) REFERENCES Users(id),
  CONSTRAINT FK_AreaPremium_UpdatedBy FOREIGN KEY (updated_by) REFERENCES Users(id)
);
END
GO

-- ============================================================
-- Specifications (Module 1 output)
-- ============================================================
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[Specifications]') AND type = 'U')
BEGIN
CREATE TABLE [dbo].[Specifications](
  [id] INT IDENTITY(1,1) PRIMARY KEY,
  [project_id] INT NOT NULL,
  [sor_item_id] INT NULL,
  [type] NVARCHAR(20) NOT NULL,          -- concise | semi_detailed | detailed
  [status] NVARCHAR(20) NOT NULL DEFAULT 'draft', -- draft | generated | error | approved
  [content] NVARCHAR(MAX),
  [source_refs] NVARCHAR(MAX),           -- JSON array of SOR/IS references used to ground generation
  [version] INT NOT NULL DEFAULT 1,
  [generated_at] DATETIME NULL,
  [created_at] DATETIME DEFAULT GETDATE(),
  CONSTRAINT FK_Specs_Project FOREIGN KEY (project_id) REFERENCES Projects(id) ON DELETE CASCADE,
  CONSTRAINT FK_Specs_SORItem FOREIGN KEY (sor_item_id) REFERENCES SOR_Items(id)
);
END
GO

-- ============================================================
-- Rate analysis (Module 2 output)
-- ============================================================
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[RateAnalyses]') AND type = 'U')
BEGIN
CREATE TABLE [dbo].[RateAnalyses](
  [id] INT IDENTITY(1,1) PRIMARY KEY,
  [project_id] INT NOT NULL,
  [specification_id] INT NULL,
  [floor_number] INT NULL,
  [area_category_id] INT NULL,
  [distance_km] DECIMAL(10,2) NULL,
  [computed_at] DATETIME DEFAULT GETDATE(),
  CONSTRAINT FK_RateAnalyses_Project FOREIGN KEY (project_id) REFERENCES Projects(id) ON DELETE CASCADE,
  CONSTRAINT FK_RateAnalyses_Spec FOREIGN KEY (specification_id) REFERENCES Specifications(id),
  CONSTRAINT FK_RateAnalyses_AreaPremium FOREIGN KEY (area_category_id) REFERENCES AreaCategoryPremiums(id)
);
END
GO

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[RateAnalysisItems]') AND type = 'U')
BEGIN
CREATE TABLE [dbo].[RateAnalysisItems](
  [id] INT IDENTITY(1,1) PRIMARY KEY,
  [rate_analysis_id] INT NOT NULL,
  [sor_item_id] INT NOT NULL,
  [quantity] DECIMAL(18,4) NOT NULL,
  [base_rate] DECIMAL(18,2) NOT NULL,
  [floor_lift_pct] DECIMAL(5,2) DEFAULT 0,
  [transport_charge] DECIMAL(18,2) DEFAULT 0,
  [area_premium_pct] DECIMAL(5,2) DEFAULT 0,
  [computed_unit_rate] DECIMAL(18,2) NOT NULL,
  [computed_amount] DECIMAL(18,2) NOT NULL,
  CONSTRAINT FK_RAItems_RA FOREIGN KEY (rate_analysis_id) REFERENCES RateAnalyses(id) ON DELETE CASCADE,
  CONSTRAINT FK_RAItems_SORItem FOREIGN KEY (sor_item_id) REFERENCES SOR_Items(id)
);
END
GO

-- ============================================================
-- BOQ export
-- ============================================================
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[BOQ_Items]') AND type = 'U')
BEGIN
CREATE TABLE [dbo].[BOQ_Items](
  [id] INT IDENTITY(1,1) PRIMARY KEY,
  [project_id] INT NOT NULL,
  [rate_analysis_item_id] INT NULL,
  [item_code] NVARCHAR(50),
  [description] NVARCHAR(MAX),
  [unit] NVARCHAR(50),
  [quantity] DECIMAL(18,4),
  [rate] DECIMAL(18,2),
  [amount] DECIMAL(18,2),
  CONSTRAINT FK_BOQ_Project FOREIGN KEY (project_id) REFERENCES Projects(id) ON DELETE CASCADE,
  CONSTRAINT FK_BOQ_RAItem FOREIGN KEY (rate_analysis_item_id) REFERENCES RateAnalysisItems(id)
);
END
GO

-- ============================================================
-- Migration: add user_code to Users if this database predates it (safe to re-run)
-- ============================================================
SET QUOTED_IDENTIFIER ON;
GO
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Users') AND name = 'user_code')
BEGIN
  ALTER TABLE dbo.Users ADD user_code AS ('USR' + RIGHT('00000' + CAST([id] AS VARCHAR(10)), 5)) PERSISTED;
  ALTER TABLE dbo.Users ADD CONSTRAINT UQ_Users_UserCode UNIQUE (user_code);
END
GO

-- ============================================================
-- Migration: add is_active/is_deleted/created_by to Projects if this database
-- was created before ProjectsHistory existed (safe to re-run)
-- ============================================================
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Projects') AND name = 'is_active')
  ALTER TABLE dbo.Projects ADD is_active BIT NOT NULL DEFAULT 1;
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Projects') AND name = 'is_deleted')
  ALTER TABLE dbo.Projects ADD is_deleted BIT NOT NULL DEFAULT 0;
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Projects') AND name = 'created_by')
  ALTER TABLE dbo.Projects ADD created_by INT NULL;
GO

-- ============================================================
-- Migration: add is_active + audit columns (created_at/by, updated_at/by) to
-- reference tables that may already exist without them (safe to re-run —
-- only alters if the column is missing)
-- ============================================================
DECLARE @refTables TABLE (name NVARCHAR(128));
INSERT INTO @refTables (name) VALUES
  ('SOR_Items'), ('Materials'), ('LabourConstants'), ('EquipmentConstants'),
  ('FloorLiftRules'), ('TransportBands'), ('AreaCategoryPremiums');

DECLARE @refCols TABLE (name NVARCHAR(128), ddl NVARCHAR(400));
INSERT INTO @refCols (name, ddl) VALUES
  ('is_active', 'is_active BIT NOT NULL DEFAULT 1'),
  ('created_at', 'created_at DATETIME NOT NULL DEFAULT GETDATE()'),
  ('created_by', 'created_by INT NULL'),
  ('updated_at', 'updated_at DATETIME NULL'),
  ('updated_by', 'updated_by INT NULL');

DECLARE @tbl NVARCHAR(128), @col NVARCHAR(128), @ddl NVARCHAR(400);
DECLARE tbl_cursor CURSOR FOR SELECT name FROM @refTables;
OPEN tbl_cursor;
FETCH NEXT FROM tbl_cursor INTO @tbl;
WHILE @@FETCH_STATUS = 0
BEGIN
  DECLARE col_cursor CURSOR FOR SELECT name, ddl FROM @refCols;
  OPEN col_cursor;
  FETCH NEXT FROM col_cursor INTO @col, @ddl;
  WHILE @@FETCH_STATUS = 0
  BEGIN
    IF NOT EXISTS (
      SELECT 1 FROM sys.columns
      WHERE object_id = OBJECT_ID('dbo.' + @tbl) AND name = @col
    )
    BEGIN
      EXEC('ALTER TABLE dbo.[' + @tbl + '] ADD ' + @ddl);
    END
    FETCH NEXT FROM col_cursor INTO @col, @ddl;
  END
  CLOSE col_cursor;
  DEALLOCATE col_cursor;
  FETCH NEXT FROM tbl_cursor INTO @tbl;
END
CLOSE tbl_cursor;
DEALLOCATE tbl_cursor;
GO

-- ============================================================
-- SEED DATA — transcribed from SSR_2022-23.pdf
-- ============================================================

-- Seed admin user. Password hash is bcrypt('1234', 10) — change this password after first login.
IF NOT EXISTS (SELECT 1 FROM Users WHERE email = 'anilkumarp1610@gmail.com')
INSERT INTO Users (user_name, mobile_number, email, password_hash, is_active, role)
VALUES ('Anil Kumar Pise', '8208990211', 'anilkumarp1610@gmail.com', '$2b$10$PaGaTCCXGpQOAgnPUMaxgOwa4ndlXyeJ6Y99wmDehCp2QzkslyTNW', 1, 'Admin');
GO

-- Source
IF NOT EXISTS (SELECT 1 FROM SORSources WHERE code = 'PWD-MH-2022-23')
INSERT INTO SORSources (code, name, authority, region, effective_from, effective_to)
VALUES ('PWD-MH-2022-23', 'Maharashtra PWD State Schedule of Rates 2022-23', 'Public Works Department, Govt. of Maharashtra', 'Maharashtra', '2022-07-25', NULL);
GO

DECLARE @src INT = (SELECT id FROM SORSources WHERE code = 'PWD-MH-2022-23');

-- Material basic rates (SSR p.8 Section iii)
IF NOT EXISTS (SELECT 1 FROM Materials WHERE source_id = @src AND name = 'Cement/PPC')
INSERT INTO Materials (source_id, name, unit, basic_rate, excludes_gst, effective_year) VALUES
(@src, 'Cement/PPC', 'Per M.T.', 6000, 1, '2022-23'),
(@src, 'PSC', 'Per M.T.', 6385, 1, '2022-23'),
(@src, 'GGBFS (IS-16714)', 'Per M.T.', 4300, 1, '2022-23'),
(@src, 'TMT-FE-500 reinforcement', 'Per M.T.', 61000, 1, '2022-23'),
(@src, 'HCRM/CRS reinforcement', 'Per M.T.', 63755, 1, '2022-23'),
(@src, 'Structural Steel', 'Per M.T.', 62575, 1, '2022-23'),
(@src, 'Tubular Steel', 'Per M.T.', 65720, 1, '2022-23'),
(@src, 'Bitumen VG-30 (Packed)', 'Per M.T. Ex. Refinery Mumbai', 59411, 1, '2022-23'),
(@src, 'Bitumen VG-10 (Packed)', 'Per M.T. Ex. Refinery Mumbai', 57913, 1, '2022-23'),
(@src, 'Bitumen VG-40 (Bulk)', 'Per M.T. Ex. Refinery Mumbai', 52764, 1, '2022-23'),
(@src, 'Bitumen VG-30 (Bulk)', 'Per M.T. Ex. Refinery Mumbai', 49862, 1, '2022-23'),
(@src, 'Bitumen VG-10 (Bulk)', 'Per M.T. Ex. Refinery Mumbai', 49488, 1, '2022-23'),
(@src, 'Bitumen VG-40 (Packed)', 'Per M.T. Ex. Refinery Mumbai', 64748, 1, '2022-23'),
(@src, 'Bitumen Emulsion', 'Per M.T. Ex. Refinery Mumbai', 40000, 1, '2022-23'),
(@src, 'CRMB-55', 'Per M.T.', 54954, 1, '2022-23'),
(@src, 'CRMB-60', 'Per M.T.', 55580, 1, '2022-23');

-- Floor-lift rule (SSR p.11 Section ii)
IF NOT EXISTS (SELECT 1 FROM FloorLiftRules WHERE source_id = @src)
INSERT INTO FloorLiftRules (source_id, floor_number, percent_increase, is_se_discretionary) VALUES
(@src, 0, 0, 0),   -- Ground floor
(@src, 1, 1, 0),   -- First floor
(@src, 2, 2, 0),   -- Second floor
(@src, 3, 3, 0),   -- Third floor
(@src, 4, 4, 0),   -- Fourth floor
(@src, 5, 5, 1);   -- Above 4th: SE discretion, default linear continuation flagged for override

-- Area category premiums (SSR p.1 Section A(ii))
IF NOT EXISTS (SELECT 1 FROM AreaCategoryPremiums WHERE source_id = @src)
INSERT INTO AreaCategoryPremiums (source_id, category_name, percent_increase) VALUES
(@src, 'Corporation Area', 5),
(@src, 'Municipal Council Area', 4),
(@src, 'Sugarcane Factory Area (within 10km)', 5),
(@src, 'Notified Tribal / Hilly / Inaccessible Area / Pandemic Special Centre', 10),
(@src, 'Central Jail / Mental Hospital / Yerawada Printing Press Premises', 15),
(@src, 'Tiger Project Area (Amaravati, Yavatmal, Wardha, Nagpur, Bhandara, Gondia, Chandrapur)', 20),
(@src, 'Coal / Lime / Manganese Mining Area', 5),
(@src, 'Naxalite Affected Area', 20),
(@src, 'Metropolitan Area (UDD notified, excl. Corporation/Council)', 2);

-- Sample SOR items (SSR p.153, Excavation chapter)
IF NOT EXISTS (SELECT 1 FROM SOR_Items WHERE source_id = @src AND item_no = '21.01')
INSERT INTO SOR_Items (source_id, chapter, item_no, analysis_ref, description, additional_spec_ref, unit, completed_rate, labour_rate, effective_year) VALUES
(@src, 'Excavation', '21.01', 'BDA1', 'Excavation for foundation in earth, soil of all types, sand, gravel and soft murum, including removing the excavated material up to a distance of 50 m. beyond the building area and stacking and spreading as directed, dewatering, preparing the bed for the foundation and necessary back filling, ramming, watering including shoring and strutting etc. complete. (Lift upto 0.00 to 1.50 m.) By Manual Means', 'Bd.A.1 Page No.259', 'Cum', 239, 239, '2022-23'),
(@src, 'Excavation', '21.02', 'BDA1', 'Excavation for foundation in earth, soil of all types, sand, gravel and soft murum, including removing the excavated material up to a distance of 50 m. beyond the building area and stacking and spreading as directed, dewatering, preparing the bed for the foundation and necessary back filling, ramming, watering including shoring and strutting etc. complete. (Lift upto 1.5 m.) By Mechanical Means', 'Bd.A.1 Page No.259', 'Cum', 207, 116, '2022-23'),
(@src, 'Excavation', '21.03', 'BDA1', 'Excavation for foundation in earth, soils of all types, sand, gravel and soft murum, including removing the excavated material upto a distance of 50 metres beyond the building area and stacking and spreading as directed, dewatering, preparing the bed for the foundation and necessary back filling, ramming, watering including shoring and strutting etc. complete. (Lift from 1.5m to 3.0m) By Manual Means', 'Bd.A.1 Page No.259', 'Cum', 314, 314, '2022-23'),
(@src, 'Masonary', '48.03', NULL, 'Providing and constructing non load bearing wall with 200mm Horizontally perforated clay hollow blocks of approved make with compressive strength not less than 35 Kilogram/Sqcm, U value of 47.0 W/m2K, Water Absorption of 15%, masonry to be done using fine aggregate (natural sand/crushed sand VSI grade finely washed etc.) cement mortar 1:6 with blocks of size 400mm x 200mm x 200mm, including cost of materials, labour charges, scaffolding, curing at all heights, complete as per specifications & directions of Engineer-in-Charge.', NULL, 'Sqm', 1841, 773, '2022-23');

-- Transportation bands (SSR p.11 Section iii - general material, Statement C1)
IF NOT EXISTS (SELECT 1 FROM TransportBands WHERE source_id = @src)
INSERT INTO TransportBands (source_id, material_type, distance_km, rate, statement_ref) VALUES
(@src, 'Bulk Bitumen (Refinery to Site)', 0, 10, 'C1'); -- Rs.10/MT/km flat per SSR iii(c); band table (Statement C1) to be digitized from full annexure when supplied
GO
