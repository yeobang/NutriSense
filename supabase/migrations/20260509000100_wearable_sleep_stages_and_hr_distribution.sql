-- =============================================================================
-- Migration: 20260509000100_wearable_sleep_stages_and_hr_distribution
-- Purpose  : Deepen the per-day rollup with sleep-stage split and intra-day
--            HR percentile distribution. Covers ROI #1 (Deep/REM split into
--            recovery analyzer) and ROI #2 (P10/P50/P90 HR — stored now,
--            evaluated by a future engine release).
-- Author   : Claude Code
-- Date     : 2026-05-09
--
-- Context (see docs/product/wearable-recovery-spec.md + portfolio-log entry
-- 2026-05-09 "Engine signal-depth pass"):
--   - Modern Apple Watch records sleep as Core / Deep / REM minute-buckets.
--     The previous schema collapsed all three into total sleep_hours and
--     threw the stage information away. Deep-sleep deficit is one of the
--     strongest single recovery flags; we now persist it.
--   - Per-minute HR samples (~70k / day for a heavy user) were collapsed to
--     a single daily median (`resting_hr_bpm`). P10 / P50 / P90 captures the
--     daily HR shape (resting / typical / active) without persisting raw
--     streams. Mobile computes percentiles client-side and POSTs the three
--     numbers; per-minute samples never leave the device.
--
-- All new columns are nullable — older rollups (and Garmin-only days that
-- have no stage info) keep working exactly as before. The recovery analyzer
-- reads them via `MetricSnapshot` and skips evaluation when null.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Sleep stage split — ROI #1
-- Each is a duration in HOURS, computed as the union of overlapping
-- intervals on the user-local day. NULL when the source did not record
-- stage data (legacy Apple Watch / Garmin Connect "Asleep").
-- ---------------------------------------------------------------------------
ALTER TABLE public.wearable_daily_metrics
    ADD COLUMN IF NOT EXISTS deep_sleep_hours NUMERIC,
    ADD COLUMN IF NOT EXISTS rem_sleep_hours  NUMERIC,
    ADD COLUMN IF NOT EXISTS core_sleep_hours NUMERIC;

COMMENT ON COLUMN public.wearable_daily_metrics.deep_sleep_hours IS
    'Deep sleep duration in hours, NULL when stage data is unavailable. '
    'Engine code LOW_DEEP_SLEEP fires when today is meaningfully below baseline P25.';

COMMENT ON COLUMN public.wearable_daily_metrics.rem_sleep_hours IS
    'REM sleep duration in hours, NULL when stage data is unavailable.';

COMMENT ON COLUMN public.wearable_daily_metrics.core_sleep_hours IS
    'Core (light) sleep duration in hours, NULL when stage data is unavailable.';

-- ---------------------------------------------------------------------------
-- HR percentile distribution — ROI #2
-- P10 ~ resting-leaning floor (below RHR captures the deepest sleep minutes);
-- P50 ~ typical day median; P90 ~ active-leaning ceiling. Mobile computes
-- the percentiles from per-minute HealthKit samples and POSTs only these
-- three numbers — per-minute series never leaves the device.
-- ---------------------------------------------------------------------------
ALTER TABLE public.wearable_daily_metrics
    ADD COLUMN IF NOT EXISTS hr_p10_bpm NUMERIC,
    ADD COLUMN IF NOT EXISTS hr_p50_bpm NUMERIC,
    ADD COLUMN IF NOT EXISTS hr_p90_bpm NUMERIC;

COMMENT ON COLUMN public.wearable_daily_metrics.hr_p10_bpm IS
    'P10 of intra-day HR samples (~floor / lowest-quiet-minutes). NULL when HR scope denied.';
COMMENT ON COLUMN public.wearable_daily_metrics.hr_p50_bpm IS
    'P50 of intra-day HR samples (~typical day median).';
COMMENT ON COLUMN public.wearable_daily_metrics.hr_p90_bpm IS
    'P90 of intra-day HR samples (~active ceiling — captures workout/exertion minutes).';
