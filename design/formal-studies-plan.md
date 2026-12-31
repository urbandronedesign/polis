# Formal studies: plan

*31 December 2026. Asked for by the user: "a new context for formal studies and the ability to save multiple proposals then choose the best one". All the steps are built; the trial with students is still to be done.
Reviewed against the code and from the point of view of a studio teacher by an independent reviewer; the corrections are in.*

**Goal.** Before one volume is developed, a student tries several forms on the same site, keeps each one, sets them side by side, and says which one is kept and why.

## 1. Today, and what is missing

| Already there | Missing |
|---|---|
| Two variants, A and B, saved with the project | A third, a fourth… |
| « Comparer »: both in one view, same camera, same hour, with a table of differences | Seeing all of them at a glance |
| Name of a variant | The idea behind it, what the teacher said, the reason for the choice |
| One is shown, the other is kept | One is *chosen*, and the dossier says so |
| Sun and earth figures for the variant shown, forgotten when the workshop closes | The same figures for all, kept |

## 2. The experience

**A new step, « Études »**, in « Projet »: Brief → **Études** → Volume. The site analysis stays first.

- **Études** is for many quick forms. **Volume** is for developing the one that was kept. Same model, same tools, same 3D view: « Études » is another face of the open workshop, so going from one to the other closes nothing.
- Nobody is forced through it: « Volume » opens directly, with its drawing.

```
┌ Études ──── [Plan masse | Coupe | Piéton] ── [+ Nouvelle] [Comparer (2)] ┐
│ ┌─────────┐ ┌─────────┐ ┌─────────┐ ┌─────────┐                          │
│ │ picture │ │ picture │ │ picture │ │ picture │   same framing, scale,   │
│ │ 1 Barre │ │ 2 Cour  │ │ 3 Plots │ │ 4 Tour  │   day and hour for all   │
│ │ R+4     │ │ R+3     │ │ R+5     │ │ R+9     │                          │
│ │ 1 240 m²│ │ 1 310 m²│ │ 1 180 m²│ │ 1 250 m²│                          │
│ │         │ │★ retenue│ │ de 1    │ │         │                          │
│ └─────────┘ └─────────┘ └─────────┘ └─────────┘                          │
├──────────────────────────────────────────────────────────────────────────┤
│ 2 · Cour    Idée : « Un îlot ouvert au sud, calme sur la rue »            │
│             Critique : « Le passage sur rue est trop étroit »             │
│ [Ouvrir] [Dupliquer] [Retenir…] [Supprimer]                               │
└──────────────────────────────────────────────────────────────────────────┘
```

- **Three pictures for each proposal,** because a form is judged by what it does to the street, the neighbours and the ground: **plan masse** (north up, neighbours, cast shadows),
  **section** on the one cut line of the site, and **pedestrian view** from a point chosen once for the site. One switch changes all the cards together.
- **« Nouvelle »** starts from an empty site or from a copy. **« copie de 1 »** on a card says what it was copied from.
- **Every change is saved in the open proposal.** « Dupliquer » before a new direction keeps the old one.
- **Pictures come from Polis's own view**, never from Google's: their terms forbid copying it.
- **Up to 12 proposals**, less if they are very detailed: Polis checks the size before adding one, and says so.

### Comparing
- The wall compares many. Live 3D compares two, as today.
- The table shows all of them: height, footprint, **ground left open**, floors, earth moved, sun on the ground.
- **« Calculer pour toutes »** works out sun and earth for every proposal, for the same day. The result is kept with its day. A drawing changed since says « à recalculer ».
- **Beside the brief:** « planchers bruts dessinés » next to « surface de plancher demandée ». They are not the same measure: no difference is worked out, and no tick is given.
- **Beside the PLU:** a confirmed rule shows its quote, article and link next to the figure. Polis never says that a proposal complies.

### Choosing
- **Polis gives facts, people choose.** No score, and no « meilleure proposition » worked out by the software.
- The students write up to six criteria of their own. For each one, a proposal gets **« atout », « réserve » or nothing**, with a few words. Never counted, never sorted.
- **« Retenir »** asks three short questions: why this one, what it does less well, what to take from another.
- **« Volume » gets a copy**, called « issu de 2 · Cour ». The study stays as it was judged. Choosing again never replaces that drawing without asking, and the earlier one is kept.
- The document gets a part « Études formelles »: all the proposals, the discarded ones too, in the order they came from each other, with criteria, critique, choice and reasons.

