-- Migration: add next_event_date and event_label to profiles
-- Allows users to register their next race/competition date so the
-- coaching layer can produce periodization-aware recommendations.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS next_event_date  DATE         NULL,
  ADD COLUMN IF NOT EXISTS event_label      TEXT         NULL
    CHECK (char_length(event_label) <= 100);

COMMENT ON COLUMN public.profiles.next_event_date IS
  'Date of the user''s next target race or competition. '
  'NULL when no event is scheduled. Used by the coaching layer '
  'for periodization-aware recovery and supplement recommendations.';

COMMENT ON COLUMN public.profiles.event_label IS
  'Short user-provided label for the event (e.g. "서울 마라톤", "철인3종"). '
  'Display-only — not used for analysis. Max 100 chars.';
