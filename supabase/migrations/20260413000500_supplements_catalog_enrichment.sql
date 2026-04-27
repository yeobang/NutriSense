-- =============================================================================
-- Migration: 20260413000500_supplements_catalog_enrichment
-- Purpose  : Add category-specific metadata to supplements_catalog and seed
--            the 8 core nutrients from the analysis rules/1.0.0.json.
-- Author   : Team
-- Date     : 2026-04-13
--
-- New columns:
--   duplicate_group  — canonical group key for duplicate detection
--                      (matches rules/1.0.0.json nutrient.duplicate_group)
--   timing_key       — locale key for intake timing guidance
--   tags             — searchable keyword tags for catalog browse/filter
--
-- Seed data:
--   Inserts the 8 nutrients defined in rules/1.0.0.json as the bootstrap
--   catalog. These IDs are UUIDs so that normalization.py CATALOG_FIXTURE
--   can be replaced with DB lookups using these stable IDs.
--
-- NOTE: analysis threshold values (RDA, UL) remain in rules JSON files and
--       are NOT duplicated here. The catalog is for identity/matching only.
-- =============================================================================

ALTER TABLE public.supplements_catalog
    ADD COLUMN IF NOT EXISTS duplicate_group TEXT;

ALTER TABLE public.supplements_catalog
    ADD COLUMN IF NOT EXISTS timing_key TEXT;

ALTER TABLE public.supplements_catalog
    ADD COLUMN IF NOT EXISTS tags TEXT[] DEFAULT '{}';

COMMENT ON COLUMN public.supplements_catalog.duplicate_group IS
    'Canonical group key used by the analysis engine to detect duplicate nutrients. '
    'Matches the duplicate_group field in backend-api/app/analysis/rules/*.json. '
    'Entries with the same group appearing in multiple supplement_logs are flagged.';
COMMENT ON COLUMN public.supplements_catalog.timing_key IS
    'Locale key for intake timing guidance (e.g. timing.with_food). '
    'Mirrors the timing_key field in the rules JSON; stored here for catalog browse use.';
COMMENT ON COLUMN public.supplements_catalog.tags IS
    'Searchable keyword tags for catalog filtering (e.g. fat-soluble, antioxidant).';


-- Full-text search index on name + aliases for catalog search
CREATE INDEX IF NOT EXISTS idx_supplements_catalog_search
    ON public.supplements_catalog
    USING GIN (to_tsvector('english', name || ' ' || array_to_string(aliases, ' ')));

CREATE INDEX IF NOT EXISTS idx_supplements_catalog_category
    ON public.supplements_catalog (category)
    WHERE category IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_supplements_catalog_duplicate_group
    ON public.supplements_catalog (duplicate_group)
    WHERE duplicate_group IS NOT NULL;


-- ---------------------------------------------------------------------------
-- Seed: 8 core nutrients (matches analysis/rules/1.0.0.json)
--
-- Using deterministic UUIDs based on the canonical_key so that the
-- normalization.py fixture can be replaced with these stable IDs.
-- UUID v5 namespace not available in SQL directly; we use fixed values.
-- ---------------------------------------------------------------------------
INSERT INTO public.supplements_catalog
    (id, name, aliases, category, unit, reference_url, duplicate_group, timing_key, tags)
VALUES
    (
        '00000001-0000-0000-0000-000000000001',
        'Vitamin D',
        ARRAY['vitamin d3', 'vitamin d2', 'cholecalciferol', 'ergocalciferol', '비타민 d', '비타민d'],
        'vitamin',
        'IU',
        'https://ods.od.nih.gov/factsheets/VitaminD-HealthProfessional/',
        'vitamin_d',
        'timing.with_largest_meal',
        ARRAY['fat-soluble', 'bone-health', 'immune-support', 'sunlight']
    ),
    (
        '00000001-0000-0000-0000-000000000002',
        'Vitamin C',
        ARRAY['ascorbic acid', 'ascorbate', '비타민 c', '비타민c', 'l-ascorbic acid'],
        'vitamin',
        'mg',
        'https://ods.od.nih.gov/factsheets/VitaminC-HealthProfessional/',
        'vitamin_c',
        'timing.with_food_or_water',
        ARRAY['water-soluble', 'antioxidant', 'immune-support', 'collagen']
    ),
    (
        '00000001-0000-0000-0000-000000000003',
        'Magnesium',
        ARRAY['magnesium glycinate', 'magnesium citrate', 'magnesium oxide', '마그네슘'],
        'mineral',
        'mg',
        'https://ods.od.nih.gov/factsheets/Magnesium-HealthProfessional/',
        'magnesium',
        'timing.evening_before_bed',
        ARRAY['mineral', 'sleep', 'muscle-recovery', 'bone-health']
    ),
    (
        '00000001-0000-0000-0000-000000000004',
        'Omega-3',
        ARRAY['fish oil', 'epa', 'dha', 'epa/dha', 'omega 3', '오메가3', '오메가-3', 'fish oil omega'],
        'fatty_acid',
        'mg',
        'https://ods.od.nih.gov/factsheets/Omega3FattyAcids-HealthProfessional/',
        'omega_3',
        'timing.with_fat_containing_meal',
        ARRAY['fatty-acid', 'cardiovascular', 'brain', 'anti-inflammatory']
    ),
    (
        '00000001-0000-0000-0000-000000000005',
        'Zinc',
        ARRAY['zinc gluconate', 'zinc picolinate', 'zinc citrate', '아연'],
        'mineral',
        'mg',
        'https://ods.od.nih.gov/factsheets/Zinc-HealthProfessional/',
        'zinc',
        'timing.with_food',
        ARRAY['mineral', 'immune-support', 'wound-healing', 'testosterone']
    ),
    (
        '00000001-0000-0000-0000-000000000006',
        'Calcium',
        ARRAY['calcium carbonate', 'calcium citrate', '칼슘'],
        'mineral',
        'mg',
        'https://ods.od.nih.gov/factsheets/Calcium-HealthProfessional/',
        'calcium',
        'timing.split_doses_with_meals',
        ARRAY['mineral', 'bone-health', 'muscle-function', 'dental']
    ),
    (
        '00000001-0000-0000-0000-000000000007',
        'Vitamin B12',
        ARRAY['cobalamin', 'methylcobalamin', 'cyanocobalamin', '비타민 b12', '비타민b12'],
        'vitamin',
        'mcg',
        'https://ods.od.nih.gov/factsheets/VitaminB12-HealthProfessional/',
        'vitamin_b12',
        'timing.morning_with_food',
        ARRAY['water-soluble', 'energy', 'nerve-function', 'vegan-concern']
    ),
    (
        '00000001-0000-0000-0000-000000000008',
        'Iron',
        ARRAY['ferrous sulfate', 'ferrous gluconate', 'ferric', '철분', '철'],
        'mineral',
        'mg',
        'https://ods.od.nih.gov/factsheets/Iron-HealthProfessional/',
        'iron',
        'timing.between_meals_for_absorption',
        ARRAY['mineral', 'energy', 'anemia', 'pregnancy-critical']
    )
ON CONFLICT (id) DO NOTHING;