## 3. Under the hood

- **One system, not two.** Proposals replace variants A and B; an existing project opens with its two variants as proposals 1 and 2. The one that was shown becomes the drawing of « Volume » too.
- **« Volume » holds one drawing outside the wall.** A project that never uses « Études » does not change.
- **What must be opened up,** because it is written for exactly two today: the saved variants, the pair of tree lists, the finished level of each, the ground kept for the comparison, « Annuler », and the assistant's skill for comparing.
- **« Annuler »** keeps one history for the open proposal; opening another starts a new one. A deleted proposal goes to a « Corbeille » in the project until it is emptied.
- **Files.** A project that uses « Études » (a third proposal, an idea, a mark, a choice) is written with a newer version: an older Polis asks for an update instead of losing them silently.
- **Size.** One total for all proposals, checked when one is added. Pictures are kept beside the project text, taken when a proposal is left or chosen, never needed to open a file.
- Buildings taken away, rules, soil and imported models stay common to the site. The card says so where a model is shown.
- **The assistant** can read the list and the figures of all the proposals. It neither chooses nor ranks.

## 4. Steps

| Step | What you can do at the end | Size | By |
|---|---|---|---|
| **1a. Files** | Old projects open with nothing lost; several proposals are saved and read | M | Opus, then review |
| **1b. In the workshop** | A list of proposals in the place of « Variantes »; undo, trees, levels and ground right for each; the assistant follows | L | Opus, then review |
| **2. « Études »** | The step, the wall with its three pictures, copy, idea and critique | L | builder, then review by an architect |
| **3. Compare** | « Calculer pour toutes », the table for all, brief and confirmed rules beside it | L | Opus |
| **4. Choose** | Criteria, « Retenir », copy to « Volume », part of the document | L | builder |
| **5. Table and guide** | Checked with two people face to face; guide FR/EN | S | builder |

**Step 1a as built** (31 December 2026). `studies/part.ts`: all the proposals are one optional part of the project, beside the drawing of « Volume ».
- One proposal that cannot be read is kept as it came, is said when the project opens, and never takes the others with it. A number is never given twice.
- A file with proposals says version 4: an older Polis asks for an update. Without any, files are written exactly as before.
- All proposals together hold 650,000 characters. What a newer Polis wrote there is kept whole; while it is, « Nouvelle » must be closed (step 1b), or there would be two lists.
- Variants A and B become proposals 1 and 2 only if the result reads back the same; else they stay in the project as they came, and it is said.

**Step 1b as built** (31 December 2026). `studies/shelf.ts`, `kept.ts`, `list.ts`; `variants.ts` is gone.
- « Propositions » in the list of the workshop: duplicate, start from nothing, open, name, compare with any other, delete, bring back.
- An old project is converted with its first change, never by opening it only.
- « Reprendre dans « Volume » » came early: without it, an old project could no longer change the drawing of « Volume » from its variants. « Retenir », with its reasons, stays in step 4.
- The workshop opens again on the drawing that was shown. In step 2, « Volume » and « Études » each open their own.
- The assistant reads the list and the figures of all of them; sun is read for the one shown only.

**Step 2 as built** (31 December 2026). `studies/wall.ts`, `pictures.ts`, `eye.ts`.
- The wall lies over the views of the open workshop; the bar of the day and hour stays under it. The proposal that is picked is the one in the model, so the assistant acts on what is seen.
- What is known of it (idea, critique, actions) is in the panel on the right, not under the cards: that is where every other step has it.
- **Pictures are not kept.** They are drawn again from the drawings, in about a second for the slowest kind, so none can be out of date and the file does not grow. Step 4 can draw them for the document in the same way.
- « Volume » and « Études » each open their own drawing. `studies.open` is the proposal « Études » comes back to; the shelf holds which one is in the model.
- The pedestrian's place is a small part of the project (`pieton`). Eyes level and walls upright, as in a drawn perspective.
- One frame for all, always: when one drawing changes the span of the section or the width of the pedestrian's view, all the pictures are drawn again. A top that is out of the picture is said.
- The first viewpoint is kept with the project as soon as streets and neighbours are there. What did not come is said on the wall.
- Reviewed by an independent architect and teacher on 31 December 2026: twelve findings, all corrected.
- « R+n » is written only when every volume stands on the ground; else the height alone.

