"""One-shot script to generate per-source rules JSON (NIH, CNS, MHLW) from the
KDCA template. Run once; the resulting *.json files are committed to the repo.

Run from project root:
    python scripts/gen_rules_sources.py
"""
import json
from pathlib import Path

RULES_DIR = Path("backend-api/app/analysis/rules")
KDCA_PATH = RULES_DIR / "1.0.0-kdca.json"

kdca = json.loads(KDCA_PATH.read_text(encoding="utf-8"))
kdca_nutrients = {n["canonical_key"]: n for n in kdca["nutrients"]}


def make_nutrient(template, ref_per_stage, ul_per_stage,
                  ref_default=None, ul_default=None):
    n = json.loads(json.dumps(template))
    n["reference_intake"] = {
        "value": ref_default if ref_default is not None else ref_per_stage["adult"],
        "per_life_stage": ref_per_stage,
    }
    n["upper_limit"] = {
        "value": ul_default if ul_default is not None else ul_per_stage["adult"],
        "per_life_stage": ul_per_stage,
    }
    return n


# -----------------------------------------------------------------------------
# NIH (US) -- IOM DRI 2010 + ODS factsheets
# -----------------------------------------------------------------------------
nih_nutrients = [
    make_nutrient(kdca_nutrients["vitamin_d"],
        ref_per_stage={"child": 600, "teen": 600, "adult": 600, "senior": 800, "pregnant": 600, "lactating": 600},
        ul_per_stage={"child": 3000, "teen": 4000, "adult": 4000, "senior": 4000, "pregnant": 4000, "lactating": 4000},
    ),
    make_nutrient(kdca_nutrients["vitamin_c"],
        ref_per_stage={"child": 25, "teen": 70, "adult": 80, "senior": 80, "pregnant": 85, "lactating": 120},
        ul_per_stage={"child": 650, "teen": 1800, "adult": 2000, "senior": 2000, "pregnant": 2000, "lactating": 2000},
    ),
    make_nutrient(kdca_nutrients["magnesium"],
        ref_per_stage={"child": 100, "teen": 380, "adult": 370, "senior": 370, "pregnant": 360, "lactating": 320},
        ul_per_stage={"child": 110, "teen": 350, "adult": 350, "senior": 350, "pregnant": 350, "lactating": 350},
    ),
    make_nutrient(kdca_nutrients["omega_3"],
        ref_per_stage={"child": 700, "teen": 1300, "adult": 1400, "senior": 1400, "pregnant": 1400, "lactating": 1300},
        ul_per_stage={"child": None, "teen": None, "adult": None, "senior": None, "pregnant": None, "lactating": None},
        ul_default=None,
    ),
    make_nutrient(kdca_nutrients["zinc"],
        ref_per_stage={"child": 4, "teen": 10, "adult": 9, "senior": 9, "pregnant": 11, "lactating": 12},
        ul_per_stage={"child": 12, "teen": 34, "adult": 40, "senior": 40, "pregnant": 40, "lactating": 40},
    ),
    make_nutrient(kdca_nutrients["calcium"],
        ref_per_stage={"child": 850, "teen": 1300, "adult": 1000, "senior": 1200, "pregnant": 1000, "lactating": 1000},
        ul_per_stage={"child": 2500, "teen": 3000, "adult": 2500, "senior": 2000, "pregnant": 2500, "lactating": 2500},
    ),
    make_nutrient(kdca_nutrients["vitamin_b12"],
        ref_per_stage={"child": 1.0, "teen": 2.4, "adult": 2.4, "senior": 2.4, "pregnant": 2.6, "lactating": 2.8},
        ul_per_stage={"child": None, "teen": None, "adult": None, "senior": None, "pregnant": None, "lactating": None},
        ul_default=None,
    ),
    make_nutrient(kdca_nutrients["iron"],
        ref_per_stage={"child": 8, "teen": 13, "adult": 13, "senior": 8, "pregnant": 27, "lactating": 10},
        ul_per_stage={"child": 40, "teen": 45, "adult": 45, "senior": 45, "pregnant": 45, "lactating": 45},
    ),
]

