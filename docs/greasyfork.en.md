# AEBits Enhance

![Version](https://img.shields.io/badge/dynamic/regex?url=https%3A%2F%2Fraw.githubusercontent.com%2Fsimonkq1%2FAEbits-Enhance%2Fmaster%2Fdist%2Faebits-enhance.user.js&search=%2F%2F%5Cs*%40version%5Cs%2B%28%5CS%2B%29&replace=%241&label=version&color=09675d)
![Tampermonkey](https://img.shields.io/badge/userscript-Tampermonkey-333333)
![Chrome and Firefox](https://img.shields.io/badge/browsers-Chrome%20%7C%20Firefox-2864b4)

Adds **Drop +** to the [AEBits](https://aebits.win/en/aeBattleCalc) BattleCalc. It calculates how many BO, HB or IB you need to clear every target on the first hit, and what each option costs to build.

## Features

- Instant results for BO, HB and IB, each as a single-unit drop
- Eight target levels: CR + CA, HC, BS, FC, DN, TI, LE and DS. Each level includes everything below it
- Highlights the lowest estimated cost
- Flags drops whose attack power is too low for the target's shield
- Optional limit to your current fleet
- Apply a drop in one click, then restore your original fleet
- Works on the English and Chinese pages

## Before you install

Chrome must allow Tampermonkey to run scripts. Otherwise the script does nothing, even when it is installed. Turn on one setting, depending on your Chrome version:

- **Chrome 138 or newer**: right-click the Tampermonkey icon, select **Manage Extension**, then turn on **Allow User Scripts**. You can also get there from `chrome://extensions` by clicking **Details** on Tampermonkey.
- **Chrome 137 or older**: open `chrome://extensions` and turn on **Developer mode** at the top right.

Then reload the AEBits page. In Edge, use the matching setting in `edge://extensions`. These switches apply only to Chrome-based browsers; Firefox does not have them. See the [Tampermonkey FAQ](https://www.tampermonkey.net/faq.php?q=Q209) for details.

If **Drop +** does not appear, check that:

1. The setting above is on. If your company or school manages it, ask your administrator.
2. Tampermonkey and AEBits Enhance are both enabled.
3. **Site access** on the Tampermonkey details page includes `aebits.win`.
4. You are on the BattleCalc page and have reloaded it since changing the setting.

## How to use

1. Open the [AEBits BattleCalc](https://aebits.win/en/aeBattleCalc) and select **Game Version: 5**.
2. Enter technology, bonuses and the defending fleet.
3. Open **Drop +** below the original Drop button.
4. Choose **Targets**. Tick **Limit to current fleet** if you only want to use the ships you entered.
5. Press **Search**, then **Apply** the option you want. AEBits simulates the battle again, and the script tells you whether all targets were cleared.
6. Press **Restore fleet** to bring back your original attacking fleet, technology and battle options.

## Reading the results

- **Lowest estimated cost**: the cheapest option that has enough ships and is not flagged.
- **Not recommended**: a target within the selected level has a shield above the attack power of BO or HB, so only 1% of its attack power gets through. You can still apply it, but it is left out of the lowest cost comparison. IB pierces 50% of shields and is never flagged.
- **Not enough ships**: your current fleet is too small. The required count is still shown.

Ships above the selected level and base defenses still absorb fire, but they do not have to be destroyed.

## Accuracy and limits

- Counts are calculated locally. The formula reproduces all 360 AEBits battles sampled for testing, but it cannot be guaranteed for every battle. That is why **Apply** checks the result on the page.
- Only game version 5 and the first hit are supported.
- Costs cover the ships sent. Survivors, debris and loot are not deducted.
- Leaving or reloading the page discards the fleet saved for **Restore fleet**.

## Privacy

The script needs no special permissions (`@grant none`) and runs only on `aebits.win`. Searching makes no network requests. Applying or restoring a fleet lets AEBits recalculate as usual. The script does not control the game or send data to any other service.

## Links

- [Source code](https://github.com/simonkq1/AEbits-Enhance)
- [Report a problem](https://github.com/simonkq1/AEbits-Enhance/issues). If an applied drop does not clear all targets, please include the battle settings.
- License: [MIT](https://github.com/simonkq1/AEbits-Enhance/blob/master/LICENSE)
