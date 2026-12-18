# Metabolic Function Index (MFI) v1

Experimental wellness feature in Progress. Two modes: QuickRead (optional self-reports) and Precision (additional lab, body composition and manually imported structured data). Both use the same calculation. Do not call it an official LE8 score, clinical diagnosis, calibrated probability, or medical-device output.

## Calculation contract

Adult domain weights: central adiposity 15%, clinician-interpreted body composition 10%, glucose 15%, blood pressure 15%, blood lipids 10%, activity 10%, sleep 10%, diet 10%, nicotine 5%. This custom weighting and grade scheme are unvalidated. Weight is never scored. Body fat is separately scored only if a clinician's interpretation of an actual reported measurement is available. Waist-derived RFM is informational and is not counted twice. RFM equation is adult-only. No score from no data; available domains are normalized by observed weight, with partial coverage and deterministic full-range bounds. Unknown labs remain unknown. For ages 2–19, use age-appropriate general wellness feedback rather than adult composite or weight-management grades. Pregnancy excludes the composite. A missing age blocks age-specific scoring.

Sources: AHA LE8 (https://doi.org/10.1161/CIR.0000000000001078), NICE central adiposity (https://www.nice.org.uk/guidance/ng246/chapter/identifying-and-assessing-overweight-obesity-and-central-adiposity), RFM (https://pmc.ncbi.nlm.nih.gov/articles/PMC6054651/), CDC sleep (https://www.cdc.gov/sleep/about/). The MFI deliberately differs from LE8.

## Data flow
No MFI health data is synced to the account or stored by default. Explicit export/import is versioned JSON with metric canonical units. Example:
```json
{"version":"mfi-1.0","units":"metric","values":{"age":35,"heightCm":180,"waistCm":85,"sleepHours":8}}
```
Imported data is unverified; check units, dates and source. The app can explicitly copy age/height from its plan and seven completed sleep logs. The data schema is not a direct Apple Health, Google Health Connect, Fitbit, or laboratory connection. Such connections require platform-specific permissions, freshness and validated conversion; do not represent them as implemented. Current open assessment is discarded on close. Export intentionally contains sensitive health data.

## Release gates
Unit tests and syntax checks cover boundaries, missing inputs, age, data validation, and safety flags. Before production, run the existing full CI/release/browser suite, accessibility and mobile layout, then review model weights and subgroup validation with a qualified clinician. Do not claim perfect or clinically validated accuracy. No automatically prescribed diet or treatment. 