nih = {
    "_meta": {
        "rules_version": "1.0.0",
        "source": "nih",
        "status": "provisional_bootstrap",
        "data_source": "US NIH Office of Dietary Supplements + IOM Dietary Reference Intakes (2010, latest factsheet revisions). https://ods.od.nih.gov/factsheets/",
        "default_life_stage": "adult",
        "life_stages": kdca["_meta"]["life_stages"],
        "notes": "Adult RDA = midpoint of male/female where they differ. Omega-3 reference is AI for ALA (no formal EPA+DHA RDA). UL of null means no established upper limit. Awaiting B005 formal review.",
    },
    "nutrients": nih_nutrients,
}
(RULES_DIR / "1.0.0-nih.json").write_text(
    json.dumps(nih, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
)
print("nih file written")


# -----------------------------------------------------------------------------
# CNS (China) -- Chinese Nutrition Society DRIs 2023
# -----------------------------------------------------------------------------
cns_nutrients = [
    make_nutrient(kdca_nutrients["vitamin_d"],
        ref_per_stage={"child": 400, "teen": 400, "adult": 400, "senior": 600, "pregnant": 400, "lactating": 400},
        ul_per_stage={"child": 1200, "teen": 1600, "adult": 2000, "senior": 2000, "pregnant": 2000, "lactating": 2000},
    ),
    make_nutrient(kdca_nutrients["vitamin_c"],
        ref_per_stage={"child": 45, "teen": 95, "adult": 100, "senior": 100, "pregnant": 115, "lactating": 150},
        ul_per_stage={"child": 600, "teen": 1700, "adult": 2000, "senior": 2000, "pregnant": 2000, "lactating": 2000},
    ),
    make_nutrient(kdca_nutrients["magnesium"],
        ref_per_stage={"child": 100, "teen": 320, "adult": 330, "senior": 330, "pregnant": 370, "lactating": 330},
        ul_per_stage={"child": 350, "teen": 700, "adult": 700, "senior": 700, "pregnant": 700, "lactating": 700},
    ),
    make_nutrient(kdca_nutrients["omega_3"],
        ref_per_stage={"child": 500, "teen": 800, "adult": 1000, "senior": 1000, "pregnant": 1300, "lactating": 1100},
        ul_per_stage={"child": None, "teen": None, "adult": None, "senior": None, "pregnant": None, "lactating": None},
        ul_default=None,
    ),
    make_nutrient(kdca_nutrients["zinc"],
        ref_per_stage={"child": 5, "teen": 10, "adult": 10, "senior": 10, "pregnant": 11, "lactating": 12},
        ul_per_stage={"child": 15, "teen": 35, "adult": 40, "senior": 40, "pregnant": 40, "lactating": 40},
    ),
    make_nutrient(kdca_nutrients["calcium"],
        ref_per_stage={"child": 700, "teen": 1000, "adult": 900, "senior": 1000, "pregnant": 1100, "lactating": 1000},
        ul_per_stage={"child": 2000, "teen": 2000, "adult": 2000, "senior": 2000, "pregnant": 2000, "lactating": 2000},
    ),
    make_nutrient(kdca_nutrients["vitamin_b12"],
        ref_per_stage={"child": 1.0, "teen": 2.4, "adult": 2.4, "senior": 2.4, "pregnant": 2.9, "lactating": 3.2},
        ul_per_stage={"child": None, "teen": None, "adult": None, "senior": None, "pregnant": None, "lactating": None},
        ul_default=None,
    ),
    make_nutrient(kdca_nutrients["iron"],
        ref_per_stage={"child": 10, "teen": 16, "adult": 16, "senior": 12, "pregnant": 27, "lactating": 24},
        ul_per_stage={"child": 25, "teen": 40, "adult": 42, "senior": 42, "pregnant": 42, "lactating": 42},
    ),
]

cns = {
    "_meta": {
        "rules_version": "1.0.0",
        "source": "cns",
        "status": "provisional_bootstrap",
        "data_source": "Chinese Nutrition Society DRIs 2023. Adult RDA = midpoint of male/female where they differ.",
        "default_life_stage": "adult",
        "life_stages": kdca["_meta"]["life_stages"],
        "notes": "Magnesium UL covers food + supplements per CNS DRIs (higher than KDCA's supplement-only UL). UL of null means no established upper limit. Awaiting B005 formal review.",
    },
    "nutrients": cns_nutrients,
}
(RULES_DIR / "1.0.0-cns.json").write_text(
    json.dumps(cns, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
)
print("cns file written")


# -----------------------------------------------------------------------------
# MHLW (Japan) -- Dietary Reference Intakes for Japanese 2025
# -----------------------------------------------------------------------------
mhlw_nutrients = [
    make_nutrient(kdca_nutrients["vitamin_d"],
        ref_per_stage={"child": 280, "teen": 380, "adult": 340, "senior": 340, "pregnant": 340, "lactating": 340},
        ul_per_stage={"child": 1500, "teen": 3500, "adult": 4000, "senior": 4000, "pregnant": 4000, "lactating": 4000},
    ),
    make_nutrient(kdca_nutrients["vitamin_c"],
        ref_per_stage={"child": 45, "teen": 100, "adult": 100, "senior": 100, "pregnant": 110, "lactating": 145},
        ul_per_stage={"child": None, "teen": None, "adult": None, "senior": None, "pregnant": None, "lactating": None},
        ul_default=None,
    ),
    make_nutrient(kdca_nutrients["magnesium"],
        ref_per_stage={"child": 100, "teen": 335, "adult": 305, "senior": 305, "pregnant": 345, "lactating": 305},
        ul_per_stage={"child": 350, "teen": 350, "adult": 350, "senior": 350, "pregnant": 350, "lactating": 350},
    ),
    make_nutrient(kdca_nutrients["omega_3"],
        ref_per_stage={"child": 1000, "teen": 1700, "adult": 1800, "senior": 1800, "pregnant": 1800, "lactating": 1800},
        ul_per_stage={"child": None, "teen": None, "adult": None, "senior": None, "pregnant": None, "lactating": None},
        ul_default=None,
    ),
    make_nutrient(kdca_nutrients["zinc"],
        ref_per_stage={"child": 4, "teen": 10, "adult": 10, "senior": 10, "pregnant": 12, "lactating": 14},
        ul_per_stage={"child": 20, "teen": 40, "adult": 40, "senior": 40, "pregnant": 40, "lactating": 40},
    ),
    make_nutrient(kdca_nutrients["calcium"],
        ref_per_stage={"child": 550, "teen": 900, "adult": 700, "senior": 700, "pregnant": 800, "lactating": 800},
        ul_per_stage={"child": 2500, "teen": 2500, "adult": 2500, "senior": 2500, "pregnant": 2500, "lactating": 2500},
    ),
    make_nutrient(kdca_nutrients["vitamin_b12"],
        ref_per_stage={"child": 1.1, "teen": 2.4, "adult": 2.4, "senior": 2.4, "pregnant": 2.8, "lactating": 3.2},
        ul_per_stage={"child": None, "teen": None, "adult": None, "senior": None, "pregnant": None, "lactating": None},
        ul_default=None,
    ),
    make_nutrient(kdca_nutrients["iron"],
        ref_per_stage={"child": 5, "teen": 10, "adult": 9, "senior": 7, "pregnant": 16, "lactating": 11},
        ul_per_stage={"child": 25, "teen": 40, "adult": 45, "senior": 45, "pregnant": 45, "lactating": 45},
    ),
]

mhlw = {
    "_meta": {
        "rules_version": "1.0.0",
        "source": "mhlw",
        "status": "provisional_bootstrap",
        "data_source": "Dietary Reference Intakes for Japanese 2025 -- Ministry of Health, Labour and Welfare, Japan. https://www.mhlw.go.jp/",
        "default_life_stage": "adult",
        "life_stages": kdca["_meta"]["life_stages"],
        "notes": "Vitamin D values are AI (Adequate Intake), not RDA. Adult RDA = midpoint of male/female where they differ. MHLW does not set ULs for water-soluble vitamins (C, B12) or for omega-3. Awaiting B005 formal review.",
    },
    "nutrients": mhlw_nutrients,
}
(RULES_DIR / "1.0.0-mhlw.json").write_text(
    json.dumps(mhlw, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
)
print("mhlw file written")

print("\nAll files:")
for p in sorted(RULES_DIR.iterdir()):
    print(f"  {p.name}")
