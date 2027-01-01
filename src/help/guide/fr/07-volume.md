# Le volume

L’étape « Volume » est l’atelier 2D et 3D : dessiner des volumes sur la parcelle, les comparer, voir le soleil et le vent, placer des modèles et des scans. Tout y est « Volume non vérifié au PLU » : l’atelier ne dit jamais qu’un dessin est conforme.

## Ouvrir l’atelier {#volume-open}

Cliquez « Volume » dans la barre des étapes. Il faut une parcelle. Au premier dessin, un volume de départ est posé sur la parcelle. Le dessin s’enregistre de lui-même, pour cette parcelle, sur cet ordinateur.

Les voisins et le terrain viennent de l’IGN et arrivent après quelques secondes. Tant que « Chargement des voisins et du terrain (IGN)… » est écrit, les ombres et les coupes sont incomplètes. Les hauteurs des voisins sont approximatives : un écart de plusieurs mètres est possible. Le cadastre est indicatif, ce n’est pas un bornage.

## L’écran {#volume-screen}

| Zone | Contenu |
|---|---|
| En haut | Outils de dessin, « Mesure », « Annuler », « Rétablir », « Enregistrer », vues « Plan », « 2D + 3D », « 3D », « Vue réaliste », « Coupe » |
| Liste à gauche | Les sujets : volumes, propositions, arbres, modèles, scans, site, données, soleil, analyses, coupe, dessins |
| Au centre | Le plan et la vue 3D |
| À droite | Le détail du sujet choisi |

