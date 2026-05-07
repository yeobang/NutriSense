-- =============================================================================
-- Migration: 20260504000200_evidence_review_schema
-- Purpose  : Evidence + safety stream introduced by the 2026-05-04 product
--            direction pivot. Adds the curated Evidence Library, the
--            pharmacist / expert reviewer registry, the review queue, and
--            the immutable audit log of review state transitions.
-- Author   : Claude Code
-- Date     : 2026-05-04
--
-- Context (see docs/product/evidence-library.md and pharmacist-review.md):
--   - AI Condition Assistant grounds explanations in REVIEWED evidence cards.
--     Cards with review_status != 'reviewed' are NEVER cited in user-facing output.
--   - Reviewers are humans with active credentials. Author cannot be reviewer.
--   - State transitions are append-only in expert_review_audit; no row mutation.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- REVIEWERS
-- Registry of qualified human reviewers. Service-role-only writes; not
-- exposed to authenticated users (no row-level read policy below — service_role
-- bypasses RLS).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.reviewers (
    id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    name            TEXT        NOT NULL,
    -- 'pharmacist' | 'clinical_nutritionist' | 'physician' | 'regulatory_affairs'
    credential_type TEXT        NOT NULL
                        CHECK (credential_type IN
                            ('pharmacist', 'clinical_nutritionist', 'physician', 'regulatory_affairs')),
    -- 'kr' | 'us' | 'jp' | 'cn' | 'eu' | 'global'
    jurisdiction    TEXT        NOT NULL DEFAULT 'kr',
    -- Reviewer can be deactivated; old approvals remain valid until next re-review.
    active          BOOLEAN     NOT NULL DEFAULT TRUE,
    -- Optional contact / notes — never user-visible.
    contact         TEXT,
    notes           TEXT,

    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.reviewers ENABLE ROW LEVEL SECURITY;
-- No SELECT/INSERT/UPDATE/DELETE policy for authenticated → service_role only.

COMMENT ON TABLE public.reviewers IS
    'Pharmacist / clinical nutritionist / physician / regulatory-affairs reviewer registry. '
    'Service-role-only. Author of any artifact must NOT be the same id as the reviewer.';

-- ---------------------------------------------------------------------------
-- EVIDENCE_CARDS
-- Curated cards that ground AI Condition Assistant claims. Authored once,
-- versioned, gated by review_status before retrieval.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.evidence_cards (
    id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),

    -- Topic from the taxonomy in evidence-library.md (snake_case).
    topic           TEXT        NOT NULL,
    -- Wearable signal codes and/or supplement canonical IDs the card relates to.
    -- Shape: ["hrv_sdnn_ms", "<canonical_ingredient_id>"]
    related_metrics JSONB       NOT NULL DEFAULT '[]'::jsonb,
    -- Optional: matcher hint for retrieval. Shape per evidence-library.md.
    trigger_condition JSONB     NOT NULL DEFAULT '{}'::jsonb,

    -- Single-sentence claim — conservative, uncertainty-aware.
    claim           TEXT        NOT NULL,
    -- Ordered list of recommended_response codes. e.g. ["review_sleep", ...]
    recommended_response JSONB  NOT NULL DEFAULT '[]'::jsonb,
    -- Optional supplement-context note.
    supplement_note TEXT,

    -- 'low' | 'moderate' | 'high' | 'consensus_guideline'
    evidence_level  TEXT        NOT NULL DEFAULT 'low'
                        CHECK (evidence_level IN ('low', 'moderate', 'high', 'consensus_guideline')),

    -- 'peer_reviewed_paper' | 'meta_analysis' | 'clinical_guideline' |
    -- 'regulatory_authority' | 'expert_summary' | 'internal_curation'
    source_type     TEXT        NOT NULL
                        CHECK (source_type IN
                            ('peer_reviewed_paper', 'meta_analysis', 'clinical_guideline',
                             'regulatory_authority', 'expert_summary', 'internal_curation')),
    -- Shape: [{"label":"...","url":"...","accessed_at":"YYYY-MM-DD"}, ...]
    source_references JSONB     NOT NULL DEFAULT '[]'::jsonb,

    -- 'draft' | 'needs_review' | 'reviewed' | 'rejected' | 'deprecated'
    review_status   TEXT        NOT NULL DEFAULT 'draft'
                        CHECK (review_status IN ('draft', 'needs_review', 'reviewed', 'rejected', 'deprecated')),
    reviewed_by     UUID        REFERENCES public.reviewers(id),
    last_reviewed_at TIMESTAMPTZ,

    -- Versioning
    version         INTEGER     NOT NULL DEFAULT 1,
    deprecation_replaces UUID   REFERENCES public.evidence_cards(id),
    deprecation_reason TEXT,

    -- Authoring
    authored_by     UUID,       -- Optional: reviewer id when author was a reviewer
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_evidence_cards_topic
    ON public.evidence_cards (topic);
CREATE INDEX IF NOT EXISTS idx_evidence_cards_review_status
    ON public.evidence_cards (review_status);

ALTER TABLE public.evidence_cards ENABLE ROW LEVEL SECURITY;

-- Authenticated users may read ONLY 'reviewed' cards. Other states are
-- internal-only (service_role bypasses RLS for review tooling).
CREATE POLICY "evidence_cards_select_reviewed"
    ON public.evidence_cards
    FOR SELECT TO authenticated
    USING (review_status = 'reviewed');

-- Author cannot also be reviewer (enforced at trigger level).
CREATE OR REPLACE FUNCTION public.evidence_cards_reject_self_review()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.authored_by IS NOT NULL
       AND NEW.reviewed_by IS NOT NULL
       AND NEW.authored_by = NEW.reviewed_by THEN
        RAISE EXCEPTION 'evidence_cards: authored_by and reviewed_by must be distinct (self-review prohibited)';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_evidence_cards_reject_self_review ON public.evidence_cards;
CREATE TRIGGER trg_evidence_cards_reject_self_review
    BEFORE INSERT OR UPDATE ON public.evidence_cards
    FOR EACH ROW EXECUTE FUNCTION public.evidence_cards_reject_self_review();

DROP TRIGGER IF EXISTS trg_evidence_cards_updated_at ON public.evidence_cards;
CREATE TRIGGER trg_evidence_cards_updated_at
    BEFORE UPDATE ON public.evidence_cards
    FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

COMMENT ON TABLE public.evidence_cards IS
    'Curated evidence cards used by the AI Condition Assistant. '
    'Authenticated users see only review_status = ''reviewed''.';

-- ---------------------------------------------------------------------------
-- EXPERT_REVIEW_QUEUE
-- Items currently in 'needs_review' state. Materialized view-ish but as a
-- table so reviewers can see priority, claim assignment, ETA, etc.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.expert_review_queue (
    id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    -- 'evidence_card' | 'safety_copy_template' | 'supplement_caution_rule' | 'medication_caution_string' | 'reference_value'
    artifact_type   TEXT        NOT NULL
                        CHECK (artifact_type IN
                            ('evidence_card', 'safety_copy_template', 'supplement_caution_rule',
                             'medication_caution_string', 'reference_value')),
    artifact_id     UUID        NOT NULL,

    -- Lower number = higher priority. Default 100.
    priority        INTEGER     NOT NULL DEFAULT 100,
    -- Optional reviewer claim — once a reviewer takes the item, set this to
    -- prevent double-review.
    claimed_by      UUID        REFERENCES public.reviewers(id),
    claimed_at      TIMESTAMPTZ,

    submitted_by    UUID,       -- author id (could be a reviewer or a system user)
    submitted_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (artifact_type, artifact_id)
);

CREATE INDEX IF NOT EXISTS idx_expert_review_queue_priority
    ON public.expert_review_queue (priority, submitted_at);

ALTER TABLE public.expert_review_queue ENABLE ROW LEVEL SECURITY;
-- No authenticated policy → service-role + reviewer tooling only.

COMMENT ON TABLE public.expert_review_queue IS
    'Items currently awaiting human review. Service-role + reviewer-tooling only.';

-- ---------------------------------------------------------------------------
-- EXPERT_REVIEW_AUDIT
-- Append-only history of every state transition. Never UPDATE; only INSERT.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.expert_review_audit (
    id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    artifact_type   TEXT        NOT NULL,
    artifact_id     UUID        NOT NULL,

    from_state      TEXT        NOT NULL,
    to_state        TEXT        NOT NULL,
    reviewer_id     UUID        REFERENCES public.reviewers(id),
    -- Rejection reason code (NULL on approve / non-reject transitions).
    reason_code     TEXT,
    -- Free-form notes from reviewer.
    notes           TEXT,

    at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_expert_review_audit_artifact
    ON public.expert_review_audit (artifact_type, artifact_id, at DESC);

ALTER TABLE public.expert_review_audit ENABLE ROW LEVEL SECURITY;
-- No authenticated policy → service-role only.

-- Block UPDATE / DELETE on the audit table — append-only.
CREATE OR REPLACE FUNCTION public.expert_review_audit_block_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'expert_review_audit is append-only (UPDATE / DELETE prohibited)';
END;
$$;

DROP TRIGGER IF EXISTS trg_expert_review_audit_no_update ON public.expert_review_audit;
CREATE TRIGGER trg_expert_review_audit_no_update
    BEFORE UPDATE OR DELETE ON public.expert_review_audit
    FOR EACH ROW EXECUTE FUNCTION public.expert_review_audit_block_mutation();

COMMENT ON TABLE public.expert_review_audit IS
    'Append-only audit log of evidence-card / safety-copy review state transitions. '
    'UPDATE and DELETE are rejected by trigger.';
