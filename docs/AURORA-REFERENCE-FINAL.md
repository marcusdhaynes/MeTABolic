# Aurora reference comparison — final round

Reference: user-supplied 941 × 1672 dashboard image. Baseline: released commit 483fd57cb93333dece4dec90579a79ea57f5145f; same local Chromium viewport (390 × 693 CSS pixels), same synthetic fixture as prior comparisons, resized to reference dimensions. The 20-TAB budget calculation remains intact. No fake device status bar or sample numbers.

| Pass | Detail | RGB similarity |
|---|---|---:|
| 0 | Baseline | 89.8469% |
| 1 | Decorative color field | 92.0019% |
| 2 | Hero glass | 92.2890% |
| 3 | Arc gradient (rejected) | 92.2890% |
| 4 | Typography (rejected) | 92.2890% |
| 5 | Metric dial geometry | 92.6219% |
| 6 | Glass panel surfaces | 93.5572% |
| 7 | Alternative header and nav icons (rejected) | 93.5572% |
| 8 | Summary spacing | 93.6180% |
| 9 | Dock glass | 93.8886% |
| 10 | Alignment | 93.9379% |
| Final | Ring gradient, panel labels, live summary bar restoration | 94.2375% |

Final normalized RGB similarity: 94.2375%, SSIM 74.1783%, exact RGB pixels 1.9062%. Twenty candidate renders in ten groups, followed by final corrections. Decorative reference-derived WebP textures are embedded in the CSS and masked to remove all UI content; the interactive elements and live figures remain DOM/SVG. Scope is the Calm mobile dashboard. No changes to other themes or account data. Local shape-selection and horizontal-overflow checks passed. The best numerical trial reached 94.2635%; the final version restores actual dynamic progress bars and is preferable functionally. Target 95% not reached, and normalized RGB similarity is not literal pixel equality. Deployment remains subject to CI.
