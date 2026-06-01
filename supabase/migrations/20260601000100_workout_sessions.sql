-- workout_sessions: per-session cardio data for HEI / efficiency analysis
CREATE TABLE IF NOT EXISTS public.workout_sessions (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                 UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  source                  TEXT NOT NULL CHECK (source IN ('apple_health','garmin','fit_file','manual')),
  source_workout_id       TEXT,
  workout_date            DATE NOT NULL,
  workout_type            TEXT NOT NULL DEFAULT 'running' CHECK (workout_type IN ('running','cycling','swimming','strength','other')),
  started_at              TIMESTAMPTZ,
  ended_at                TIMESTAMPTZ,
  duration_seconds        INTEGER,
  distance_m              FLOAT,
  elevation_gain_m        FLOAT DEFAULT 0,
  avg_pace_sec_per_km     FLOAT,
  avg_power_w             FLOAT,
  avg_hr_bpm              FLOAT,
  max_hr_bpm              FLOAT,
  hr_first_half_avg       FLOAT,
  hr_second_half_avg      FLOAT,
  hr_drift_pct            FLOAT,
  hrr_60s_bpm             FLOAT,
  hrr_120s_bpm            FLOAT,
  zone_1_pct              FLOAT DEFAULT 0,
  zone_2_pct              FLOAT DEFAULT 0,
  zone_3_pct              FLOAT DEFAULT 0,
  zone_4_pct              FLOAT DEFAULT 0,
  zone_5_pct              FLOAT DEFAULT 0,
  temperature_c           FLOAT,
  humidity_pct            FLOAT,
  altitude_m              FLOAT,
  temp_correction_factor  FLOAT DEFAULT 1.0,
  grade_adjusted_pace     FLOAT,
  hei_score               FLOAT,
  normalized_hei          FLOAT,
  aerobic_decoupling_pct  FLOAT,
  rpe_score               SMALLINT CHECK (rpe_score BETWEEN 1 AND 10),
  training_phase          TEXT CHECK (training_phase IN ('base','build','peak','taper','recovery')),
  is_reference_session    BOOLEAN NOT NULL DEFAULT FALSE,
  reference_group_id      TEXT,
  exclusion_reason        TEXT,
  is_maf_test             BOOLEAN NOT NULL DEFAULT FALSE,
  raw_hr_samples          JSONB,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS workout_sessions_source_dedup
  ON public.workout_sessions (user_id, source, source_workout_id)
  WHERE source_workout_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS workout_sessions_user_date
  ON public.workout_sessions (user_id, workout_date DESC);
CREATE INDEX IF NOT EXISTS workout_sessions_reference
  ON public.workout_sessions (user_id, reference_group_id, workout_date)
  WHERE is_reference_session = TRUE;

-- efficiency_snapshots: weekly computed efficiency metrics
CREATE TABLE IF NOT EXISTS public.efficiency_snapshots (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  week_start_date             DATE NOT NULL,
  reference_session_count     INTEGER NOT NULL DEFAULT 0,
  avg_hei                     FLOAT,
  avg_normalized_hei          FLOAT,
  adaptation_velocity         FLOAT,
  adaptation_acceleration     FLOAT,
  adaptation_phase            TEXT CHECK (adaptation_phase IN ('accelerating','decelerating','plateau','regressing','insufficient_data')),
  training_phase              TEXT CHECK (training_phase IN ('base','build','peak','taper','recovery')),
  avg_aerobic_decoupling      FLOAT,
  avg_hrr_60s                 FLOAT,
  avg_hr_drift                FLOAT,
  lt1_hr_estimate             FLOAT,
  easy_pct                    FLOAT,
  gray_pct                    FLOAT,
  hard_pct                    FLOAT,
  polarization_index          FLOAT,
  overreaching_score          SMALLINT,
  overreaching_stage          TEXT CHECK (overreaching_stage IN ('for','nfor_risk','ots_warning')),
  active_signal_codes         JSONB,
  confidence                  TEXT NOT NULL DEFAULT 'insufficient' CHECK (confidence IN ('insufficient','low','medium','high')),
  confidence_reason           TEXT,
  computed_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, week_start_date)
);
CREATE INDEX IF NOT EXISTS efficiency_snapshots_user_week
  ON public.efficiency_snapshots (user_id, week_start_date DESC);

-- adaptation_cycles: detected improvement → plateau cycles
CREATE TABLE IF NOT EXISTS public.adaptation_cycles (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  cycle_start_date      DATE NOT NULL,
  plateau_start_date    DATE,
  cycle_end_date        DATE,
  cycle_length_weeks    INTEGER,
  peak_velocity         FLOAT,
  total_hei_delta       FLOAT,
  is_active             BOOLEAN NOT NULL DEFAULT TRUE,
  intervention_events   JSONB,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS adaptation_cycles_user
  ON public.adaptation_cycles (user_id, cycle_start_date DESC);

-- lifestyle_events: natural experiment intervention points
CREATE TABLE IF NOT EXISTS public.lifestyle_events (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  event_date            DATE NOT NULL,
  event_type            TEXT NOT NULL CHECK (event_type IN ('supplement_start','supplement_stop','alcohol_change','sleep_change','training_change','manual')),
  event_label           TEXT,
  event_details         JSONB,
  auto_detected         BOOLEAN NOT NULL DEFAULT FALSE,
  is_experiment_anchor  BOOLEAN NOT NULL DEFAULT TRUE,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS lifestyle_events_user_date
  ON public.lifestyle_events (user_id, event_date DESC);

-- RLS
ALTER TABLE public.workout_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.efficiency_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.adaptation_cycles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lifestyle_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY workout_sessions_owner ON public.workout_sessions FOR ALL USING (user_id = auth.uid());
CREATE POLICY efficiency_snapshots_owner ON public.efficiency_snapshots FOR ALL USING (user_id = auth.uid());
CREATE POLICY adaptation_cycles_owner ON public.adaptation_cycles FOR ALL USING (user_id = auth.uid());
CREATE POLICY lifestyle_events_owner ON public.lifestyle_events FOR ALL USING (user_id = auth.uid());
