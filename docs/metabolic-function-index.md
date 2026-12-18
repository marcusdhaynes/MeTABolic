# MeTABolic Metabolic Function Index v2 — accessibility-first redesign

## Goal
A person should be able to use the assessment independently, including a college student with no car, money, gym access, wearable, lab results, scale or specialist knowledge. QuickRead is the default. Precision is an optional refinement of the same model; there is no third tier. No personal health information is embedded in source.

## QuickRead: one simple question at a time
Age; everyday movement; interruptions to sedentary time; everyday muscle engagement; sleep length and restfulness; food variety and adequate access to food; energy; ability to manage ordinary daily routines; optional waist-to-height comparison with non-stretch household cord. Skip any question. Never infer body fat from a photo, energy, body weight, clothing size or appetite. No mandatory medical tests. Age 18+ gets the adult wellness rubric; children/teens get age-appropriate discussion of routines, not body ratings or weight-loss advice. The 19-year-old scenario is explicitly tested.

## Rubric
Body composition and distribution 30; daily movement 15; muscle engagement 10; sleep and recovery 15; nourishment 15; energy 10; daily functioning 5. Scale weight contributes zero. These weights and custom point mappings are product choices rather than a clinically validated score. No disease-risk probability or medical diagnosis is produced. The assessment is self-report-based, designed to be useful without purchases.

Each answered subfactor contributes its actual weight. Available-information grade = sum of weighted observed points / observed weight × 100. A skipped part does not become zero or automatically healthy. A mathematical completion range uses unknown weights at 0 and 100. The separate everyday subtotal makes the information that can be assessed for free independently meaningful even if body measurements are unavailable. The waist measure is a rough central-fat proxy; NICE adult clinical reference applicability is limited to BMI below 35. Below-reference ratio is not rewarded. The RFM estimate is optional and informational for ages 20+; it is not counted as separate evidence when derived from waist. Reported measured body fat is displayed and may refine the composition score if a clinician's interpretation is already available, but is never required. No automatic energy restriction, dietary prescription, or body-fat loss goal.

## Precision
Same rubric, plus optional waist/height, body-fat measurements, movement minutes, sleep hours, strength days and imported canonical JSON. Other labs, RMR, heart rate, and visceral fat are displayed as optional context, not required and not secretly substituted for ordinary questions. Explicit import from existing MeTABolic plan details and seven complete sleep logs. Direct vendor wearable sync is not implemented. Export versioned JSON and optionally load a previous v2 export to compare like-for-like answered fields and source types; not a longitudinal clinical validation. Data is transient unless user chooses export.

## Evidence
CDC activity and sleep guidelines; WHO activity/sedentary guidelines; US dietary guidance; NICE waist-to-height guidance; adult RFM paper (links in app). The index is original and not a reweighted Life's Essential 8. Energy and functioning are self-reported and nonspecific; no inference of insulin or hormones.

## Verification
13 new calculation tests locally passed, including no-cost 19-year-old, missing data, consistent modes, composition, no weight score, pediatric/pregnancy safeguards, precision refinement, safety flags. Local browser binary was unavailable; full CI/browser/release qualification remains outstanding. 
