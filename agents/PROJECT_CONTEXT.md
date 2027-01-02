# Fey Warlock

A standalone Ukrainian-language campaign set after day 46 of the previous adventure. This is a turn-based browser tactics game on a hex grid. The player controls both heroes. Local engine rules control enemies. External AI agents support developers outside the game.

## Characters and terms

- Діоніс (`dionys`) is an Archfey warlock whose patron is the Lady of Thorns. He combines battlefield control spells with actions from equipped items.
- Шип (`shyp`) is Dionys's ally, an intelligent blink dog and a fey creature. “Шип” is a character, “Ріст Шипів” is Dionys's spell.
- Головоріз (`thug`), Вбивця (`cautious_fighter`), and Стрілець (`archer`) are enemy archetypes. Portraits do not determine equipment. A profile describes a combatant type, while `instanceId` distinguishes participants in an encounter.
- Measure distances in hexes. Labels like E5 are board coordinates. Distinguish rounds, individual turns, movement, actions, bonus actions, and reactions. Attacks with the same name may have different conditions for use.

## Sources of truth

- In `docs/design/DECISIONS.md`, D entries record approved decisions and Q entries are open questions. `GDD.md` describes the design. Drafts and proposals are not requirements. This game adapts D&D, so project rules take precedence.
- In `docs/design/`, see `HEX_COMBAT.md` for geometry and controls, `ENEMY_AI.md` for tactics, `CONDITIONS.md` for conditions, and `DIONYS.md` for spells. Stats, equipment, and ability parameters come from current JSON files in `content/`. Companion Markdown cards explain their mechanics.
- TypeScript in `engine/src/core/` determines actual combat behavior. `app/` handles session commands, `ui/` renders combat with Phaser and the DOM, and `editor/` handles maps. The build uses Vite. Vitest checks are in `engine/tests/`. Core tests alone do not verify UI behavior.
