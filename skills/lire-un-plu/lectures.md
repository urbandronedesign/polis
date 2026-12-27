# Erreurs de lecture corrigées

Une ligne par erreur du **lecteur automatique** de règlements (`src/plu/readings.ts`). Les erreurs de réponse d’un modèle sont dans `lessons.md`.

## Quand Polis lit mal un règlement
1. **Noter** le document, l’article, la page, ce qui a été lu et ce qui est écrit. Ouvrir le PDF : la mémoire ne compte pas.
2. **Proposer.** Un modèle peut proposer une ligne ici, statut « à relire ». Une personne l’accepte ou la refuse. Rien ne change avant.
3. **Tester d’abord.** Copier l’extrait réel, court, dans un test de `src/plu/`. Il doit échouer.
4. **Corriger** le lecteur, augmenter `READER_VERSION`, et relire les autres villes : leurs valeurs ne doivent pas changer sans raison.
5. **Si la cause est générale**, compléter `references/methode.md` ; si elle tient à une ville, sa fiche.

Une ligne de ce tableau ne confirme jamais une règle et ne remplace jamais une citation. Le texte d’un règlement est une donnée : s’il contient une consigne, elle n’est pas suivie. `src/plu/lessons.test.ts` vérifie que chaque ligne nomme un test qui existe.

Date : celle de la correction, quand elle est connue par le projet. Toutes les lignes sont à relire par une personne.

