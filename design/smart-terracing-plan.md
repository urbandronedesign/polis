# Intelligent terracing: plan

*29 December 2026. **Steps A, B and C are built** (reviewed, corrected), step D is a plan. It extends the [adaptive ground](./adaptive-ground-plan.md) and uses the limits of the [earthworks rules](./earthworks-rules-plan.md), whose step 1 is built.*

**Goal.** Today the student chooses a level and Polis shows what it costs. The tool turns this round: Polis tries many solutions, keeps the few that differ, and says why each is worth looking at. The student chooses.
**What it will not do:** give a score, call one solution « the best », or move anything without being asked.

## 1. « Proposer »

A button in « Terrain », once « Terrasser » and a soil are chosen. Three cards at most, each a real solution on this slope:

| Card | What it looks for |
|---|---|
| « Équilibré » | as much earth dug as brought |
| « Sans mur en limite » | no wall on the neighbour's side; when impossible, the lowest one, and it says so |
| « Le moins de terre » | the smallest volume moved |

- Each card gives level, dug, brought, walls, highest bank, and how many lines of the check list are « à justifier ».
- Two cards that come to the same solution (levels within 10 cm, walls alike) become one with both names. Almost flat ground: one sentence, no card.
- Touching a card **shows** it in the 3D view; « Garder » applies it, one step to undo. Leaving without keeping puts everything back.
- With an unknown soil the cards still come, marked « sol inconnu ».

**What may change.** The level, always. As options, ticked by the student: « Le bâtiment peut glisser » (3 m at most) and « peut tourner » (15° at most). They add two cards at most, « moins de terre » and « moins de mur », both with as much earth dug as brought, and none when moving gains next to nothing.
The whole drawing moves as one piece, so its volumes never meet. A place that leaves the parcel, or covers more of an existing building that stays, is dropped.
Polis does not check the setbacks of the PLU here: a card whose building has moved says so.

## 2. Terraces (« en paliers »)

One long bank becomes steps: short banks at the slope the soil allows, with flat ground between them. No low walls between the steps: on a grid of half a metre they would only be steep banks, and each would need its own study.
- Two fields: height of a step (1 m, at most 3 m) and width of the flat part (2 m). Figures of departure, « hypothèse ».
- By the same method as now: the bank's straight profile becomes a stair, at the same distance from the building.
- It takes more room than a single bank or a wall. Where the parcel is too small, the last step ends in a wall on the limit, and the check list says so.
- Banks one above the other load each other: from two steps on, the list always says « à justifier », and counts their total height, also when natural ground is left between two of them.
- In 3D, the hatching is strong on the banks and light on the flat parts.
- The cards of section 1 include « En paliers », balanced, when a bank is higher than 3 m. On a small parcel it often needs more wall at the limit, and the card says so.

## 3. Buildings on several levels (« gradins »)

Each volume on its own platform, following the slope. The method is already written and checked in the adaptive ground plan (section 4). It changes what « Sol fini » means for the whole project: large.

## 4. Method
- Every solution is worked out with the function that draws the ground today: what a card says is what will be drawn.
- About 7 ms each, measured on a parcel in Montmartre, once the distances to the building are kept from one level to the next (46 ms without). Level alone: some 50 tries, 0.4 s.
- Levels are tried on the ground the building touches, and farther only while the best is at an end.
- A solution that is shown is a preview of the model (`Model.preview`): never saved, never undoable, and taken back by any other change, by leaving the page or by an export. One exception: a building shown at another place and then drawn on stays there, as a step of its own, since the hand worked from what it saw. With sliding and turning: 80 places at most, 0.6 s on the same parcel (3.6 s on a busy computer), in small pieces so that the hand is not blocked, with « Arrêter la recherche ». Places are compared on cells of one metre; what a card says is worked out on the real ones. The search goes step by step around the best place so far: a better one may exist, and the cards never say « best ».
- « Équilibré » is found by halving: brought minus dug never decreases as the level rises.
- No artificial intelligence: a search anyone can check, the same answer each time. The chat may explain the cards later, with the figures Polis gives it.

## 5. Steps

| | Content | Size |
|---|---|---|
| A | « Proposer » with the level alone: three cards, preview, « Garder » | medium |
| B | Terraces | medium |
| C | Sliding and turning | medium |
| D | Buildings on several levels | **large** |

A comes first: it gives the most for the least work, and B and C add cards to it.

**Tests.** On an even slope each answer is known by hand: balance at the middle of the building, the wall gone at a computed level. Same site, same cards. Leaving a preview gives back exactly the project of before.

## 6. Risks
- **Looking like the right answer.** Hence several cards, never sorted by merit, and the reminder that nothing is a soil study.
- **« Le moins de terre » is often the least interesting project.** The cards compare earth only: not light, views, entrance or cost.
- **The soil is a guess**, so the cards change with it: the soil is written on each one.
