# TAB 3.0 — Competitive evidence and validation register
Date: 2026-12-14. Scope: 20 distinct desk-research questions, not 20 independent investigators or clinical trials. Proprietary coefficients and live app outputs were not obtained. No claim of clinical or universal competitive superiority is supported.

## Research decisions
| Pass | Comparator | Decision | Source |
|---|---|---|---|
| 1 | WW Points | Separate energy and nutrient incentives; coefficient weights are proprietary. | https://www.weightwatchers.com/us/blog/what-are-points |
| 2 | WW ZeroPoint | Simplify logging, but do not erase energy-containing foods. | https://www.weightwatchers.com/us/blog/zeropoint-foods-list |
| 3 | Healthi Better Balance | Evaluate optional weekly flexibility without rounding drift. | https://help.healthiapp.com/support/solutions/articles/13000046963-what-s-the-difference-between-keeping-keto-better-balance-sugar-smart-etc- |
| 4 | Healthi Sugar Smart | Track added sugar and saturated fat separately. | Same Healthi documentation |
| 5 | Healthi Carb Conscious | Retain individual macros and fiber. | Same Healthi documentation |
| 6 | Healthi Conquer Cravings | Support fiber-related guidance without energy discounts. | Same Healthi documentation |
| 7 | Healthi Calorie Command | Preserve linear energy conversion. | Same Healthi documentation |
| 8 | Noom | Consider optional energy-density guidance, not a substitute for diet quality. | https://www.noom.com/support/faqs/using-the-app/logging-and-tracking/food-and-water/2025/10/how-nooms-food-color-system-works/ |
| 9 | MacroFactor | Evaluate adaptive expenditure against held-out weight trends; vendor predictive validity is not a clinical comparator. | https://macrofactor.com/algorithm-accuracy/ |
| 10 | MyFitnessPal | Avoid double-counting exercise. | https://support.myfitnesspal.com/hc/en-us/articles/360032625391-How-does-MyFitnessPal-calculate-my-initial-goals/ |
| 11 | Lose It! | Distinguish baseline activity from excess activity. | https://loseit.zendesk.com/hc/en-us/articles/47492627092372-The-Calorie-Bonus |
| 12 | Cronometer | Preserve source provenance and distinguish curated food data. | https://support.cronometer.com/hc/en-us/articles/55829140616212-Data-Sources |
| 13 | MyNetDiary | Compare energy requirement models with 2023 DRI equations. | https://www.mynetdiary.com/help/reference/how-are-the-calorie-budget-and-weight-maintenance-calories ; https://www.nationalacademies.org/read/26818/chapter/7 |
| 14 | Yazio | Use activity personalization without automatic exercise credit as default. | https://help.yazio.com/hc/en-us/articles/4410156873233-How-does-Yazio-calculate-my-calorie-goal |
| 15 | Lifesum | Keep quality ratings distinct from energy. | https://lifesum.com/disclaimer |
| 16 | Fooducate | Explain nutritional guidance simply. | https://fooducate.zendesk.com/hc/en-us/articles/7691118880923-Fooducate-Food-Grades |
| 17 | Nutri-Score | Evaluate validated nutrient profiling; do not invent a clinically validated score. | https://pubmed.ncbi.nlm.nih.gov/38356074/ |
| 18 | NIH Body Weight Planner | Dynamic weight trajectories, not linear 3500 kcal/lb forecasts over long durations. | https://www.niddk.nih.gov/research-funding/at-nih/labs-branches/laboratory-biological-modeling/integrative-physiology-section/research/body-weight-planner |
| 19 | USDA FDC | Select appropriate energy field and food-specific portion; retain provenance. | https://fdc.nal.usda.gov/Foundation_Foods_Documentation/ |
| 20 | Wearables and AI | Express estimated measurement limitations; do not silently grant extra budget. | https://pubmed.ncbi.nlm.nih.gov/35060915/ ; https://pubmed.ncbi.nlm.nih.gov/38060823/ |

## Reproducible synthetic rounding benchmark
Seed 20261214, LCG (1664525, 1013904223), 10,000 diaries, 125,596 items. Target uniformly 1500–3000 kcal, 5–20 items per diary; each item's kcal = round(U1 * U2 * 600 * 10)/10. Compare independent nearest integer, prior running-total nearest integer differences, and actual core.mjs distributeTabs. Ground truth is exact supplied energy, NOT measured food intake.
| Method | Mean daily absolute kcal-equivalent display error | Max observed daily error | Mean per-item TAB error | Days not matching rounded exact daily total |
|---|---:|---:|---:|---:|
| Independent | 96.031 | 667.660 | 0.240184 | 6292 |
| Running total | 28.249 | 74.468 | 0.315387 | 0 |
| TAB 3.0 | 28.249 | 74.468 | 0.247304 | 0 |
Balanced rounding reduces mean item error vs running total by 21.59%; daily error vs independent rounding by 70.58%. Independent rounding has slightly lower per-item error but sacrifices reconciliation. Largest remainder may redistribute earlier row badges when another food is added; nominal food cost and daily exact energy do not change. Do not interpret these mathematical comparators as proprietary competitor implementations. Whole TAB display error is at most target/40; tenths at most target/400 (ordinary finite nutrition values).

## Evidence and limits
- Dietary record app validation meta-analysis (2021): pooled energy underestimation 202 kcal/day; same food composition table subgroup 57 kcal/day, CI includes zero. https://pubmed.ncbi.nlm.nih.gov/34019624/
- WW 376-person six-month RCT: weight change -5.4% vs -1.5% and HEI improvement +5.3 vs +1.1 for standard guidance; sponsor funded; multicomponent intervention, not isolated formula. https://pubmed.ncbi.nlm.nih.gov/40609748/
- Mifflin is useful but has individual and subgroup errors; compare with measured RMR or DRI estimates. https://pubmed.ncbi.nlm.nih.gov/15883556/
- 2023 DRI EER derives from doubly labeled water data; no app estimates are measured expenditure. https://www.nationalacademies.org/read/26818/chapter/7
- Prioritize food data quality and user logging accuracy ahead of more decimals.

## Release and research gates
1. Freeze versions and select representative points-based (WW, Healthi) and precision-based (MacroFactor, Cronometer) competitors. Create independently weighed, dietitian-reviewed menus covering regions, ingredients, preparation, drinks, portions and mixed meals; blind evaluators. Compare energy/nutrient error, bias, missingness, completion time, correction burden, logging adherence; score proprietary point systems against their stated purpose, not kcal equivalence alone.
2. Prospectively compare adaptive energy models using held-out longitudinal data and measured expenditure where possible. Require adequate data coverage; distinguish water fluctuation, underreporting and missing days. Do not adjust a user's goal automatically from unvalidated inference.
3. Pre-register independent multiarm randomized trial, at least six months with 12-month follow-up. Specify primary endpoints (weight outcome and/or energy assessment accuracy according to claim), HEI, adherence, usability, safety, missing-data handling, subgroup analyses, multiplicity control, and clinically relevant superiority margins. Independent statistician computes sample size using pilot variance; obtain ethics approval and informed consent. Intention-to-treat with confidence intervals. No superiority statement until actual results support the prespecified comparison.
4. Preserve 20 TABs, current display precision and existing optional nutrient layer. Proposed future changes are not shipped or validated by this register.
