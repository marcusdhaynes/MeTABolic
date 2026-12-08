# Aurora dashboard reference comparison — round 2

Baseline: released commit 9cb72be1760a4dd403e3d503ea21323137659871. Its three production workflows completed successfully. The published Pages package was downloaded and rendered with Chromium at 390 × 693 CSS pixels, scaled to 941 × 1672 pixels. The same synthetic journal fixture from round 1 was used; real calculations were not replaced with mockup numbers. The browser does not spoof native system chrome. Full-reference normalized RGB similarity equals 100 × (1 − mean absolute RGB channel error / 255). Exactly identical pixels require all three channels to match.

Twenty candidate renders in ten refinement groups were compared against every pixel; only improvements were retained.

| Pass | Detail | RGB similarity | Retained |
|---|---|---:|---|
| baseline | released build | 89.2752% | — |
| 1 | viewport and below-dock content | 89.4216% | yes |
| 2 | ambient palette | 89.4216% | no |
| 3 | wave translucency | 89.5075% | yes |
| 4 | hero bevel | 89.5107% | yes |
| 5 | tracker interior | 89.5107% | no |
| 6 | metric rings | 89.8054% | yes |
| 7 | glass highlights | 89.8469% | yes |
| 8 | summary bars | 89.8469% | no |
| 9 | botanical and dock | 89.8469% | no |
| 10 | fine spacing and type | 89.8469% | no |

Final: 89.8469% normalized RGB similarity; 67.5990% SSIM; 0.0030508% exactly equal RGB pixels; 14.2121% pixels within 10 levels in all channels. Difference from baseline: +0.5717 percentage points. Fruit leaves are excluded from the new invisible outline rule. Measurements are from local renders of the source package, not the new live deployment. Rejected passes are not claimed as improvements.
