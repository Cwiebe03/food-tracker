# Food Tracker

A personal food diary for one person, used on an iPhone. React + TypeScript + Vite, installed as a
home screen web app. Data lives in IndexedDB on the phone. No login, no server.

**This repository is public.** Never commit the owner's profile, weight, targets, diary or backups.
The owner enters targets in the app. Private notes go in `CLAUDE.local.md` (git-ignored).

## Commands
- `npm install`: set up
- `npm run dev`: run on this computer
- `npm test`: run all tests
- `npm run build`: type-check and build
- `npm run preview`: serve the build (needed to test offline use)
- `npm run build:foods`: rebuild the food list from Health Canada's files (steps are in `scripts/build-cnf.mjs`)
- Pushing to `main` tests and publishes to https://cwiebe03.github.io/food-tracker/

## How to work
- Build one feature at a time. Stop and let the owner try it on their iPhone before the next.
- Commit after each working feature.
- Test calorie totals, weekly averages and check-in rules.
- Explain things in plain language. The owner may not be a developer.
- Keep the design simple. Logging a saved meal takes under 10 seconds.

## iPhone rules
- Target iPhone Safari only; ignore Android.
- Full screen from the home screen, with safe areas respected.
- Inputs are 16px or larger. Use `inputMode="decimal"` or `"numeric"` for numbers.
- In Safari, ask to add to the home screen and block logging, because storage may be separate.
- Request persistent storage. Remind weekly to export a backup to the Files app.
- No background reminders. Show reminders when the app opens.
- Diary and saved foods must work offline.
- The app looks for a new version each time it's opened again. Settings shows which version is running.
- Changing the web address loses access to the data. Export first, then import.

## Product rules
- Targets already include exercise. Never add calories back, including on hockey days.
- Entries before 4 a.m. count toward the previous day.
- Today screen: calories and protein left in large type, fat and carbs below.
- Add food by search, favourites, recents or manual entry, in grams or servings.
- Saved meals log in one tap from the Today screen, with Undo. A second tap within a second is ignored.
  Meals keep their own copy of each food; correcting a food also updates meals that use it.
- Weight log in pounds with a 7-day average and a chart to the goal weight. One weigh-in per diary day.
  The average uses only days with a weigh-in, and its line breaks after a week without one.
  The goal weight is entered in the app, never in the code.
- Weekly check-in compares weekly average weights:
  - Weeks run Monday to Sunday and need at least 3 weigh-ins.
  - First comparison is week 4 against week 3.
  - Losing under 0.5 lb/week for 2 weeks: suggest 150 fewer calories.
  - Losing over 2.5 lb/week: suggest 150 more.
  - Never suggest below 2,000; if a full cut would, suggest 2,000.
  - After a change, wait two weeks before suggesting another cut.
  - Changes come from carbs. Always ask before changing anything.
  - Week 1 is the week of the first weigh-in. A suggested cut needs weeks 3, 4 and 5, so week 5 at the earliest.
  - Changing calories by hand in Settings also starts the two-week wait. Increases don't wait.
  - No cut is suggested at or below the goal weight.
  - It shows on the Today screen until answered, and stays on the Weight screen.
- Water: quick-add buttons on the Today screen, with Undo. One total per diary day, kept in ml.
  Every tap counts, even quick ones. The goal is entered in the app, never in the code. Drinks logged as food don't count.
- Barcode scanning uses the `zxing-wasm` library (MIT), stored with the app, never Safari's own support.
  - A wrong food is worse than a slow scan: accept a code only after three matching reads from different frames.
    Blurry pictures can give wrong numbers that still pass the check digit.
  - Look on the phone first, then Open Food Facts. Foods typed in after a scan get the id `my:<barcode>`.
  - Turn the camera off as soon as a code is found, or the screen is left or hidden.
- Nutrition label photos are read on the phone with `tesseract.js` (Apache-2.0). Photos are never sent or saved.
  - The owner checks every number before saving. Anything unclear is left blank, never guessed.
  - "6 g" is often read as "69", and decimal points get lost. The label's calories are used to catch this.
    A lost point or a disagreement is settled only when the calories prove which number is right.
  - It takes up to four looks at a photo, in different ways, and stops once the numbers add up.
    Numbers the calories can't confirm must be found in two looks. Sideways labels are turned first.
  - The reader (7 MB) is copied to `public/reader` by `scripts/copy-reader.mjs` before each build (git-ignored),
    and saved on the phone the first time it's used. If its version changes, rename its cache in `vite.config.ts`.
- Earlier days use the same screen as today, from the arrows or the date at the top.
  - Food, meals and water added there go on that day, and the buttons and messages name it.
  - They show what was eaten against the current targets, because past targets aren't saved.
  - After 10 minutes away, the app goes back to today, so food isn't logged on an old day by mistake.
- Export and import all data as one JSON backup.
  - Any new kind of saved data must be added to `src/backup.ts` (write, check, restore) in the same step.
  - Backups already saved must stay readable. Restore replaces everything, or changes nothing.
  - Remind 7 days after the last backup, or after the first food logged.

## Food data rules
- Never invent nutrition values. Missing is not zero: say it is missing.
- Show the source of every food. The owner can correct any entry.
- Canadian Nutrient File 2026 (Health Canada), Open Government Licence - Canada:
  - Values are per 100 g of edible portion. A missing row means unknown.
  - Do not alter official values. Save corrections as the owner's own entry.
  - Credit "Canadian Nutrient File, Health Canada, 2026". Do not imply endorsement.
  - Raw download goes in `data-raw/` (git-ignored).
  - `public/data/cnf-2026.json` is generated and saved for offline use. Never edit it by hand.
  - Diary entries keep their own copy of the values, so correcting a food never changes past days.
- Open Food Facts, ODbL:
  - Credit and link to openfoodfacts.org. Keep its data separate from the Canadian Nutrient File.
  - Search on submit, never as you type (limit is 10 searches a minute).
  - Label values marked as estimates.
  - Search with search.openfoodfacts.org (country filter is `countries:"en:canada"`). Read values from the
    v3.6 product page, which marks estimates and says whether values are per 100 g or per 100 ml.
  - Never treat ml as grams. Warn when calories don't fit the protein, fat and carbs; never change them.
  - Foods that are logged, starred or corrected are saved on the phone, so they work offline.

## Build order
1. App shell  2. Today, targets, manual entry  3. Backup  4. Basic foods, favourites, recents
5. Packaged foods  6. Saved meals  7. Weight  8. Weekly check-in

Skipped at the owner's request (do not build unless asked): hockey night mode and the beer counter.

Version 2: barcode scanning (built).
Added later: water, earlier days, nutrition label photos.
