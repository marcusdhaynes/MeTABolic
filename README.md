# MeTABolic
A global nutrition and fitness journal with a simple TAB energy budget and a transparent nutrient layer.

## Run
Node.js 22+; no dependencies. `npm start` serves the app and catalog proxy on http://localhost:8080. `npm test` runs deterministic engine and adapter tests. Static files in public/ form an installable PWA when served over HTTPS. The static build does not have a live catalog proxy; set a trusted HTTPS proxy in Settings. Local records are not cloud-synced.

Set FDC_API_KEY for USDA queries. OFF_USER_AGENT must contain a real project contact before enabling Open Food Facts in production. Configure PORT as needed. The server accepts only fixed catalog endpoints, no user-provided URLs. Production deployment needs HTTPS, operational rate limiting and provider quota monitoring.

## Architecture
- Motion-first responsive app shell, theme tokens, reduced-motion accessibility, offline app shell, local-first journal.
- Versioned energy engine with exact kcal internally, a personalized daily TAB allowance with a consistent 100 kcal reference unit, rounding only at presentation; nutrient quality remains separate and optional. No automatic exercise credit, punitive messages or restrictive default goal. Energy target is user-approved; 2023 DRI adult maintenance and evidence-gated calibration are available. No automatic goal changes or clinical claims.
- Source-specific adapters; retain source, reference ID, portion basis, missing values and provenance. Do not merge or redistribute incompatible datasets.
- Somniel Supabase schema app_metabolic is reserved. No credentials or personal records in Git. Authenticated cloud sync requires a reviewed API and user consent.

## Data sources
- Open Food Facts: https://world.openfoodfacts.org/ (ODbL; image licenses separate). Barcode and full-text search through a rate-limited proxy. Attribution is shown.
- USDA FoodData Central: https://fdc.nal.usda.gov/api-guide/ (public domain, API key). Search adapter; verify serving units and nutrient mapping.
- wger: https://wger.de/en/software/api (exercise catalog, per-record licensing; no images copied).
- 2024 Adult Compendium: https://pacompendium.com/ (reference for MET estimates; bulk integration requires license review).
- FDA nutrition label reference: https://www.fda.gov/food/nutrition-facts-label/how-understand-and-use-nutrition-facts-label

## Release gates
This is an initial functional foundation, not a top-20-app feature-parity or clinically validated product. Native packaging, wearables, camera fallback, recipe parsing, full micronutrients, regional database ingestion, cloud sync, nutrition professional review, privacy review, localization, store signing and device testing are tracked in docs/ROADMAP.md.

The app header uses a compact vector trace of the approved bilingual artwork. Reusable meal templates and the browser install prompt are included in this preview.

## Public preview
GitHub Pages deploys only the public/ shell after qualification. Local diary and previously logged foods work without a backend; external catalog searches require a trusted server proxy. No cloud sync or medical validation is implied. CI exercises actual Chromium, Firefox and WebKit engines, including a narrow viewport and offline reload.

## 2.0 redesign
The hosted release ingests USDA SR Legacy, Foundation Foods and FNDDS archives into a lazy-loaded public-domain catalog. SR Legacy must contain at least 6,000 records before publishing. Other source counts appear in build logs. The bundled search works without a key. Open Food Facts and wger web queries are best-effort, subject to upstream CORS, quotas and availability; an identified proxy is recommended for production. Whole TAB display conserves the rounded total and retains exact calories. Optional nutrient compass is descriptive only; no validated nutrition quality or superiority claim. Local workout templates, rest timer, sleep/steps and nutrient targets added. No personal records sent to catalog providers.

The Supabase metabolic-catalog edge function uses a public anonymous gateway key solely for public catalog reads, fixed upstream endpoints, no user health data, and durable global minute/day quotas in the private app_metabolic schema. Source availability is checked by CI. Personal diary data remains local; cloud sync needs a dedicated origin and account/session review.

The former wger search endpoint returned 404. The release now includes a pinned, independently searchable Free Exercise DB catalog (public-domain text and metadata; no images copied), with exercise instructions and one-tap use. The mandatory live integration check remains for Open Food Facts barcode lookup. Dataset provenance and counts are validated before publication.

Native platform builds use isolated Electron and Capacitor shells; see docs/NATIVE.md. The ZXing decoder is vendored during releases for browsers without native BarcodeDetector, including photo scanning. Native signing and physical-device qualification are separate gates.
