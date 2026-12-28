# The brief

The « Brief » step opens the « Projet » (project) part. You write what the project must do, for whom and with which areas, starting from what the site says. Then « Relire le brief » (review the brief) points out gaps and points to check.

The brief is neither an approved programme nor an opinion on feasibility. Polis does not calculate what may be built.

## Opening the brief {#brief-open}

1. Choose a parcel. Without one, Polis answers « Choisissez d’abord une parcelle. » (choose a parcel first).
2. Click « Brief » in the step bar, on the left.
3. If the parcel already has work on this computer, Polis asks « À qui est ce projet ? » (whose project is it?). Choose « Continuer ce projet » (continue this project) or « Commencer le vôtre » (start your own).

Nothing is locked: you can write the brief before reading the rules. The advised order remains Site, then Règles (rules), then Brief. Part 5 stays empty until the règlement (written rules) has been fetched.

## The screen {#brief-screen}

| Area | Content |
|---|---|
| List on the left | The five parts, each with its state |
| Centre | Parts 1 to 4, to fill in |
| Right | Part 5, « Contraintes » (constraints), then the review |

A click on a part in the list scrolls to it. The state says for example « à écrire » (to write), « écrit » (written), « 3 lignes » (3 lines) or « 2 à lire » (2 to read). It is not a mark: « écrit » only means the box is not empty.

The brief is saved as you type, for this parcel, on this computer. It also travels in the `.polis` file.

## The four parts to write {#brief-parts}

### 1. Issues and observations {#brief-site}

At the top, four lines taken from the site analysis: « Protections », « Soleil » (sun), « Accès » (access), « Risques » (risks). « Tout ce que dit le site » (all the site says) unfolds the others. « Voir le site » (see the site) goes back to the Site step.

Read the words used:

- « Chargement… » (loading): the data has not arrived yet.
- « Non récupéré » (not retrieved): the service did not answer. It does not mean « nothing here ».
- « Aucune publiée » (none published): nothing is published by that source, which does not rule out a protection or a risk.

In the box « Ce que vous avez vu, entendu, mesuré » (what you saw, heard, measured), note what the data do not say: a noise, a passage, a smell, a use, a measure taken on site.

### 2. Intention {#brief-goal}

In two sentences, say what the project must change, here. An intention that would fit any plot is of no use: rest it on a point of part 1.

The field survey and your synthesis can also add their text at the end of the intention.

### 3. Use and users {#brief-users}

Say for whom the project is, at what hours and with what needs. Then choose « Destination » (use): « Logement (vente) » (housing for sale), « Logement (locatif) » (rented housing), « Bureau » (office), « Commerce » (shop) or « Mixte » (mixed). « À choisir » (to choose) stays until you choose.

The use in this list is a word of the brief. It is not the « destination » in the sense of the règlement, which you read in the Rules step.

### 4. Areas {#brief-areas}

« Ajouter une ligne » (add a line) creates a line with « Pièce ou usage » (room or use), « Surface, m² » and « Remarque » (note). The cross removes the line. The total is shown below.

These are useful floor areas. They are not the « surface de plancher » (regulatory floor area). Common mistake: comparing this total with an area in the règlement or with the « Somme des planchers » (sum of floors) of the workshop, which measure something else.

« Autres chiffres » (other figures) unfolds optional boxes:

| Box | Unit |
|---|---|
| « Surface de plancher visée » (target floor area) | m² |
| « Logement moyen » (average dwelling) | m² of living area |
| « Nombre de niveaux » (number of levels) | ground floor included |
| « Hauteur cible » (target height) | m |
| « Charge foncière » (land cost) and « Budget » | € |
| « Calendrier » (schedule) | months |
| « Objectifs environnementaux » (environmental goals) | text |

Leave empty what you do not know. An empty box never becomes a zero.

## Constraints, from the rules {#brief-rules}

On the right, « 5. Contraintes, depuis Règles » (constraints, from the rules) repeats the subjects of the règlement. You cannot change anything there.

| Mark | Meaning |
|---|---|
| « ✓ » | A rule you retained in the Rules step, with its value |
| « ✎ » | A value typed by a person, with its proof |
| « ? » | Not settled: to read, to check on the plan or to review |
| « — » | « non déterminé » (not determined): Polis has nothing to quote |

A rule may carry « sous condition » (on a condition) or « cas particulier » (special case): it does not necessarily hold on the whole parcel. The « ? » stays until the rule is retained in the Rules step.

« non déterminé » does not mean « free ». Open the official document, or ask at the town hall.

## Reviewing the brief {#brief-review}

« Relire le brief » shows, under the constraints, « Revue du brief (indicative) » (brief review, indicative). It has two layers.

The first is made by Polis, without a model, and appears at once.

| Signal | When |
|---|---|
| « Surfaces à écrire » (areas to write) | No area in the brief |
| « Surfaces à revoir » (areas to review) | The rooms exceed the target floor area |
| Height | The target height is above a height you retained, or the plan gives two heights |
| « Destination à comparer » (use to compare) | You chose a use and retained a rule about it: Polis puts them side by side, you compare with the article |
| « Commune au RNU » | No local planning document; national rules apply |
| « Risque » (risk) | Flood, ground movement, clay or earthquake recorded |
| « Risques non récupérés » (risks not retrieved) | The risk service did not answer |
| « Terrain en pente » (sloping ground) | Steep slope according to the altitude data |

Then come « Questions à poser » (questions to ask), drawn from your empty boxes. Answer them in the brief and review again.

The second layer, « Synthèse (agent local) » (summary by a local agent), appears only if a model runs on this computer with Ollama. It comes later, sometimes after a minute. It is text written by a model, to be checked. Without Ollama, the first layer stands on its own and nothing else is missing.

« Aucun signal d’alerte détecté » (no warning found) does not mean the project complies. Polis only compares what it can compare. A rule you have not retained enters no check.

The review is an aid to decision, not legal advice.

## Next {#brief-next}

Go to [the volume workshop](#volume-open) to turn the areas into volumes. The assistant can read the brief and comment on it: see [the assistant](#write-assistant).
