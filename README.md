# Tracko

Type what you ate, get the macros, log it in one tap. An offline-first PWA for Android and iPhone. No server, no accounts: each phone keeps its own data.

> 12 oz of chicken thighs. 4oz rice. Chicken broth. Half a can of coke. Package of Smarties

## Run it

```sh
npm install
npm run dev      # local development
npm test         # parser, matching, storage and backup tests
npm run build    # production build in dist/
```

## Put it online

1. Create a GitHub repository and push this folder to `main`.
2. In the repository, open Settings > Pages and set Source to **GitHub Actions**.
3. Push again, or run the "Deploy to GitHub Pages" workflow by hand.

The site path follows the repository name, so there is nothing to edit. On a free GitHub plan, Pages needs a public repository. Only the app is public, never your log.

On each phone, open the address and add it to the Home Screen **before** logging anything. On iPhone the Home Screen app has its own storage, separate from Safari.

## How it works

| File | Job |
| --- | --- |
| `src/lib/parse.ts` | Splits text into items and reads amounts |
| `src/lib/match.ts` | Finds the food each item means |
| `src/lib/amount.ts` | Turns "2 slices" or "1 cup" into grams for that food |
| `src/lib/lookup.ts` | USDA branded search, then Open Food Facts |
| `src/lib/library.ts` | Loads the food list and remembers your choices |
| `src/lib/db.ts` | Dexie schema |
| `src/lib/logbook.ts` | The log: writes to a journal first, then the database |
| `src/lib/safety.ts` | Second copy of the log, restored if the database is lost |
| `src/lib/removed.ts` | Undone and deleted entries, kept two weeks |
| `scripts/aliases.txt` | Everyday words and the USDA entry each one means |

A name you pick by hand always beats the built-in choice for the same words.

## Food data

Products USDA does not carry can be added from their labels in `scripts/label_foods.json` (per 100 g: kcal, protein, carbs, fat, fiber, sugar, sodium mg).

`public/seed_foods.json` holds 13,748 foods per 100 g, from USDA FoodData Central (CC0): Foundation Foods (April 2025), FNDDS 2019-2020 and SR Legacy (April 2018). To refresh it, download the files from <https://fdc.nal.usda.gov/download-datasets>, raise `SEED_VERSION` in `scripts/build_seed.py`, and run:

```sh
python3 scripts/build_seed.py --foundation foundation.json --fndds survey.json --sr sr_legacy_csv_folder
```

Raise `SEED_VERSION` after editing `aliases.txt` too. Phones pick up the new list on their next update and keep favorites, custom foods and logs.

Foods found through Open Food Facts are under the Open Database License.
