-- One-time copy of what users did (OK and reset) from the source database to the data warehouse.
-- Run it by hand (e.g. in Workbench) after phase 3 starts; run it again right before phase 4 to also copy
-- what users did in between. Running it more than once is safe: a row that is already copied is skipped
-- (same id). Both schemas must be on the same MySQL server.
INSERT IGNORE INTO mock_lincstation_dwh.unit_reset (id, unit_id, reset_at, reset_by, note)
SELECT id, unit_id, reset_at, reset_by, note
FROM mock_lincstation.unit_reset;

INSERT IGNORE INTO mock_lincstation_dwh.unit_issue_ack (id, unit_id, component, acked_at, acked_by, note)
SELECT id, unit_id, component, acked_at, acked_by, note
FROM mock_lincstation.unit_issue_ack;
