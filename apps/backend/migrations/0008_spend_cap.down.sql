DROP INDEX model_usage_logs_time;
ALTER TABLE ai_models DROP COLUMN input_usd_per_mtok, DROP COLUMN output_usd_per_mtok;
ALTER TABLE ai_providers DROP COLUMN monthly_cap_usd;
