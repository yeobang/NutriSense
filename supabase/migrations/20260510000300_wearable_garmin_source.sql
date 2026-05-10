-- =============================================================================
-- Migration: 20260510000300_wearable_garmin_source
-- Purpose  : Allow `source = 'garmin'` (and the export-import pseudo-source
--            `apple_health_export_xml`) on wearable_connections and
--            wearable_daily_metrics. Direct Garmin Connect API integration
--            is a v1.5 effort (partner approval required); this migration
--            opens the schema so per-day rollups produced by the mobile
--            export-import flow or by a future Garmin adapter can land in
--            the same table without a follow-up migration.
-- Author   : Claude Code
-- Date     : 2026-05-10
--
-- Context (see docs/product/portfolio-log.md "Garmin direction" + the
-- Apple Health export.xml provider PR):
--   - mobile already has lib/wearable/providers/apple-health-export-xml-provider.ts
--     which emits source='apple_health_export_xml' rollups. The schema
--     CHECK constraint blocks them from landing — this fixes that.
--   - Garmin Connect data already flows through Apple Health on devices
--     where the user has Garmin Connect → Apple Health sync enabled, so
--     today's source='apple_health' covers most KR Garmin users. The
--     direct 'garmin' source enables Garmin-only users (no Apple Watch)
--     in v1.5.
--   - Fitbit / Whoop / Oura are NOT enabled in this migration — they're
--     out of scope per docs/product/wearable-recovery-spec.md "Out-of-scope
--     at first-open".
-- =============================================================================

-- wearable_connections: drop the old CHECK and re-add with the expanded set.
ALTER TABLE public.wearable_connections
    DROP CONSTRAINT IF EXISTS wearable_connections_source_check;

ALTER TABLE public.wearable_connections
    ADD CONSTRAINT wearable_connections_source_check
    CHECK (source IN ('apple_health', 'apple_health_export_xml', 'garmin'));

-- wearable_daily_metrics: same expansion.
ALTER TABLE public.wearable_daily_metrics
    DROP CONSTRAINT IF EXISTS wearable_daily_metrics_source_check;

ALTER TABLE public.wearable_daily_metrics
    ADD CONSTRAINT wearable_daily_metrics_source_check
    CHECK (source IN ('apple_health', 'apple_health_export_xml', 'garmin'));

COMMENT ON COLUMN public.wearable_daily_metrics.source IS
    'Wearable data origin. ''apple_health'' = live HealthKit (primary). '
    '''apple_health_export_xml'' = one-shot import from a user-uploaded '
    'export.xml (rich-history at first open). ''garmin'' = direct Garmin '
    'Connect API ingest (v1.5). Fitbit / Whoop / Oura intentionally not '
    'enabled — out-of-scope per wearable-recovery-spec.md.';
