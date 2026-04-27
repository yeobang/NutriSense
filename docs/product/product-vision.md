# NUTRISENSE Product Vision

## One-line definition

NUTRISENSE is a mobile-first AI supplement and label assistant that helps users photograph supplement or medicine labels in multiple languages, understand what they contain, compare them against their existing intake and health profile, and receive practical safety-oriented guidance.

**Tagline: Know what to take. Know what to skip.**

---

## Core Product Philosophy

The primary value is **practical understanding and safety checking**, not generic recommendation.

Before telling a user what to add or remove, first make the label understandable.

### The product prioritizes

1. Photo capture → ingredient extraction → standardization → comparison → AI guidance
2. Multilingual label comprehension (Korean, English, Japanese, Chinese)
3. Safety orientation over recommendation
4. Practical next steps over opaque scores
5. Explainable output over algorithmic black boxes

### The four-step value loop

```
Scan → Understand → Compare → Act
```

- **Scan**: photograph the product front (identify product), then photograph the ingredient panel (OCR extraction). Capture recent state (fatigue, sleep, stress) before scanning.
- **Understand**: extract ingredients via OCR, translate names, standardize units across four languages
- **Compare**: check against current stack for overlap, excess, and caution, using the user's health profile (conditions, medications, allergies, pregnancy status)
- **Act**: receive AI-assisted explanation and practical next steps, grounded in the analysis result and the user's recent state

---

## What this product is

- A photo-first supplement label interpreter (Korean, English, Japanese, Chinese)
- A multilingual ingredient standardization tool
- A stack overlap, excess, and caution detector
- An AI assistant that explains labels and suggests practical action using user profile, current stack, conditions, medications, and recent state
- A supplement stack log that grows more accurate over time

---

## What this product is NOT

- Not a supplement shopping marketplace
- Not a supplement subscription service
- Not a general wellness super-app
- Not a calorie tracker or fitness tracker
- Not an e-commerce catalog
- Not a diagnosis tool
- Not a treatment decision tool
- Not a replacement for doctors or pharmacists
- Not a product that claims medical certainty
- Not a social or community platform

The app can:
- Explain
- Flag
- Warn
- Summarize
- Suggest review
- Suggest discussing with a professional
- Suggest possible adjustments based on current context

The app cannot diagnose, prescribe, or guarantee health outcomes.

---

## Primary User Scenarios

- User finds a supplement abroad and wants to know what is inside
- User buys a supplement in Korean, Japanese, or Chinese and wants to understand it
- User already takes several supplements and wants to know whether a new one overlaps
- User feels tired, stressed, or low-energy and wants AI guidance based on their current intake and health context
- User takes medications and wants an extra caution layer before adding a new supplement
- User wants to understand a label quickly without researching each ingredient manually

---

## Primary Target Users

- People who already take multiple supplements and want stack clarity
- Travelers or international buyers dealing with non-native language labels
- Users mixing domestic and foreign supplements
- Users taking medications who want a caution layer
- Busy users who want "photo → understanding → action" instead of research

---

## Core Output Model

Every result screen must answer these questions in order:

### 1. What is this?
Translated and standardized label summary. Make the label legible regardless of the original language.

### 2. What matters?
Highlight key ingredients, quantities, and categories.

### 3. Does it overlap?
Compare the scanned product against the user's current supplement stack. Surface duplicate ingredients, combined excess quantities, and close overlaps.

### 4. Should I be cautious?
Flag excess risk (quantity above safe threshold), condition-relevant cautions, and medication interaction hints.

### 5. What next?
AI-assisted practical suggestion: review with a professional, consider reducing dose, note timing, or save to stack.

---

## MVP Scope

### MVP objective

Allow a user to photograph a supplement label in one of four supported languages, extract and standardize key nutrients and ingredients, compare the result against the user's current profile and supplement stack, and provide a concise AI-assisted explanation with caution flags and simple next steps.

### Supported languages for MVP

- Korean (한국어)
- English
- Japanese (日本語)
- Chinese (中文, Simplified and Traditional best-effort)

MVP does not expand to all global languages. Add languages post-MVP based on user demand.

### MVP input modes

The scan flow has two camera steps: first the product front for identification, then the ingredient panel for OCR.

1. **Front scan** — photograph the product front label to identify the product (match catalog or create new entry)
2. **Ingredient panel scan** — photograph the ingredient / nutrition facts panel for OCR extraction
3. **Photo upload from gallery** — upload existing photos for either scan step
4. **Manual correction** — user edits extracted ingredient rows on the OCR review screen
5. **Manual ingredient entry** — fallback if the user bypasses OCR entirely

### MVP core capabilities

**User profile**
- Age
- Sex
- Pregnancy / breastfeeding status (if applicable)
- Known conditions (user-disclosed, informational only)
- Medications (user-disclosed, informational only)
- Allergies

**Current stack**
- Saved supplement and product records
- Ingredient rows per product (canonical name, quantity, unit)