**Step 3 as built** (31 December 2026). `studies/table.ts`, `suns.ts`; `simulation/sunread.ts`.
- « Tableau » is a fourth face of the wall. One line per proposal, in the order they were made; no sorting, no tick.
- The button calculates **sun only**. Earth moved is always worked out from the drawing, so it is never out of date and needs no button.
- The sun is read by the same function as the map on screen: same day, same figures. It runs one proposal after the other, can be stopped, and keeps what is done.
- Results are a small part of the project (`etudes-soleil`), four days at most. Each is tied to the drawing and to the site; if either changes it says « à recalculer ».
- « Comparer » and the assistant read the same results.
- Each result keeps what it counted. One worked out without the trees or the far relief says « incomplet » and can be calculated again.
- The mean is over the ground left free, which differs from one proposal to another: the note says so, and so does the assistant.
- Reviewed by an independent reviewer on 31 December 2026: twelve findings, all corrected.
- The brief and the retained rules are read beside the figures; quote, article, page and link are under the table.

**Step 4 as built** (31 December 2026). `studies/judge.ts`, `report.ts`.
- Criteria, marks and choice are inside the proposals' part of the project, now version 2: a Polis that only knows version 1 keeps the part whole instead of dropping them.
- « Retenir » needs a reason. The copy into « Volume » is a box, ticked only when no drawing of its own would be put away; else that drawing goes to the bin.
- The retained proposal cannot be deleted before the choice is withdrawn. If its drawing changes after the choice, the document says so.
- Judging is in the panel on the right; the marks of all are read in « Tableau ». Nothing is counted or sorted.
- « Études formelles » in the document is drawn from the drawings, in the order the proposals were made, with their origin (« copie de 1 »). With the workshop closed: plans without neighbours or shadows, and it says so.
- With 12 proposals: 24 drawings, pages laid out in under a second, a Word file of about 3 MB.
- The assistant reads the students' words with a tool of its own, once they agreed when it answers from the internet. A sentence that ranks the proposals or counts their marks is withheld.
- Reasons being written wait in the browser window, by project: closing the workshop to read a rule does not lose them. « Rétablir » undoes what erased words.
- Reviewed by an independent reviewer on 31 December 2026: twelve findings, all corrected.

**Step 5 as built** (31 December 2026).
- « Demi-tour » turns the whole wall, pictures and words together, for the person opposite. Before, it turned the 3D view hidden behind it. Leaving the table mode puts it upright.
- Words of the cards grow with the others at the table. Every target there is at least 44 pixels.
- A tap on another card while someone types: what was typed stays with its own proposal, and typing stops there.
- The guide (FR/EN) lists « Études » among the steps, and gives a way for two people to judge together.
- Tried with simulated fingers only. **Two people have not tried it on the real table.**

**A stop after step 2:** two groups of students use it. The user chose on 31 December 2026 to go on with step 3; the trial is still to be done. If they never go back to the wall, it belongs inside « Volume ».

**Left for later:** ready-made types (bar, courtyard, tower): they invite picking instead of designing. Four live 3D views at once.

## 5. Risks

| Risk | Answer |
|---|---|
| Old projects lose a variant | Read, converted and compared with the original before anything is written; tested on real files |
| The student no longer knows which one is open | Its number and name stay in the bar, in « Études » and in « Volume » |
| Old figures beside a changed drawing | « à recalculer » as soon as the drawing changes |
| A long wait for sun on 12 proposals | One after the other, with progress, and it can be stopped |

## 6. Decided by the user, 31 December 2026

1. « Études » is **a step of its own**, between Brief and Volume.
2. « Volume » gets **a copy** of the chosen proposal.
3. Marks are **in words** (« atout », « réserve »), with no total.
