-- =============================================================================
-- Seed: supplements_catalog
-- Purpose: Initial reference data for MVP fuzzy matching and catalog display.
-- Run after migrations. Safe to re-run (INSERT ... ON CONFLICT DO NOTHING).
-- Source: NIH Office of Dietary Supplements (https://ods.od.nih.gov)
-- =============================================================================

INSERT INTO public.supplements_catalog (id, name, aliases, category, unit, reference_url)
VALUES
    ('00000000-0001-0000-0000-000000000000', 'Vitamin A',    ARRAY['retinol', 'beta-carotene', 'retinyl palmitate'], 'vitamin',     'IU',  'https://ods.od.nih.gov/factsheets/VitaminA-HealthProfessional/'),
    ('00000000-0002-0000-0000-000000000000', 'Vitamin C',    ARRAY['ascorbic acid', 'l-ascorbic acid', 'sodium ascorbate'], 'vitamin', 'mg', 'https://ods.od.nih.gov/factsheets/VitaminC-HealthProfessional/'),
    ('00000000-0003-0000-0000-000000000000', 'Vitamin D3',   ARRAY['cholecalciferol', 'vitamin d', 'calciferol'], 'vitamin',        'IU',  'https://ods.od.nih.gov/factsheets/VitaminD-HealthProfessional/'),
    ('00000000-0004-0000-0000-000000000000', 'Vitamin E',    ARRAY['alpha-tocopherol', 'd-alpha-tocopherol', 'dl-alpha-tocopherol'], 'vitamin', 'IU', 'https://ods.od.nih.gov/factsheets/VitaminE-HealthProfessional/'),
    ('00000000-0005-0000-0000-000000000000', 'Vitamin K2',   ARRAY['menaquinone', 'mk-7', 'mk-4'], 'vitamin',                       'mcg', 'https://ods.od.nih.gov/factsheets/VitaminK-HealthProfessional/'),
    ('00000000-0006-0000-0000-000000000000', 'Vitamin B1',   ARRAY['thiamine', 'thiamin mononitrate', 'thiamin hcl'], 'vitamin',    'mg',  'https://ods.od.nih.gov/factsheets/Thiamin-HealthProfessional/'),
    ('00000000-0007-0000-0000-000000000000', 'Vitamin B2',   ARRAY['riboflavin'], 'vitamin',                                        'mg',  'https://ods.od.nih.gov/factsheets/Riboflavin-HealthProfessional/'),
    ('00000000-0008-0000-0000-000000000000', 'Vitamin B3',   ARRAY['niacin', 'niacinamide', 'nicotinic acid', 'nicotinamide'], 'vitamin', 'mg', 'https://ods.od.nih.gov/factsheets/Niacin-HealthProfessional/'),
    ('00000000-0009-0000-0000-000000000000', 'Vitamin B6',   ARRAY['pyridoxine', 'pyridoxal 5-phosphate', 'p5p'], 'vitamin',        'mg',  'https://ods.od.nih.gov/factsheets/VitaminB6-HealthProfessional/'),
    ('00000000-0010-0000-0000-000000000000', 'Vitamin B12',  ARRAY['cobalamin', 'cyanocobalamin', 'methylcobalamin'], 'vitamin',    'mcg', 'https://ods.od.nih.gov/factsheets/VitaminB12-HealthProfessional/'),
    ('00000000-0011-0000-0000-000000000000', 'Folate',       ARRAY['folic acid', 'vitamin b9', 'methylfolate', '5-mthf'], 'vitamin', 'mcg', 'https://ods.od.nih.gov/factsheets/Folate-HealthProfessional/'),
    ('00000000-0012-0000-0000-000000000000', 'Biotin',       ARRAY['vitamin b7', 'vitamin h'], 'vitamin',                           'mcg', 'https://ods.od.nih.gov/factsheets/Biotin-HealthProfessional/'),
    ('00000000-0013-0000-0000-000000000000', 'Calcium',      ARRAY['calcium carbonate', 'calcium citrate', 'calcium gluconate'], 'mineral', 'mg', 'https://ods.od.nih.gov/factsheets/Calcium-HealthProfessional/'),
    ('00000000-0014-0000-0000-000000000000', 'Magnesium',    ARRAY['magnesium glycinate', 'magnesium citrate', 'magnesium oxide', 'magnesium malate'], 'mineral', 'mg', 'https://ods.od.nih.gov/factsheets/Magnesium-HealthProfessional/'),
    ('00000000-0015-0000-0000-000000000000', 'Iron',         ARRAY['ferrous sulfate', 'ferrous gluconate', 'ferric iron'], 'mineral', 'mg', 'https://ods.od.nih.gov/factsheets/Iron-HealthProfessional/'),
    ('00000000-0016-0000-0000-000000000000', 'Zinc',         ARRAY['zinc gluconate', 'zinc picolinate', 'zinc sulfate', 'zinc acetate'], 'mineral', 'mg', 'https://ods.od.nih.gov/factsheets/Zinc-HealthProfessional/'),
    ('00000000-0017-0000-0000-000000000000', 'Selenium',     ARRAY['selenomethionine', 'sodium selenate'], 'mineral',               'mcg', 'https://ods.od.nih.gov/factsheets/Selenium-HealthProfessional/'),
    ('00000000-0018-0000-0000-000000000000', 'Iodine',       ARRAY['potassium iodide', 'sodium iodide'], 'mineral',                 'mcg', 'https://ods.od.nih.gov/factsheets/Iodine-HealthProfessional/'),
    ('00000000-0019-0000-0000-000000000000', 'Potassium',    ARRAY['potassium chloride', 'potassium citrate'], 'mineral',           'mg',  'https://ods.od.nih.gov/factsheets/Potassium-HealthProfessional/'),
    ('00000000-0020-0000-0000-000000000000', 'Omega-3',      ARRAY['fish oil', 'epa', 'dha', 'epa/dha', 'docosahexaenoic acid', 'eicosapentaenoic acid'], 'fatty_acid', 'mg', 'https://ods.od.nih.gov/factsheets/Omega3FattyAcids-HealthProfessional/'),
    ('00000000-0021-0000-0000-000000000000', 'Coenzyme Q10', ARRAY['coq10', 'ubiquinol', 'ubiquinone'], 'other',                    'mg',  NULL),
    ('00000000-0022-0000-0000-000000000000', 'Melatonin',    ARRAY['n-acetyl-5-methoxytryptamine'], 'other',                        'mg',  NULL),
    ('00000000-0023-0000-0000-000000000000', 'Probiotics',   ARRAY['lactobacillus', 'bifidobacterium', 'cfus'], 'probiotic',        'other', NULL)
ON CONFLICT (id) DO NOTHING;