**OCR pipeline**
- Label image captured or uploaded
- OCR text extraction with language auto-detection
- Editable parsed ingredient list with confidence indicators
- Low-confidence results surface Edit / Retake / Pick-from-suggestions — never auto-save

**Ingredient standardization**
- Map multilingual ingredient names to internal canonical names
- Normalize units (mg, mcg, µg, IU → canonical form)
- Multilingual aliases table grows from real usage

**Comparison engine**
- Duplicate / overlap detection across current stack
- Excess quantity detection against reference thresholds
- Basic caution detection (conditions, medications, pregnancy)

**AI assistant**
- Explain what the extracted label contains
- Explain overlap or caution results in plain language
- Consider user profile, conditions, medications, recent state
- Provide practical, non-diagnostic next steps
- Concise, empathetic, explicit about uncertainty

**Recent state context**
- Fatigue
- Poor sleep
- Stress
- Low appetite
- Stomach discomfort
- Custom short text input

### MVP does NOT require

- A complete prebuilt product database
- Full medication interaction coverage
- All nutrients in existence
- Perfect OCR on all label formats
- Full doctor-grade evidence sources
- E-commerce or commerce integration
- Social or community features
- Advanced wearable integration
- Comprehensive multilingual medical ontology

---

## Data Strategy

We do NOT assume a complete prebuilt product database at launch.

**"Service first, database grows with usage."**

The system starts with:
- OCR extraction from user-uploaded labels
- User review and correction as the quality gate
- Structured storage of user-confirmed products and ingredients
- Gradual growth of an internal product database

We maintain:
- **Canonical ingredient table**: internal names, units, reference thresholds
- **Multilingual aliases table**: Korean, English, Japanese, Chinese names for each canonical ingredient
- **Unit normalization table**: conversion factors with explicit constants
- **User-confirmed product records**: curated from real scans over time

We do NOT:
- Copy or scrape competitor product databases
- Propose mass data imports from third-party supplement catalogs
- Claim comprehensive product coverage at launch

Product data comes from:
- Official supplement labels uploaded by users
- Official product pages where appropriate
- Internal curation by the team over time

---

## AI Assistant Role

The AI assistant is a **contextual decision-support assistant**, not a generic chatbot or medical advisor.

### Context the assistant receives

- User profile (age, sex, conditions, medications, allergies, pregnancy status)
- Current supplement stack (products + ingredient rows)
- Extracted ingredients from the scanned product
- Overlap / excess / caution results from the comparison engine
- Recent state the user reported (fatigue, poor sleep, stress, stomach discomfort)
- User's question or intent (optional)

### What the assistant does

- Summarizes what the label contains in plain language
- Clarifies overlap or caution results
- Explains why a flag matters in context
- Suggests practical next steps: review timing, consider reducing, consult a professional, safe to combine, etc.
- Highlights uncertainty when the evidence is limited

### Output style

- Concise: 3–6 sentences for a standard response
- Practical: grounded in actual product context, not generic advice
- Safety-oriented: prioritizes caution over optimism
- Action-guiding: ends with a clear suggested next step
- Empathetic but not overly casual
- Explicit about the limits of the system: "This is for informational reference. Please consult a pharmacist or doctor for medical decisions."

### What the assistant does NOT do

- Diagnose
- Prescribe medications or treatments
- Override the comparison engine's classification
- Claim medical certainty or guarantee outcomes

---

## Competitive Positioning

There are existing supplement analysis and health apps. Our opportunity is in a **narrower and more focused experience**.

Our differentiation is:
1. Photo-first label input — fastest path from product in hand to understanding
2. Multilingual label comprehension — real-world value for international supplements
3. Standardized ingredient interpretation — canonical comparison regardless of language
4. Context-aware AI assistant — uses profile, current stack, and recent state
5. Safety orientation — flags cautions rather than selling recommendations

We do not claim:
- No competitors
- First in the market
- Totally unique

We build a more focused, mobile-first, label-understanding and stack-safety assistant — not a broader platform that tries to compete on feature volume.

---

## UX Principles Summary

1. **Mobile-first.** The app is the product. Web is secondary or reference only.
2. **Photo-first.** Fastest path to value is capturing a label.
3. **Understand first, optimize second.** Make the label legible before suggesting changes.
4. **Low cognitive load.** No complex dashboards at MVP. Direct scan-to-result flow.
5. **Actionable output.** Every result screen must answer what to do next.
6. **Trustworthy, not clinical-heavy.** Intelligent and safe, not intimidating.
7. **Recent state matters.** The assistant accounts for how the user feels today.

---

## Release Quality Requirement

The UI must be release-ready:

- Polished layout on iOS and Android
- Loading, empty, and error states on all screens
- Animation consistency
- Korean UX tone (primary language)
- Medical-safe wording throughout
- OCR review screen: always render Edit, Retake, and Pick-from-suggestions affordances
- AI response screen: always show uncertainty disclaimer