Dans la vue 3D, `N` en haut à droite et l’échelle en bas à gauche vous repèrent. Le bouton « Vue réaliste » est décrit [plus bas](#volume-google).

## Dessiner {#volume-draw}

| Outil | Touche | Geste |
|---|---|---|
| « Pousser-tirer » | `P` | Tirer un toit pour ajouter des étages, pousser un mur |
| « Rectangle » | `R` | Un coin, puis le coin opposé |
| « Polygone » | `L` | Un coin après l’autre ; fermez sur le premier, avec `Entrée` ou « Fermer la forme » |
| « Déplacer » | `M` | Saisir un volume et le porter |
| « Scinder » | `C` | Deux points d’une ligne qui traverse le volume |
| « Mesurer » | `D` | Distance entre deux points ; angle et surface à plat à partir de trois |
| « Planter » | `A` | Voir [les arbres](#volume-trees) |
| « Étage seul » | `E` | Pousser un mur ne change que l’étage visé |

On dessine sur le sol ou sur un toit, pas sur un mur. Pour une taille exacte, tapez les nombres : ils vont dans la case « Mesure ». Pour un rectangle, écrivez largeur et profondeur, par exemple « 12,50 × 8 », puis `Entrée`. `Échap` annule le tracé en cours.

« Plusieurs », ou `Maj` + clic, choisit plusieurs volumes. « Supprimer » ou la touche `Suppr` retire ce qui est choisi. `Ctrl + Z` annule, `Ctrl + Y` rétablit.

Au doigt, « Fermer la forme » et « Annuler le tracé » remplacent le clavier, et « Tourner la vue » laisse un doigt tourner la caméra.

## Les poignées du volume {#volume-gizmo}

Avec « Pousser-tirer » ou « Déplacer », un volume choisi montre des poignées : flèches rouge et verte pour déplacer, carrés pour étirer, poignée bleue pour monter, arc pour tourner, point blanc sur un angle.

- Tirez une poignée. La valeur exacte s’écrit à côté de la main, avec ce qu’elle a accroché.
- Cliquez une poignée, ou pressez `Entrée` dessus, pour taper une valeur. Le nombre est lu en entier ou refusé.
- Le bouton à trois points ouvre « Réglages du gizmo » : « Axes » (« Volume », « Limite », « Rue », « Nord »), « Pivot », « En tirant » (« Déplacer » ou « Copier »), « En étirant » (« Un sens » ou « Proportions gardées »), « Accrochage ».

Au clavier, `Alt` copie et `Maj` garde les proportions. Les mots « Hors de la parcelle » ou « Limite » près de la main sont des faits sur le dessin, pas un jugement de conformité.

## Les commandes « Modifier » {#volume-commands}

Choisissez un volume : les commandes sont à droite, sous « Modifier » (touche `O`). Une commande est un seul pas à annuler. Un bouton grisé dit au survol ce qui lui manque.

| Commande | Effet |
|---|---|
| « + étage », « − étage » | `Page ↑`, `Page ↓` |
| « Retrait en haut » | Les derniers étages reculent |
| « Toit en pente » | Un ou deux pans, donnés par l’angle ou la hauteur ; « Plat » l’enlève |
| « Cour » | Creuse une cour au milieu |
| « Décaler le contour » | Élargit ou resserre |
| « Dupliquer » | `Ctrl + D` |
| « Répéter » | Copies régulières |
| « Miroir » | Retourne selon un axe |
| « Coller à la limite » | Amène contre le côté le plus proche de la parcelle |
| « Unir » | Un seul volume là où ils se touchent |
| « Creuser les autres » | Le volume choisi creuse ceux qu’il traverse |
| « Aligner », « Espacer » | Range plusieurs volumes |
| « Tout choisir » | `Ctrl + A` |
| « Grouper », « Dégrouper » | `Ctrl + G`, `Ctrl + Maj + G` |

Un toit en pente ne compte pas les combles dans la somme des planchers, et le vent ne voit pas la pente. Un volume posé dessus remet le toit à plat.

## Modifier la forme {#volume-shape}

« Forme » (touche `Tab`) modifie un volume par ses sommets, ses arêtes et ses faces, comme dans Blender. L’outil est à l’essai : « Réglages », « Essais » peut le cacher. Choisissez un volume, dans la vue « 3D » ou « 2D + 3D », puis cliquez « Forme ». Elle marche aussi dans la [vue réaliste](#volume-google), avec les mêmes outils et les mêmes touches. `?`, ou « Touches du mode » en bas du panneau, donne toutes les touches.

| Outil | Touche | Geste |
|---|---|---|
| « Sommets », « Arêtes », « Faces » | `1`, `2`, `3` | Ce que l’on choisit ; `N` passe au suivant |
| « Déplacer » | `G` | Puis `X`, `Y` ou `Z` pour l’axe, un nombre, et `Entrée`. Ou tirez une flèche |
| « Tourner » | `R` | Puis `X`, `Y` ou `Z`, des degrés, et `Entrée`. Ou tirez un anneau |
| « Échelle » | `S` | Puis un nombre (`2` double, `0,5` réduit de moitié) et `Entrée`. `X`, `Y` ou `Z` pour un seul sens. Ou tirez un carré |
| « Extruder » | `E` | Tire une face, ou la creuse avec une valeur négative. Un toit plat s’accroche aux étages entiers |
| « Décaler » | `I` | Dessine une face plus petite dans la face choisie |
| « Couper » | `Ctrl + R` | Ajoute des arêtes tout autour du volume |
| « Chanfrein » | `Ctrl + B` | Remplace une ou plusieurs arêtes par une bande plate. « Facettes » (`↑`, `↓`) en met plusieurs : l’angle devient presque rond |
| « Glisser » | `G` `G` | Fait glisser un sommet ou une arête le long des arêtes voisines, sans déformer les façades. `−` ou « Autre sens » change de côté |
| « Couteau » | `K` | Trace une ligne sur les faces, d’une arête à l’autre. Refermée sur son premier point, elle dessine une fenêtre |
| « Couper par un plan » | bouton | Coupe tout le volume, « En travers » (`X`), « En long » (`Y`) ou « De niveau » (`Z`) |
| « Séparer » | `P` | Après une coupe, chaque morceau devient un volume, avec au moins un étage : des combles coupés seuls comptent alors dans les planchers |
| « Relier » | `J` | Trace une arête entre deux sommets d’une même face |
| « Fusionner » | `M` | Réunit les sommets sur le dernier choisi, cerclé |
| « Supprimer » | `X` ou `Suppr` | Enlève des sommets ou des arêtes ; les faces voisines se referment. Plusieurs faces voisines deviennent une seule |
| « Boucle » | `Alt` + clic | Choisit les arêtes qui font le tour |
| « Cadre » | `B` | Choisit dans un rectangle |

Un outil grisé dit ce qu’il faut choisir d’abord : passez dessus, ou touchez-le.

Dans le panneau de droite :

- « Dernière action » garde la valeur du dernier geste. Changez-la : Polis refait le geste avec la nouvelle valeur. Elle reste vide après un geste sans valeur, comme « Relier » ou « Supprimer ».
- « Plusieurs », « Cadre », « Boucle », « Même hauteur » et « À travers » aident à choisir.
- « Point sur l’arête » ajoute un sommet au milieu d’une arête. « Dernière action » donne ensuite sa distance depuis le bout marqué « 0 ».
- « Compter un étage de plus » apparaît quand un étage qui n’est pas compté a toute sa hauteur sur la moitié du plan au moins.

- « Est », « Nord » et « Hauteur » donnent la place du milieu de ce qui est choisi. Tapez une valeur pour l’y mettre.
- « Mettre de niveau » met tout ce qui est choisi à une même hauteur, la moyenne.
- « Changer le pli » plie une face à quatre coins selon son autre diagonale. Polis ajoute un pli quand une face ne peut plus rester plate, et l’enlève quand elle l’est de nouveau.
- « Glisser », « Couteau », « Couper par un plan » et « Séparer » sont dans ce panneau, pas dans la ligne d’outils.

Un volume posé sur un toit plat le suit. S’il ne peut plus y rester posé, Polis le dit.

Pour un plan penché, choisissez d’abord trois sommets : « Couper par un plan » passe par les trois.

« ‹ Volumes », `Tab` ou `Échap` ramène aux volumes. Exemples :

- **Un faîtage** : coupez le toit au milieu, puis montez l’arête nouvelle.
- **Une façade penchée** : choisissez l’arête du haut, puis déplacez-la en travers.
- **Un toit à une pente** : choisissez l’arête du haut d’un côté, puis montez-la.
- **Une terrasse creusée** : « Décaler » le toit de `1`, puis « Extruder » de `-1`.
- **Un angle coupé** : choisissez l’arête verticale du coin, puis « Chanfrein ».
- **Un angle arrondi** : le même chanfrein, avec 6 « Facettes ».
- **Une fenêtre en creux** : « Couteau », quatre points sur la façade, puis le premier. Choisissez sa face (`3`), puis « Extruder » de `-0,3`.
- **Un bâtiment en deux volumes** : « Couper par un plan », cliquez, puis « Séparer ».

Un volume à toit en pente s’ouvre avec son faîtage et ses pentes. Au premier changement, le toit devient une partie de la forme : ses réglages de pente ne s’appliquent plus.

**La forme fait partie du projet.** Elle est enregistrée avec lui, dans le fichier `.polis` et dans chaque proposition. « Annuler » et « Rétablir » marchent comme ailleurs. Une version de Polis plus ancienne refuse d’ouvrir un projet qui contient une forme, et demande la mise à jour.

- Le plan, les coupes, les ombres, le DXF et les surfaces lisent la vraie forme. Les surfaces comptent les étages du volume, coupés dans la forme ; ce qui dépasse le dernier étage n’est pas compté.
- Le vent et l’eau la voient comme un bloc droit. Le terrain suit le contour du volume simple.
- Une forme se déplace, se tourne, s’étire, se copie et se retourne en miroir. Les autres commandes (étages, cour, scinder, unir, toit en pente) sont refusées, avec la raison.
- « Revenir au volume simple » reprend les étages droits, avec un toit plat. « Annuler » rend la forme, et avant elle le toit en pente.

## Les mesures {#volume-figures}

Le détail donne, par volume, « Niveaux », « Hauteur d’étage », les « Murs » réglables au centimètre, « Décroché » sur un mur et « Séparer le dernier étage ». Pour l’ensemble : « Hauteur », « Emprise dessinée », « Somme des planchers », le détail par étage et « Sol fini (NGF) ». Avec [plusieurs plateformes](#volume-levels), la hauteur part de la plus basse.

Ce sont des surfaces brutes du dessin : ni la surface de plancher réglementaire, ni une capacité. Polis signale un bâtiment qui dépasse la parcelle. « Repartir d’un rectangle » et « Tout effacer » demandent une confirmation.

« Cas d’essai de recul » applique une règle inventée pour essayer l’outil. Ce n’est pas le PLU de la parcelle : ne la reprenez nulle part.

**À l’essai : le recul dessiné.** « Réglages », « Essais », « Volume : recul dessiné au sol et sur le bâtiment ». Affichez le cas d’essai, puis cliquez sur le plan les limites où l’appliquer. Dans la vue 3D, une bande hachurée montre au sol la distance demandée, et ce qui est trop proche se colore sur le bâtiment. Chaque limite a son étiquette, par exemple « Manque 2,00 m ». Touchez-la pour voir la limite inclinée de ce côté ; touchez-la encore pour la cacher.

**« Recul du PLU » : vos règles retenues.** Dans le même essai, ouvrez « Recul du PLU ». Choisissez « Limites sur voie » ou « Limites séparatives », puis cliquez sur le plan les limites concernées. Polis dessine en trait plein la distance que vous avez retenue dans « Règles », avec l’article et la citation. Les tirets restent réservés au cas d’essai ; un seul des deux s’affiche à la fois.

**Le recul dans « Coupe ».** La coupe sous les vues, et la feuille « Dessins à l’échelle », montrent la limite demandée, son article et ce qui manque « sur cette coupe » : ce chiffre peut être plus petit que celui de la maquette, qui vaut pour tout le bâtiment. Ce qui est trop proche est hachuré en rouge ; quand la règle dépend des baies, seul le mur visé est en rouge. La distance est mesurée d’équerre à la limite : sur une coupe en biais, le trait paraît plus loin. Dans la vue 3D, les étiquettes sont raccourcies, touchez-en une pour la lire en entier ; celles des limites enlevées par la coupe disparaissent.

- Sans règle retenue, l’étiquette dit « Non déterminé » et rien n’est dessiné.
- Polis dessine une distance fixe. Une règle comme « H/2 » n’est pas calculée : lisez la citation quand l’étiquette porte « à lire ».
- Si la règle dépend des baies, « Baies des murs » apparaît. Choisissez « Baies de pièces principales », « Autres baies » ou « Sans baie », puis touchez les murs dans la vue 3D ; une seconde touche enlève. Seuls les murs visés par la règle sont comparés, sur toute leur longueur. Un mur proche et non marqué donne « À préciser ». Les baies restent avec le volume ; après un découpage, il faut les redire.
- Si l’article permet de construire en limite, un mur posé sur la limite peut être permis même si l’étiquette dit « Manque ».
- Aide à la décision, pas un avis juridique.

## Le bâtiment et la pente {#volume-terrain}

« Terrain · essai » est dans le détail du projet, à droite, au-dessus de « Modifier ». Il montre combien de terre votre bâtiment déplace, et quels murs il demande. C’est un essai : « Réglages », « Essais » permet de le cacher.

1. À « Comment le bâtiment rencontre-t-il la pente ? », choisissez « Terrasser ». « Aucun » laisse le terrain naturel.
2. Choisissez le « Sol (hypothèse) ». Il limite la raideur des talus. « Inconnu » ne limite rien, et aucun talus n’est alors jugé.
3. Déplacez le bâtiment : le sol, les talus et les mètres cubes suivent.

Polis rend le sol plat sous le bâtiment et autour, puis rejoint le terrain naturel par des talus. Là où un talus n’a pas la place de finir avant la limite de la parcelle, un mur apparaît. Sur la maquette, la terre creusée (« Déblai ») est en jaune, la terre apportée (« Remblai ») en rouge, avec des hachures en sens contraire.

| Réglage | Effet |
|---|---|
| « Plat autour du bâtiment » | Largeur de sol plat au pied des murs |
| « Talus de remblai », « Talus de déblai » | Longueur du talus pour 1 m de haut : plus le nombre est grand, plus la pente est douce |
| « D’un seul tenant », « En paliers » | Une seule pente, ou de petits talus séparés par des parties plates, qui prennent plus de place |
| « Fixe », « Au milieu » | Le niveau ne change pas, ou suit le milieu du terrain sous le bâtiment |
| « Sol fini (NGF) » | Le niveau, tapé à la main |

### Un niveau par volume {#volume-levels}

Un bâtiment en plusieurs volumes peut descendre la pente en gradins. À « Niveaux », « Un par volume » donne à chaque volume sa plateforme, au milieu de son terrain. « Un seul » les remet tous au même niveau.

- **Lire les niveaux** : l’altitude de chaque plateforme est écrite sur la maquette et dans la liste des volumes, avec l’écart depuis le ±0,00 du projet, par exemple « −1,50 ».
- **« Caler les étages »** : entre deux volumes qui se touchent et qui ont la même hauteur d’étage, l’écart devient un nombre entier d’étages ou de demi-étages. « Libre » laisse chaque plateforme exactement au milieu.
- **Régler un seul volume** : choisissez-le, puis « Au milieu », « Au sol, fixe » ou « En l’air » (sur pilotis), ou tapez « Son sol (NGF) ». Une hauteur tapée ne suit plus la pente.
- **Volumes groupés**, ou qui portent le même volume : ils gardent un seul niveau.

Avec des niveaux différents, moins de terre bouge, mais des murs apparaissent entre les plateformes. Regardez toujours les deux.

### Proposer des solutions {#volume-propose}

« Proposer des solutions » cherche des niveaux pour le dessin tel qu’il est. Chaque carte donne la terre creusée et apportée, les murs et le nombre de points à justifier. Touchez une carte pour voir la solution sur la maquette, puis « Garder » ou « Revenir ». Une solution gardée s’annule d’un geste, et son niveau devient fixe.

| Carte | Ce qu’elle cherche |
|---|---|
| « Équilibré » | Autant de terre creusée qu’apportée |
| « Sans mur en limite », ou « Mur le plus bas en limite » | Pas de mur au bord de la parcelle, sinon le plus bas |
| « Le moins de terre » | Le plus petit volume déplacé |
| « En paliers » | L’équilibre, avec des talus coupés de parties plates |
| « En gradins » | Chaque volume au milieu de son terrain, puis le tout ajusté |
| « En bougeant : moins de terre », « En bougeant : moins de mur » | Une autre place, si vous avez coché « Le bâtiment peut glisser » ou « Le bâtiment peut tourner » |

Deux cartes qui reviennent au même sont réunies, et une carte sans intérêt n’apparaît pas. L’ordre des cartes n’est pas un classement. Elles comparent la terre et les murs seulement : ni la lumière, ni l’usage, ni les règles du PLU.

### Couper un volume en gradins {#volume-slices}

Un bâtiment long tout d’un bloc demande beaucoup de terre. Choisissez-le, puis « Couper un volume en gradins » : Polis montre ce volume en 2, 3 ou 4 morceaux égaux, coupés d’équerre, chacun à son niveau. Les cartes s’utilisent comme les autres, et la phrase au-dessus donne la terre du volume sans le couper.

- Un morceau mesure 6 m de long au moins : c’est une hypothèse de Polis. Pour une autre coupe, utilisez « Scinder ».
- Les autres volumes ne bougent pas. Les morceaux quittent leur groupe.
- Un volume avec une cour, un toit en pente ou un autre volume posé dessus n’est pas coupé : Polis dit pourquoi.
- Si la pente est trop faible pour des étages calés, essayez « Libre » dans « Caler les étages ».

### Vérifier que c’est vraisemblable {#volume-earth-check}

« Vraisemblance du terrassement » passe en revue talus, murs, limites de la parcelle et risques connus du site. Touchez une ligne : elle dit pourquoi, nomme sa source et montre l’endroit sur la maquette.

| Mot | Sens |
|---|---|
| « plausible » | Dans les limites que Polis connaît, si le sol est bien celui que vous avez choisi |
| « à justifier » | À étudier avant d’aller plus loin ; ce n’est pas une interdiction |
| « non déterminé » | Il manque une donnée, souvent le sol |

« Plausible » ne veut pas dire stable. Polis ne vérifie ni la stabilité, ni l’eau dans le sol à l’endroit exact, ni les fondations des voisins, ni les escaliers et l’accès en fauteuil entre les niveaux. Un mur ou un haut talus demande une étude de sol. La [méthode](#methods-earth) dit ce qui est compté.

> L’erreur courante : lire la hauteur du bâtiment depuis le ±0,00 et la comparer au PLU. Avec plusieurs plateformes, la hauteur de l’ensemble part de la plus basse. Un règlement peut partir d’ailleurs, par exemple du terrain naturel : lisez sa définition de la hauteur.

## Propositions et arbres {#volume-variants}

### Plusieurs propositions {#volume-compare}

L’étape **« Études »** montre toutes vos propositions côte à côte. L’étape « Volume » garde un seul dessin, celui que vous développez.

- **Trois images, au choix pour toutes les cartes.** « Plan masse » : vu du ciel, nord en haut, avec les ombres. « Coupe » : toutes coupées sur la même ligne, au même niveau. « Vue piéton » : toutes vues du même endroit, à hauteur des yeux. Le cadre, l’échelle, le jour et l’heure sont les mêmes pour toutes. « 21 mars », « 21 juin » et « 21 déc. » changent le jour des ombres.
- **« Nouvelle »** part du terrain vide. **« Dupliquer »** copie la proposition choisie : faites-le avant de prendre une autre direction.
- **« Idée » et « Critique »** : ce que la forme cherche, et ce qui en a été dit. Ces textes sont enregistrés avec le projet.
- **« Ouvrir »** affiche la proposition dans l’atelier, avec tous ses outils. « Études », dans la colonne des étapes, ramène au mur. L’idée se lit aussi sur la carte.
- **« Changer de point de vue »** : touchez l’endroit où se tient le piéton, puis glissez vers ce qu’il regarde. **« Déplacer la ligne »** ouvre la coupe.
- **« Tableau »** : les mêmes mesures pour toutes, une ligne par proposition, dans l’ordre où elles ont été faites. En haut, « À lire à côté » rappelle le brief et les règles que vous avez retenues ; leur citation et leur lien sont sous le tableau. Polis ne coche rien, ne classe rien et ne dit pas si une proposition respecte une règle.
- **« Calculer le soleil pour toutes »** : les heures de soleil au sol, sur la parcelle et à moins de 20 m autour, pour le jour choisi en bas. « Arrêter » garde ce qui est déjà calculé. Les résultats sont enregistrés avec le projet, pour quatre jours au plus. Si le dessin ou le site a changé depuis, le chiffre est marqué « à recalculer ». « Incomplet » : les arbres ou le relief lointain n’ont pas été récupérés, recalculez plus tard. C’est une moyenne sur le sol resté libre : lisez-la avec « Sol laissé libre ».
- **Comparer en 3D** : cochez deux cartes, puis « Comparer ».
- **« Vos critères »** : six au plus, dans vos mots, par exemple « La cour est calme ». Pour chacun, la proposition choisie reçoit « Atout », « Réserve » ou rien, et quelques mots. « Tableau » les montre tous ensemble. Polis ne les compte pas.
- **« Retenir… »** : dites pourquoi celle-ci, ce qu’elle fait moins bien, et ce qu’il faut reprendre d’une autre. Cochez « Copier dans « Volume » » pour la développer ; la proposition reste comme elle a été jugée. Si « Volume » a déjà son propre dessin, la case n’est pas cochée ; en la cochant, l’ancien dessin va dans la corbeille. « Modifier les raisons » et « Retirer le choix » restent possibles. Des raisons commencées vous attendent si vous allez lire une règle, tant que la fenêtre reste ouverte. « Rétablir » rend ce qui vient d’être effacé. Pour supprimer la proposition retenue, retirez d’abord le choix.

Le choix et les raisons vont dans le [dossier d’analyse](#write-document), partie « Études formelles ».

**À deux, à la table tactile.** Allumez « Table ». « Demi-tour » tourne tout le mur, images et textes, vers la personne en face ; touchez-le de nouveau pour revenir. Le panneau de droite reste du même côté. Une façon de faire :

1. Chacun regarde le mur et dit, sans toucher, ce qu’il retient de chaque proposition.
2. Écrivez ensemble trois ou quatre critères, avant de juger.
3. Jugez les propositions une par une. L’un lit et parle, l’autre écrit ; échangez les rôles à la moitié. Une seule personne touche l’écran à la fois.
4. Regardez « Tableau », puis retenez une proposition et écrivez pourquoi.

> L’erreur courante : choisir d’abord, puis écrire des critères qui donnent raison à ce choix.

Les images sont redessinées à partir des dessins : elles ne sont jamais en retard. Elles viennent de la maquette de Polis, jamais de la vue Google.

> L’erreur courante : comparer directement « Planchers bruts dessinés » et la surface de plancher du brief. La seconde se compte à l’intérieur des façades, avec des déductions. De même, « Sol laissé libre » n’est pas de la pleine terre.

Dans l’atelier, la liste à gauche donne les mêmes propositions :

Avant de développer un volume, essayez plusieurs formes. « Propositions », dans la liste à gauche, montre le dessin « Volume » et vos propositions numérotées, avec leur hauteur et la somme de leurs planchers.

- **Dupliquer** : une copie du dessin affiché. Faites-le avant de prendre une autre direction : l’original est gardé.
- **Partir de rien** : le même site, sans volume.
- **Touchez une proposition** pour l’afficher. Ce que vous dessinez est enregistré dans celle-là. Son nom reste en haut de l’atelier.
- **Comparer** : la vue est coupée en deux, avec la même caméra, la même date et la même heure, et un tableau des écarts. Choisissez l’autre dessin avec « Comparer avec ». Les heures de soleil n’y sont que si elles ont été calculées pour les deux, le même jour ; sinon « non calculé ».
- **Reprendre dans « Volume »** : « Volume » devient une copie de la proposition affichée, qui ne change pas. Le dessin que « Volume » avait va dans la corbeille.
- **Supprimer** : la proposition va dans la « Corbeille » du projet. « Reprendre » la remet dans la liste. « Vider la corbeille » efface pour toujours.

Un projet garde 12 propositions, moins si elles sont très détaillées. « Annuler » ne remonte pas au-delà du dernier changement de dessin. Polis ne classe pas les propositions et ne dit pas laquelle est la meilleure.

Les variantes A et B d’un projet plus ancien deviennent les propositions 1 et 2. Une version de Polis plus ancienne ne peut pas ouvrir un projet qui a des propositions : elle demande la mise à jour.

Chaque dessin a ses volumes, ses arbres, son niveau de sol fini et ses plateformes. Les bâtiments enlevés, les règles, les modèles importés et la façon de terrasser sont communs à tous.

### Arbres {#volume-trees}

« Planter » : un toucher au sol plante, un toucher sur un arbre planté le choisit, un glissement le déplace. Une fois l’arbre planté, pas besoin de « Planter » : avec « Pousser-tirer » ou « Déplacer », ou sur le plan, touchez-le pour le choisir. Un cercle de couleur l’entoure et le panneau s’ouvre pour changer l’essence, la hauteur et la couronne. Glissez-le pour le déplacer ; « Supprimer » (ou `Suppr`) le retire. « Annuler » revient en arrière. Les arbres existants ne se modifient pas. Une case vide de hauteur ou de couronne veut dire « taille supposée » : un ordre de grandeur, pas une donnée. Les arbres plantés sont en bleu.

« Arbres existants » montre les arbres connus, leurs essences et les protections publiées. Des arbres privés manquent souvent. Ce que chaque protection impose est dans le document : lisez-le.

## Le site autour {#volume-site}

Dans « Bâtiments et terrain », choisissez « Au clic » : « Lire son toit », « Enlever ce bâtiment », « Enlever ceux de sa parcelle » ou « Enlever ceux qui se touchent », puis « Choisir sur le plan ou la 3D ». Le bâtiment existant de la parcelle est enlevé d’office ; « Revoir » le remet. Un second clic sur un bâtiment enlevé le remet.

« Transports » ajoute lignes et arrêts. « Données sur la maquette » colore la maquette avec un thème à la fois : bâtiments, habitants, air et bruit, sol et eau, règles du plan. Le gris hachuré veut dire donnée absente, jamais zéro. Blanc ne veut pas dire « aucun risque ». « Rendu et images » choisit « Étude » ou « Maquette », puis « Enregistrer l’image » ou « Ajouter au dossier d’analyse ».

## Soleil, vent et climat {#volume-sun}

« Soleil, vent et climat » règle la date et l’heure, en heure légale, et propose sous « Carte sur le site » :

| Carte | Ce qu’elle dit |
|---|---|
| « Heures de soleil possibles, ce jour » ou « saison ou année » | Soleil direct si le ciel est clair |
| « Part de ciel visible » | Ce que voit un point ; pas la lumière d’une pièce |
| « Rayonnement reçu (kWh/m²) » | Sans la lumière renvoyée par sol et façades |
| « Confort : soleil ou ombre (heure choisie) » | Estimation de jour, pour comparer deux lieux à une heure |

« Montrer » compare « Avec le projet », « État actuel » et « Parcelle vide », ou leur différence. « Compter les arbres » les ajoute. Lisez « Méthode, hypothèses et sources ».

Ce sont des calculs de Polis, pas une étude réglementaire d’ensoleillement, ni un rendement photovoltaïque. La météo vient d’une station ou d’un modèle, pas de la parcelle. Aucune carte de confort la nuit, ni quand le vent pèse autant que le soleil.

## Analyses du site {#volume-analyses}

« Analyses du site », puis « Choisir une analyse… » : vent entre les immeubles, chemin de l’eau, soleil sur façades et toits, vues, chemin à l’ombre, forme du quartier, rues, vivre à pied, garder ou démolir, sol et plantes, relevé. Une seule colore la maquette à la fois. Ce sont des calculs approchés, à comparer entre eux, pas des études.

## Coupe et dessins à l’échelle {#volume-section}

« Coupe » (ou « Couper le site ») ouvre la coupe de A à A’. Tirez A, A’ ou la ligne, sur le plan ou sur la maquette, ou tapez « Longueur » et « Direction ». `Alt` empêche l’accrochage aux limites. « Coupe précédente » revient d’un geste ; `Ctrl + Z` ne la touche pas. « Regarder de l’autre côté », « Face à la rue » et « Hauteurs » (multipliées) changent la lecture.

« Dessins à l’échelle » produit « Plan masse » ou « Coupe » sur feuille A4 ou A3, à l’échelle choisie, avec cartouche et « Une seule encre » si voulu. « Imprimer ou PDF » ou « SVG ». À l’impression, gardez 100 %. « Exporter en DXF » donne parcelle, voisins, terrain et volume en mètres pour Rhino ou AutoCAD.

## Importer un modèle {#volume-import}

Sous « Modèles importés », « Importer un modèle… » ou déposez le fichier sur la vue 3D : `.3dm` (Rhino), `.blend`, `.glb`, `.gltf` ou `.obj`, 100 Mo au plus, dix modèles au plus par parcelle. Pour un `.blend`, Blender doit être installé sur l’ordinateur ; sinon exportez en `.glb`.

Coordonnées Lambert-93 ou repère du DXF de Polis : le modèle se place seul. Sinon il est centré sur la parcelle : réglez « Vers l’est », « Vers le nord », « Rotation », « Hauteur du pied », « Unité du fichier » et « Axe vertical ». Vérifiez les dimensions : un `.obj` ne dit ni son unité ni son axe. Dans Rhino, enregistrez en mode Ombré, sans « Save small ». « Supprimer ce modèle » ne touche pas votre fichier.

## Scans 3D {#volume-scan}

« Scan 3D », puis « Ouvrir un scan… » : splats gaussiens en `.ply` ou `.sog`. Un nuage de points ou un maillage est refusé. Le scan reste sur cet ordinateur et n’entre pas dans le fichier `.polis`, seulement son nom, son placement et ses découpes. Ne mettez pas de nom de personne dans le nom du fichier.

Le scan sert à regarder, jamais à mesurer : règles, soleil, plan, coupe et exports l’ignorent. Placez-le avec « Vers l’est », « Vers le nord », « Pied du scan » et « Rotation », et mettez-le à l’échelle avec « Échelle par une distance… » en donnant une longueur connue. « Découper le scan » retire ce qui gêne sans modifier le fichier. « Hauteur incertaine, vérifiez » demande de comparer le pied des murs avec les blocs.

## La vue réaliste de Google {#volume-google}

« Vue réaliste » montre votre volume dans la ville 3D de Google, par CesiumJS. Il faut votre propre clé Cesium ion : « Réglages », « Clé Cesium ion », avec l’accès aux « Google Photorealistic 3D Tiles ». La clé n’est envoyée qu’à Cesium, à l’ouverture de la vue. Chaque ouverture compte ; le bouton montre le compte du mois et vous fixez une limite. Une ouverture dure environ trois heures.

C’est pour regarder seulement. Les conditions de Google interdisent d’en mesurer, recopier ou tracer l’image, de la mettre dans un document, ou de la montrer à côté d’une autre carte. Ne faites pas de capture d’écran pour vos planches. Les mesures ne portent que sur vos volumes, la parcelle et les bâtiments de l’IGN.

Vous pouvez y modifier le volume, aussi par ses sommets, arêtes et faces avec [« Forme »](#volume-shape), choisir « Voisins jusqu’à », « Qualité », « Mon volume », « Vider la parcelle », « Marge autour » et « Décalage vertical », puis « Retour à l’atelier ». Hors de France continentale, les altitudes peuvent ne pas être calées : la parcelle et le volume ne sont alors pas affichés.