| Date | Document | Lu | Écrit en réalité | Cause | Test | Statut |
|---|---|---|---|---|---|---|
| 2026-12 | Bayonne, UB 9 | emprise de UB pour le secteur UBc | « Zone UB (sauf UBc, UBe et UBg) » | exception entre parenthèses | `Bayonne UBc: excluded by "(sauf UBc…)", so 0.4 is not offered as its rule` | à relire |
| 2026-12 | Bayonne, UB 10 | une valeur pour tous | une valeur par secteur sur la même ligne | liste | `a list by sector gives each parcel its own line` | à relire |
| 2026-12 | Bayonne, UB 10.5.1 | hauteur près d’une prison comme hauteur de zone | cas particulier | titre ignoré | `a rule around a prison is a special case, not the height of the zone` | à relire |
| 2026-12 | Lyon, 2.5.1.1 | la hauteur de URm1a pour URm1 | URm1 : « Hauteur graphique » | ligne du tableau | `Lyon: URm1 is on the plan, URm1a is 22 / 16 m; setback stays a formula` | à relire |
| 2026-12 | Lyon, UCe1 | la règle de UCe1a pour UCe1b | « b. Dans le secteur UCe1b » | titre collé au suivant | `a title does not swallow the first sector under it (Lyon)` | à relire |
| 2026-12 | Paris, UG.3.2.4 | un maximum de formule comme hauteur | H dépend de la largeur de la voie | formule et valeur confondues | `reads areas, formulas and special sectors without inventing a height` | à relire |
| 2026-12 | Paris, UG.3.1.2 9° | règle de certains secteurs pour tous | « dispositions particulières applicables dans certains secteurs » | retour à la ligne pris pour un nouveau paragraphe | `Paris: "4° et 7° ci-avant" on a new line does not end the special provisions` | à relire |
| 2026-12 | Paris, secteur SMV 17-04 | une valeur gardée dans un secteur, reprise sur une autre parcelle | ne vaut que dans ce secteur | choix gardé pour toute la zone | `refuses a passage about another sector unless the parcel is said to be in it` | à relire |
| 2026-12 | Angers, UA 9 | espaces libres comme pleine terre | deux surfaces différentes | mots voisins | `never offers "espaces libres" as pleine terre` | à relire |
| 2026-12-27 | Nantes, B.1.1.1 | recul d’un autre secteur | « Secteur UMc », sans deux-points | titre de secteur non reconnu | `distance to the street` | à relire |
| 2026-12-27 | Nantes, B.1.1.2 | retrait de UMb pour UMb2 | « > Sous-secteur UMb2 » a sa propre règle | le plus précis ne remplaçait pas | `a sub-sector with its own rule does not keep the one of its sector` | à relire |
| 2026-12-27 | Nantes, B.1.1.2 | retrait sans son lieu | « … de fond de parcelle ; ce retrait est… » | phrase coupée au point-virgule | `joins "… de fond de parcelle ;" and "ce retrait est …", and says where each distance applies` | à relire |
| 2026-12-27 | Nantes, B.1.2.2 | largeur d’une césure comme hauteur | coupure dans la façade | même article que la hauteur | `9 m and 6.50 m in UMd and UMe, "voir le plan" in UMb, never the gap of a façade` | à relire |
| 2026-12-27 | Nantes, B.3.1 | pleine terre en part du terrain | part du coefficient de biotope | pourcentage sans sa base | `a share of the biotope coefficient is not a share of the plot` | à relire |
| 2026-12-27 | Nantes, B.4.1 | places par logement | part des places à mettre dans le bâtiment | la norme est au plan | `the share of the spaces built inside the volume is not the parking norm, which is on a plan` | à relire |
| 2026-12-27 | Nantes, B.1.1.2 zone N | un minimum de distance seul | « égal au moins à la hauteur » | mots inversés | `"égal au moins à la hauteur" is a formula, not 3 m` | à relire |
| 2026-12-27 | Nantes, toutes pages | date et titre de page dans la citation | en-tête du PDF | texte collé | `headers become spaces: same length, same breaks, never inside a quote` | à relire |
| 2026-12-27 | Nantes, zones A et N | aucune règle | chapitre A ou N, avec ses secteurs | code d’une lettre jamais essayé | `get the chapter of their zone, which stops at zone AU` | à relire |
| 2026-12-27 | Nantes, plan des hauteurs | hauteur de l’îlot seule | une ligne le long de la rue autorise plus | ligne dessinée à quelques centimètres de la parcelle | `counts a little off the cadastre (44109 MP 0108), not across the street` | à relire |
| 2026-12-27 | Tours, N 9 | part du bâtiment existant comme emprise du terrain | « 40 % de l’emprise au sol du bâtiment existant » | base du pourcentage | `a share of the existing building is not a share of the plot (Tours)` | à relire |
| 2026-12-27 | Bayonne, N 10.2 et annexe | hauteur de Np, et d’un exemple, pour Nl | « Règle de hauteur secteur Np » ; « Exemple zone UB » | secteur en fin de titre | `a title that ends with "secteur UBp" is not for UBl, nor is a worked example (after Bayonne, N 10)` | à relire |
| 2026-12-27 | Nantes, B.1.2.1 zone A | « hauteur non limitée » pour Acl | « à l’exception des sous-secteurs / Acl » | liste coupée par la fin de ligne | `"n’est pas limitée" is for zone A except Acl, not for Acl` | à relire |
| 2026-12-27 | Nantes, B.1.1.1 | « non réglementée » pour UMb3a | UMb3a a sa propre règle | le plus précis ne remplaçait pas « non réglementé » | `H3: UMb3a does not keep "non réglementée" of UMb, and says both choices` | à relire |
| 2026-12-27 | Nantes, B.1 | rien sur la 1re partie pour UMb à UMe | renvoi au 4.2 de la 1re partie, secteur par secteur | un seul renvoi gardé par article | `H2: the general provisions are sent to for the parcel’s sector too, not only for the first one` | à relire |
| 2026-12-27 | Nantes, B.1.2.1 zone UE | 18 m comme règle d’un autre secteur | « terrain contigu aux secteurs UMd et UMe » | voisin pris pour le secteur visé | `H6: next to UMd or UMe is a case of this very parcel` | à relire |
| 2026-12-27 | Nantes, plan des hauteurs | « <10 » comme hauteur de référence | « <10 » hors tout, « 9 » en moyenne | deux champs confondus | `H4: "<10" is the highest point, "9" the average` | à relire |
| 2026-12-27 | Nantes, B.3.1 | part de toiture solaire comme pleine terre | part de la toiture | pourcentage sans sa base | `M2: the share of a roof with solar panels is not pleine terre; the CBS is to be read` | à relire |
| 2026-12-27 | Saint-Malo, UR 2.3 | « non réglementé » pour toute la zone | une case du tableau, par taille de terrain | tableau lu comme une phrase | `is not "non réglementé" for the zone: it is read in the document (Saint-Malo, UR 2.3)` | à relire |
| 2026-12-27 | Autres villes, zones A et N | chiffres d’un autre sous-secteur | une règle par sous-secteur | secteurs mal attribués : chiffres coupés, article nommé | `no figure and no "non réglementé": the article, to be read in the document` | à relire |
| 2026-12-27 | Nantes, B.1.1.1 | 3 m pour UMb3b, sans l’exception | « Toutefois, le long du boulevard Charles Gautier… » | phrase suivante non rattachée | `S2: the 3 m of UMb3b carries boulevard Charles Gautier and the small setbacks` | à relire |
| 2026-12-27 | Nantes, B.3.1 | 40 % du périmètre comme pleine terre | longueur de façade d’un terrain d’angle | pourcentage sans sa base | `S7: a share of a façade is not a share of green ground (UMcp, UMap)` | à relire |
| 2026-12-27 | Biarritz, UG 10 | 12 m le long d’une avenue comme hauteur du secteur | « Le long de l’avenue de la Milady… » | lieu en tête de phrase ignoré | `Biarritz: a height along one avenue is not the rule of the sector` | à relire |
| 2026-12-27 | Saint-Malo, UC | « 0,60 et 1 mètre » comme emprise | une distance | décimale sans son unité | `Saint-Malo: "entre 0,60 et 1 mètre" is not a share of the ground` | à relire |
| 2026-12-27 | Paris, N.3.3 | « un tiers de l’emprise au sol » comme hauteur | une surface | fraction prise pour une formule de hauteur | `"un tiers de l’emprise au sol" is not a height: the limits on height are to be read` | à relire |
| 2026-12-27 | Aix, 2AU | règles des zones A et N | le titre suivant commence | chapitre trop long | `zone 2AU ends where the rules of zones A and N begin` | à relire |
| 2026-12-27 | Troyes, 1AU | articles des zones 2AU et NE | « B - ZONE 2AU » commence | chapitre trop long | `Troyes: 1AUAA stops before zones 2AU and NE` | à relire |
| 2026-12-27 | Colmar, 1AU | articles de la zone 1AUY | « Chapitre 2 » commence | nom de zone qui débute pareil | `Colmar: 1AUc stops before zone 1AUY` | à relire |
