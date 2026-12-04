-- Data warehouse schema (MySQL 8), on the same server as the source database mock_lincstation.
-- Phase 1 of the split: only the empty schema. Its tables come in phase 2.
-- Not needed if the application starts first: the dwh URL has createDatabaseIfNotExist=true.
CREATE DATABASE IF NOT EXISTS mock_lincstation_dwh;
