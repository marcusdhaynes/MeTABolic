# National coverage and source acquisition

Every selected market is a strict provenance filter, not a claim that all items are available in every store. All twelve have country-tagged Open Food Facts search. National tables provide regional food-composition references; restaurant menus need separate verified manufacturer or operator feeds.

| Market | National sources / status |
|---|---|
| Iran | Iranian Food Composition Table 2017 — EuroFIR FoodEXplorer non-public, permission/export required; expanded clearly marked regional recipe estimates; priority bulk OFF snapshot |
| Indonesia | 1,346-row CC0-labelled TKPI-derived dataset from Hanif/aceedu, validated importer; official TKPI 2020 full table permission not verified; priority bulk OFF snapshot |
| United States | USDA SR Legacy, Foundation Foods, FNDDS already bundled, now correctly tagged; bulk branded FDC optional |
| United Kingdom | CoFID 2021, OGL 3.0, pinned normalized subset imported |
| Canada | Canadian Nutrient File 2026 existing import, verify actual counts |
| Australia | FSANZ AFCD Release 3 and AUSNUT 2023 — AUSNUT 2023 direct official workbook adapter added; first import qualification pending |
| Germany | BLS 4.0, Max Rubner-Institut, CC BY 4.0 — official download and workbook adapter added; first import qualification pending |
| France | ANSES Ciqual 2025, Etalab Open Licence 2.0 — official workbook adapter added; first import qualification pending |
| India | INDB / IFCT — confirm data-file license and acquire source export before import |
| Brazil | TACO 4th ed. NEPA/UNICAMP reproduction with attribution, pinned CSV import; TBCA permissions differ |
| Mexico | INCMNSZ food composition / equivalent system; licensed machine-readable export needed |
| Japan | MEXT Standard Tables 8th edition with supplement; official MEXT workbook adapter added; first import qualification pending |

Sources: https://www.fao.org/food-composition/tables-and-databases/en/ ; https://www.eurofir.org/food-information/food-composition-databases/ ; https://repository.kemkes.go.id/book/668 ; https://github.com/aceedu/nutrisi-pangan-indonesia ; https://fdc.nal.usda.gov/ ; https://www.gov.uk/government/publications/composition-of-foods-integrated-dataset-cofid ; https://www.foodstandards.gov.au/science-data/food-nutrient-databases/afcd/data-files ; https://doi.org/10.57745/RDMHWY ; https://blsdb.de/ ; https://www.anuvaad.org.in/indian-nutrient-databank/ ; https://nepa.unicamp.br/publicacoes/ ; https://www.mext.go.jp/a_menu/syokuhinseibun/ ; https://huggingface.co/datasets/openfoodfacts/product-database .

Build logs report actual valid counts, never published source totals as ingested totals. No invented nutrition or fabricated country tags. Import adapters retain original source records; missing nutrition remains unknown.

## Product snapshots
The independent Worldwide market catalog snapshots workflow uses the official Open Food Facts bulk Parquet export with strict country tags. Iran and Indonesia are extracted first and published to the dedicated market-catalogs branch as separately licensed downloadable JSON (ODbL 1.0). The app reads these on demand, caches them, and searches them locally with the existing multilingual index while live providers continue to run. An optional manual full_bulk run builds the other markets as a server-side SQLite index, not as a multi-gigabyte browser download. This index requires a dedicated host configured with METABOLIC_FOOD_INDEX; building an artifact does not provision production hosting. The first successful snapshot job establishes actual coverage counts. No bulk crawling of the live API is performed.

Additional official adapters use source-coded nutrient columns and reject mismatched units or unexpectedly small imports. France: https://zenodo.org/records/17550133 ; Germany: https://blsdb.de/download ; Australia: https://www.foodstandards.gov.au/legal-policies/copyright ; Japan: https://www.mext.go.jp/a_menu/syokuhinseibun/index.htm . No India or Mexico reference import until a machine-readable export with suitable reuse terms is verified.

## Reliability update
28,105 reference foods passed package validation including 3,741 AUSNUT Australian foods. France's public Zenodo workbook and Japan's March 2026 corrected workbook replace broken URLs. BLS public session token fallback added. Anuvaad INDB importer uses its open-access official workbook (only explicit per-100-g values; no invented serving weights or free-sugar substitution). Qualification counts are not claimed until actual import succeeds. The catalog endpoint caches public provider responses by hashed normalized query key for up to 14 days, max 1,000 responses; anonymous/authenticated roles cannot access the private cache directly. Fresh live qualification bypasses cache. If upstream is unavailable, valid cached data is served when present, while strict country filtering remains intact. Uncached upstream results cannot be guaranteed available. Mexico and Iran need further licensed reference sources; complete restaurant and commercial inventories are not available as a single free dataset.
