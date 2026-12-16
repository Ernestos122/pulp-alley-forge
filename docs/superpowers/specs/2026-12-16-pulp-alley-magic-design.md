# Pulp Alley: Magic

Adds the Pulp Alley: Magic expansion to the league builder, behind a **Magic** toggle (like Weapons and Supers).
With the toggle off, nothing changes for an existing league.

## Sources

| PDF | What was taken |
|---|---|
| Pulp Alley: Magic | Arcane Abilities, Arcane Research, 36 spells, Associates Arcanum, Arcane Assets, magic settings, rules summary |
| Spell Deck | Channeling icon for each spell (only on the cards), 3 ready-made associates |
| Associates Arcanum (1301-8) | 15 ready-made associates |
| Stretch goals | 3 spells, 2 Arcane Assets, 3 associates, Slim McCoy, Neva Babul |
| The Shadow over Fukagawa | The four Hanamura sisters |

All of it is in the `magic` section of `PulpAlley_Data.json`.

**Left out:** the Fukagawa scenario (events, special rules, NPCs, scenario cards) and the two Fortune cards. The app builds
leagues; it has no scenario or Fortune deck feature to put them in.

## Decisions

- **Rules text is paraphrased, with a page reference** such as `(Magic p.12)`, because the repository is public and the book is
  all rights reserved (Ernesto, 2026-12-16). Keep it that way when adding content: names and numbers from the book, wording
  our own.
- **Spellbook size** follows the book: Spellcraft gives one spell per level, Innate Talent one, each Arcane Research one
  more, limited to that research's spell level. Arcane Research can only be bought with XP.
- **Hindered** skills keep their dice and get a dot (`•2d6`), as on the printed cards.
- **Per-scenario effects are text only.** Familiars, Circle and Arcane Assets do not change a character's stored stats,
  because they apply to one scenario. Mentor's XP discount is a checkbox for the same reason.
- **Gangs** can start with Acolytes and no other Arcane Ability. The book says the normal ability restrictions apply, and
  gangs have their own list. This is our reading, not an explicit rule.
- **Settings that change league building are enforced:** Casters are Rare, Realm of Magic, No Starting Spells. The other
  five apply during play, so they are shown and printed only.
- **Renamed abilities use their standard name.** Umbra's Rat and Pyewacket's Shadow are Familiar: Toad, Newes' Aether is
  Familiar: Raven and Well of Dreams is Supplies. "Unarmed" on two sisters is Animal with a flavour name.
- **Icon names** (Bolt, People, Flame, Lock, Magnifier, Gear) describe the pictures. The book does not name them.

## Fixed on the way

- The app read its cached data file before the server's, so returning users never got data updates. It now fetches first
  and uses the cache only when that fails.
- League of Legends charged for its four included Sidekicks and allowed only one.

## Check

`node tests/magic-check.mjs` from the repo root. It includes the six ready-made casters against their printed dice.
