# Nouveautés de Polis

## 0.7.1

Licence : usage éducatif et non commercial seulement (voir le fichier LICENSE).

### Amélioré

- **Arbres plantés** : touchez un arbre planté, sur le plan ou en 3D, pour le déplacer, changer son essence et sa taille, ou le supprimer, sans reprendre « Planter ».
- Le formulaire de l’arbre n’apparaît plus deux fois dans le panneau.

### À savoir

- Les arbres existants (ville, OpenStreetMap, LiDAR) ne se modifient pas.
- Essayé à la souris seulement : pas encore avec les doigts ni sur une vraie table tactile. Dans « Vue réaliste », l’arbre choisi n’a pas de cercle de couleur.

Si vous avez déjà Polis sous Windows ou Linux, il vous propose cette version quelques secondes après son ouverture. Vos projets et vos réglages sont gardés.

### Installer

| Votre ordinateur | Fichier |
|---|---|
| Windows | `Polis-Windows.exe` |
| Mac récent (puce Apple M1 ou plus) | `Polis-Mac-Apple.dmg` |
| Mac Intel (**ouverte en test automatique, pas encore essayée sur un vrai Mac Intel**) | `Polis-Mac-Intel.dmg` |
| Linux | `Polis-Linux.AppImage` |

Polis n’est pas signé : votre ordinateur affiche un avertissement la première fois.

- **Windows** : cliquez « Informations complémentaires », puis « Exécuter quand même ».
- **Mac** : glissez Polis dans Applications et ouvrez-le. Après le refus, allez dans Réglages Système, « Confidentialité et sécurité », puis cliquez « Ouvrir quand même ».
- **Linux** : rendez le fichier exécutable, puis ouvrez-le.

### Limites sur Mac et Linux

- **La version pour Mac Intel n’a pas encore été essayée sur un vrai Mac Intel** : elle s’est ouverte avec la carte en test automatique, sur un Mac à puce Apple. Si elle ne marche pas chez vous, dites-le nous.
- La clé Cesium, celles de l’assistant et celles des fonds de carte ne sont pas enregistrées : il faut les redonner à chaque ouverture.
- Les fichiers Blender (`.blend`) ne s’importent que sous Windows.
- Les autres versions sont construites et ouvertes automatiquement, mais personne ne les a encore utilisées pour un vrai travail.

## 0.7.0

Licence : usage éducatif et non commercial seulement (voir le fichier LICENSE).

### Nouveau, à l’essai

Ces deux essais sont éteints au départ : « Réglages », puis « Essais ».

- **À l’essai : le plan IGN dessiné (vectoriel)**, à la place des images : plus léger à charger, net de près. Éteint au départ : « Réglages », « Essais ». Si l’IGN ne répond pas, les images reviennent. Les sens uniques et l’ombre des bâtiments n’y sont pas.
- **À l’essai : le recul dessiné autrement**, dans « Volume », « Cas d’essai de recul » : une bande hachurée au sol, la partie du bâtiment trop proche en couleur, et une étiquette par limite (« Manque 2,00 m »). Touchez une étiquette pour voir la limite inclinée. Éteint au départ : « Réglages », « Essais ». Le cas d’essai, inventé, est en tirets. **« Recul du PLU »** dessine en trait plein les reculs que vous avez retenus dans « Règles », avec leur article et leur citation : indiquez sur le plan les limites sur voie et les limites séparatives. Sans règle retenue, Polis écrit « non déterminé » et ne dessine rien. Quand la règle dépend des baies (« façade comportant des baies… »), touchez dans la vue 3D les murs qui en ont : seuls ceux-là sont comparés à la distance. Les étiquettes de recul ne se posent plus sur les niveaux du sol. Dans « Coupe », le recul est aussi dessiné sur la coupe et sur sa feuille imprimée, avec l’article ; les étiquettes restent à l’écart des poignées, et la limite touchée se voit à travers les volumes.

### Corrigé

- **Lisibilité** : sur une coupe courte les cotes ne se recouvrent plus, et en 3D les niveaux du sol restent hors du message d’aide.
- **« Volume »** s’ouvre même si un toit en pente enregistré est illisible : il devient un toit plat, et Polis le dit.
- **Document d’analyse** : plusieurs servitudes ou prescriptions sont maintenant une liste, et une longue ligne continue sur la colonne ou la page suivante au lieu d’être coupée en bas. Les accents mal codés à la source (« CafÃ©-bar ») sont réparés.

### À savoir

- **Un recul dessiné n’est pas un avis juridique.** Polis ne compare que la distance que vous avez retenue, mesurée depuis le cadastre, précis à 1 à 3 m près. Une règle comme « H/2 » n’est pas calculée.
- Les deux essais n’ont pas encore été utilisés sur une vraie table tactile.
- Un Polis plus ancien ouvre vos projets, mais il oublie les baies marquées sur les murs s’il enregistre. Mettez tous vos ordinateurs à jour.

Si vous avez déjà Polis sous Windows ou Linux, il vous propose cette version quelques secondes après son ouverture. Vos projets et vos réglages sont gardés.

### Installer

| Votre ordinateur | Fichier |
|---|---|
| Windows | `Polis-Windows.exe` |
| Mac récent (puce Apple M1 ou plus) | `Polis-Mac-Apple.dmg` |
| Mac Intel (**ouverte en test automatique, pas encore essayée sur un vrai Mac Intel**) | `Polis-Mac-Intel.dmg` |
| Linux | `Polis-Linux.AppImage` |

Polis n’est pas signé : votre ordinateur affiche un avertissement la première fois.

- **Windows** : cliquez « Informations complémentaires », puis « Exécuter quand même ».
- **Mac** : glissez Polis dans Applications et ouvrez-le. Après le refus, allez dans Réglages Système, « Confidentialité et sécurité », puis cliquez « Ouvrir quand même ».
- **Linux** : rendez le fichier exécutable, puis ouvrez-le.

### Limites sur Mac et Linux

- **La version pour Mac Intel n’a pas encore été essayée sur un vrai Mac Intel** : elle s’est ouverte avec la carte en test automatique, sur un Mac à puce Apple. Si elle ne marche pas chez vous, dites-le nous.
- La clé Cesium, celles de l’assistant et celles des fonds de carte ne sont pas enregistrées : il faut les redonner à chaque ouverture.
- Les fichiers Blender (`.blend`) ne s’importent que sous Windows.
- Les autres versions sont construites et ouvertes automatiquement, mais personne ne les a encore utilisées pour un vrai travail.

## 0.6.0

Licence : usage éducatif et non commercial seulement (voir le fichier LICENSE).

### Nouveau : « Études », plusieurs propositions puis un choix

- **Nouvelle étape « Études »**, entre « Brief » et « Volume » : toutes les propositions côte à côte, en plan masse, en coupe ou vues par un piéton. Même cadre, même échelle, même jour et même heure pour toutes.
- Chaque proposition a son **« Idée »** et sa **« Critique »**, enregistrées avec le projet. Le point de vue du piéton l’est aussi.
- **« Tableau » dans « Études »** : hauteur, emprise, sol laissé libre, planchers, déblai et remblai, soleil au sol, sur une ligne par proposition. Le brief et les règles retenues se lisent à côté, avec leur citation. Polis ne coche rien et ne classe rien.
- **« Calculer le soleil pour toutes »** : le même jour pour toutes, l’une après l’autre ; le calcul s’arrête et se reprend. Les résultats restent avec le projet. Un dessin changé depuis est marqué « à recalculer ». « Comparer » et l’assistant lisent les mêmes chiffres.
- **Vos critères** : six au plus, écrits par vous. Chaque proposition reçoit « Atout », « Réserve » ou rien, avec quelques mots. Polis ne les compte pas.
- **« Retenir… »** : dites pourquoi celle-ci, ce qu’elle fait moins bien, ce qu’il faut reprendre d’une autre. « Volume » peut en recevoir une copie ; la proposition reste comme elle a été jugée.
- **« Études formelles » dans le dossier d’analyse** : toutes les propositions en plan et en coupe, leurs mesures, les critères, les critiques et le choix.
- **À la table** : « Demi-tour » tourne tout le mur des « Études » vers la personne en face, et les textes des cartes sont plus grands.
- « Études » et « Volume » ouvrent chacune leur dessin : « Volume » garde celui que vous développez.
- **Plusieurs propositions par projet**, à la place des variantes A et B : 12 au plus. « Dupliquer » ou « Partir de rien », nommer, afficher, supprimer. Chacune garde ses volumes, ses arbres, son niveau de sol et son « Annuler ».
- **« Comparer »** met côte à côte deux dessins au choix.
- **« Reprendre dans « Volume » »** copie une proposition dans le dessin du projet. Ce qui est supprimé ou remplacé va dans la « Corbeille » du projet.
- Les variantes A et B d’un projet existant deviennent les propositions 1 et 2.

### Nouveau : « Forme » va plus loin

- **« Forme » construit** : « Extruder » (`E`), « Décaler » (`I`), « Chanfrein » (`Ctrl + B`), « Relier » (`J`), « Fusionner » (`M`), « Supprimer » (`X`) et « Point sur l’arête ».
- **« Forme » affine** : « Glisser » (`G` deux fois) le long des arêtes, « Chanfrein » sur plusieurs arêtes et en plusieurs « Facettes » pour arrondir, « Couteau » (`K`) pour tracer une ligne ou une fenêtre sur une face.
- **« Couper par un plan » et « Séparer »** (`P`) : un volume devient deux volumes ou plus, chacun avec ses étages.
- **« Forme » dans la vue réaliste** : les mêmes outils, les mêmes touches et le même panneau, sur la ville de Google.
- **À la table** : les poignées de « Forme » sont plus grandes, et « Demi-tour » tourne aussi la vue réaliste.
- **Toutes les touches** dans « Aide », « Raccourcis du clavier », rangées par partie. `?` les ouvre dans « Forme ».
- **« Dernière action »** : la valeur du dernier geste reste dans le panneau, et se corrige sans recommencer.
- Un toit plat tiré avec « Extruder » ajoute des étages entiers. « Compter un étage de plus » compte celui qui tient sous un toit monté autrement.
- **« Forme » tourne, étire et met de niveau** : « Tourner » (`R`) avec des anneaux, « Échelle » (`S`) avec des carrés, « Mettre de niveau », et la place exacte de ce qui est choisi (« Est », « Nord », « Hauteur »).
- **Un volume à toit en pente s’ouvre dans « Forme »**, avec son faîtage et ses pentes.
- « Changer le pli » plie une face selon son autre diagonale. Un pli disparaît quand la face est de nouveau plate.

### Corrigé

- Avec une forme et deux cours alignées, la coupe pouvait être fausse. Un bâtiment en H ou en croix pouvait être refusé sans raison.

### À savoir

- **Un projet qui a des propositions ne s’ouvre pas dans un Polis plus ancien**, 0.5.1 compris : il demande la mise à jour. Mettez d’abord tous vos ordinateurs à jour.
- « Demi-tour » et le travail à deux dans « Études » ont été essayés avec des doigts simulés, pas encore sur une vraie table tactile.
- Le vent et l’eau voient encore une forme comme un volume droit, et le terrain suit son contour simple.

Si vous avez déjà Polis sous Windows ou Linux, il vous propose cette version quelques secondes après son ouverture. Vos projets et vos réglages sont gardés.

### Installer

| Votre ordinateur | Fichier |
|---|---|
| Windows | `Polis-Windows.exe` |
| Mac récent (puce Apple M1 ou plus) | `Polis-Mac-Apple.dmg` |
| Mac Intel (**ouverte en test automatique, pas encore essayée sur un vrai Mac Intel**) | `Polis-Mac-Intel.dmg` |
| Linux | `Polis-Linux.AppImage` |

Polis n’est pas signé : votre ordinateur affiche un avertissement la première fois.

- **Windows** : cliquez « Informations complémentaires », puis « Exécuter quand même ».
- **Mac** : glissez Polis dans Applications et ouvrez-le. Après le refus, allez dans Réglages Système, « Confidentialité et sécurité », puis cliquez « Ouvrir quand même ».
- **Linux** : rendez le fichier exécutable, puis ouvrez-le.

### Limites sur Mac et Linux

- **La version pour Mac Intel n’a pas encore été essayée sur un vrai Mac Intel** : elle s’est ouverte avec la carte en test automatique, sur un Mac à puce Apple. Si elle ne marche pas chez vous, dites-le nous.
- La clé Cesium, celles de l’assistant et celles des fonds de carte ne sont pas enregistrées : il faut les redonner à chaque ouverture.
- Les fichiers Blender (`.blend`) ne s’importent que sous Windows.
- Les autres versions sont construites et ouvertes automatiquement, mais personne ne les a encore utilisées pour un vrai travail.

## 0.5.1

Licence : usage éducatif et non commercial seulement (voir le fichier LICENSE).

### Nouveau

- **« Forme » est enregistrée avec le projet** : la forme faite avec les sommets, les arêtes et les faces reste après la fermeture, dans le fichier `.polis` et dans chaque variante. « Annuler » et « Rétablir » la suivent.
- La liste des volumes, le plan, les coupes, les ombres, le DXF et les surfaces lisent la vraie forme.
- Une commande qui casserait la forme, comme ajouter des étages ou une cour, est refusée et Polis dit pourquoi. « Revenir au volume simple » redonne les étages droits.
- **Guide (F1)** : une nouvelle partie, « Modifier la forme », en français et en anglais.

### Corrigé

- Avec des plateformes sous le niveau ±0,00, le contrôle des reculs pouvait demander une distance trop grande.

### À savoir

- **Un projet qui contient une forme ne s’ouvre pas dans un Polis plus ancien**, 0.5.0 compris : il demande la mise à jour. Mettez d’abord tous vos ordinateurs à jour.
- Le vent et l’eau voient encore la forme comme un volume droit, et le terrain suit son contour simple.

Si vous avez déjà Polis sous Windows ou Linux, il vous propose cette version quelques secondes après son ouverture. Vos projets et vos réglages sont gardés.

### Installer

| Votre ordinateur | Fichier |
|---|---|
| Windows | `Polis-Windows.exe` |
| Mac récent (puce Apple M1 ou plus) | `Polis-Mac-Apple.dmg` |
| Mac Intel (**ouverte en test automatique, pas encore essayée sur un vrai Mac Intel**) | `Polis-Mac-Intel.dmg` |
| Linux | `Polis-Linux.AppImage` |

Polis n’est pas signé : votre ordinateur affiche un avertissement la première fois.

- **Windows** : cliquez « Informations complémentaires », puis « Exécuter quand même ».
- **Mac** : glissez Polis dans Applications et ouvrez-le. Après le refus, allez dans Réglages Système, « Confidentialité et sécurité », puis cliquez « Ouvrir quand même ».
- **Linux** : rendez le fichier exécutable, puis ouvrez-le.

### Limites sur Mac et Linux

- **La version pour Mac Intel n’a pas encore été essayée sur un vrai Mac Intel** : elle s’est ouverte avec la carte en test automatique, sur un Mac à puce Apple. Si elle ne marche pas chez vous, dites-le nous.
- La clé Cesium, celles de l’assistant et celles des fonds de carte ne sont pas enregistrées : il faut les redonner à chaque ouverture.
- Les fichiers Blender (`.blend`) ne s’importent que sous Windows.
- Les autres versions sont construites et ouvertes automatiquement, mais personne ne les a encore utilisées pour un vrai travail.

## 0.5.0

Licence : usage éducatif et non commercial seulement (voir le fichier LICENSE).

Les deux outils à l’essai, le terrain et « Forme », sont maintenant **allumés au départ**. Vous pouvez les cacher dans Réglages, « Essais ».

### Nouveau : le bâtiment et la pente

- **Un niveau par volume** : chaque volume peut avoir sa plateforme et suivre la pente. Les étages de deux volumes qui se touchent peuvent être calés à l’étage ou au demi-étage.
- **« Proposer des solutions »** : Polis cherche des niveaux et montre, pour chacun, la terre creusée, la terre apportée et les murs. Vous regardez sur la maquette, puis vous gardez ou non. Le bâtiment peut aussi glisser ou tourner un peu, si vous l’autorisez.
- **« Couper un volume en gradins »** : un bâtiment long devient 2, 3 ou 4 volumes qui descendent la pente.
- **Talus en paliers** : de petits talus séparés par des parties plates.
- **« Vraisemblance du terrassement »** : le sol choisi limite la raideur des talus, et une liste dit ce qui est plausible, à justifier ou non déterminé, avec ses sources. Ce n’est pas un avis géotechnique : la stabilité n’est pas vérifiée.
- Le plan, les coupes, le DXF, le soleil, le vent, l’eau et la comparaison des variantes lisent les plateformes. Avec plusieurs plateformes, la hauteur du projet part de la plus basse : un règlement peut la compter autrement.
- **Guide (F1)** : une nouvelle partie, « Le bâtiment et la pente », en français et en anglais, avec la méthode et les mots du métier.

### Corrigé

- La ligne d’outils du volume ne se chevauche plus sur les écrans de largeur moyenne.

### À savoir

- **N’ouvrez pas avec un Polis plus ancien un projet qui a plusieurs plateformes** : s’il l’enregistre, les plateformes sont perdues. Mettez d’abord tous vos ordinateurs à jour.
- **La forme obtenue avec « Forme » n’est toujours pas enregistrée avec le projet** : ne l’utilisez pas pour un travail à rendre.

Si vous avez déjà Polis sous Windows ou Linux, il vous propose cette version quelques secondes après son ouverture. Vos projets et vos réglages sont gardés.

### Installer

| Votre ordinateur | Fichier |
|---|---|
| Windows | `Polis-Windows.exe` |
| Mac récent (puce Apple M1 ou plus) | `Polis-Mac-Apple.dmg` |
| Mac Intel (**ouverte en test automatique, pas encore essayée sur un vrai Mac Intel**) | `Polis-Mac-Intel.dmg` |
| Linux | `Polis-Linux.AppImage` |

Polis n’est pas signé : votre ordinateur affiche un avertissement la première fois.

- **Windows** : cliquez « Informations complémentaires », puis « Exécuter quand même ».
- **Mac** : glissez Polis dans Applications et ouvrez-le. Après le refus, allez dans Réglages Système, « Confidentialité et sécurité », puis cliquez « Ouvrir quand même ».
- **Linux** : rendez le fichier exécutable, puis ouvrez-le.

### Limites sur Mac et Linux

- **La version pour Mac Intel n’a pas encore été essayée sur un vrai Mac Intel** : elle s’est ouverte avec la carte en test automatique, sur un Mac à puce Apple. Si elle ne marche pas chez vous, dites-le nous.
- La clé Cesium, celles de l’assistant et celles des fonds de carte ne sont pas enregistrées : il faut les redonner à chaque ouverture.
- Les fichiers Blender (`.blend`) ne s’importent que sous Windows.
- Les autres versions sont construites et ouvertes automatiquement, mais personne ne les a encore utilisées pour un vrai travail.

## 0.4.0

Licence : usage éducatif et non commercial seulement (voir le fichier LICENSE).

### Nouveau, à l’essai

Ces deux outils du volume sont éteints au départ. Allumez-les dans Réglages, « Essais », et dites-nous ce qui vous gêne.

- **Terrain qui s’adapte au bâtiment** : faites glisser le bâtiment, le sol suit. Plateforme, talus, murs de soutènement à la limite de la parcelle, mètres cubes de déblai et de remblai.
  - Le niveau est fixe, ou suit le milieu de la pente sous le bâtiment. Chaque variante a le sien, et la comparaison montre les deux.
  - Sur la parcelle, le terrain est lu tous les 0,5 m au lieu de 2,5 m (jusqu’à 120 m de large).
  - Le plan, les coupes, le DXF, le soleil et les analyses comptent ce terrain fini « avec le projet ». L’état actuel et la parcelle vide gardent le terrain naturel.
  - Les volumes de terre servent à comparer des positions, pas à chiffrer un chantier.
- **Forme** : première étape de la modification d’un volume par ses sommets, ses arêtes et ses faces. **La forme obtenue n’est pas encore enregistrée avec le projet** : ne l’utilisez pas pour un travail à rendre.

Si vous avez déjà Polis sous Windows ou Linux, il vous propose cette version quelques secondes après son ouverture. Vos projets et vos réglages sont gardés.

### Installer

| Votre ordinateur | Fichier |
|---|---|
| Windows | `Polis-Windows.exe` |
| Mac récent (puce Apple M1 ou plus) | `Polis-Mac-Apple.dmg` |
| Mac Intel (**ouverte en test automatique, pas encore essayée sur un vrai Mac Intel**) | `Polis-Mac-Intel.dmg` |
| Linux | `Polis-Linux.AppImage` |

Polis n’est pas signé : votre ordinateur affiche un avertissement la première fois.

- **Windows** : cliquez « Informations complémentaires », puis « Exécuter quand même ».
- **Mac** : glissez Polis dans Applications et ouvrez-le. Après le refus, allez dans Réglages Système, « Confidentialité et sécurité », puis cliquez « Ouvrir quand même ».
- **Linux** : rendez le fichier exécutable, puis ouvrez-le.

### Limites sur Mac et Linux

- **La version pour Mac Intel n’a pas encore été essayée sur un vrai Mac Intel** : elle s’est ouverte avec la carte en test automatique, sur un Mac à puce Apple. Si elle ne marche pas chez vous, dites-le nous.
- La clé Cesium, celles de l’assistant et celles des fonds de carte ne sont pas enregistrées : il faut les redonner à chaque ouverture.
- Les fichiers Blender (`.blend`) ne s’importent que sous Windows.
- Les autres versions sont construites et ouvertes automatiquement, mais personne ne les a encore utilisées pour un vrai travail.

## 0.3.0

Licence : usage éducatif et non commercial seulement (voir le fichier LICENSE).

### Nouveau

- **Guide complet, en français et en anglais** : la touche F1 l’ouvre au chapitre de l’étape en cours. Il explique toutes les fonctions, les sources des données et nos méthodes.
- **Fonds de carte de vos comptes et de vos serveurs** : Mapbox, MapTiler, ArcGIS et d’autres, ou un serveur WMS, avec le bouton « Autres… » à côté des fonds de la carte. Chaque service demande sa clé, à créer chez lui. Les parts gratuites sont indiquées, et Polis compte les images demandées. Ces fonds servent à regarder : ils n’entrent ni dans les analyses, ni dans les planches.
- **Mises à jour dans Polis** : une carte en bas à droite propose la nouvelle version, montre le téléchargement et demande avant de redémarrer. Elle remplace les fenêtres du système **à partir de la version suivante** : pour passer à celle-ci, vous verrez encore les anciennes.

### Corrigé

- La vérification du brief n’annonce plus « Destination non autorisée » à tort : elle montre la destination à côté des mots du règlement, et c’est à vous de comparer.

Si vous avez déjà Polis sous Windows ou Linux, il vous propose cette version quelques secondes après son ouverture. Vos projets et vos réglages sont gardés.

### Installer

| Votre ordinateur | Fichier |
|---|---|
| Windows | `Polis-Windows.exe` |
| Mac récent (puce Apple M1 ou plus) | `Polis-Mac-Apple.dmg` |
| Mac Intel (**ouverte en test automatique, pas encore essayée sur un vrai Mac Intel**) | `Polis-Mac-Intel.dmg` |
| Linux | `Polis-Linux.AppImage` |

Polis n’est pas signé : votre ordinateur affiche un avertissement la première fois.

- **Windows** : cliquez « Informations complémentaires », puis « Exécuter quand même ».
- **Mac** : glissez Polis dans Applications et ouvrez-le. Après le refus, allez dans Réglages Système, « Confidentialité et sécurité », puis cliquez « Ouvrir quand même ».
- **Linux** : rendez le fichier exécutable, puis ouvrez-le.

### Limites sur Mac et Linux

- **La version pour Mac Intel n’a pas encore été essayée sur un vrai Mac Intel** : elle s’est ouverte avec la carte en test automatique, sur un Mac à puce Apple. Si elle ne marche pas chez vous, dites-le nous.
- La clé Cesium, celles de l’assistant et celles des fonds de carte ne sont pas enregistrées : il faut les redonner à chaque ouverture.
- Les fichiers Blender (`.blend`) ne s’importent que sous Windows.
- Les autres versions sont construites et ouvertes automatiquement, mais personne ne les a encore utilisées pour un vrai travail.

## 0.2.1

Licence : usage éducatif et non commercial seulement (voir le fichier LICENSE).

### Nouveau

- **Un seul menu** : la barre de Windows au-dessus de celle de Polis a disparu. Ses commandes sont dans les menus de Polis : « Mes données », partage sur le réseau et « Quitter » dans « Fichier », plein écran et zoom dans « Affichage », recherche d’une mise à jour dans « Aide ».
- **Nouvelle icône** : un P en volume, comme un bâtiment autour de sa cour. Elle existe aussi en noir et blanc.

Si vous avez Polis 0.2.0 sous Windows ou Linux, il vous propose cette version quelques secondes après son ouverture. Vos projets et vos réglages sont gardés.

### Installer

| Votre ordinateur | Fichier |
|---|---|
| Windows | `Polis-Windows.exe` |
| Mac récent (puce Apple M1 ou plus) | `Polis-Mac-Apple.dmg` |
| Mac Intel (**ouverte en test automatique, pas encore essayée sur un vrai Mac Intel**) | `Polis-Mac-Intel.dmg` |
| Linux | `Polis-Linux.AppImage` |

Polis n’est pas signé : votre ordinateur affiche un avertissement la première fois.

- **Windows** : cliquez « Informations complémentaires », puis « Exécuter quand même ».
- **Mac** : glissez Polis dans Applications et ouvrez-le. Après le refus, allez dans Réglages Système, « Confidentialité et sécurité », puis cliquez « Ouvrir quand même ».
- **Linux** : rendez le fichier exécutable, puis ouvrez-le.

### Limites sur Mac et Linux

- **La version pour Mac Intel n’a pas encore été essayée sur un vrai Mac Intel** : elle s’est ouverte avec la carte en test automatique, sur un Mac à puce Apple. Si elle ne marche pas chez vous, dites-le nous.
- La clé Cesium et celles de l’assistant ne sont pas enregistrées : il faut les redonner à chaque ouverture.
- Les fichiers Blender (`.blend`) ne s’importent que sous Windows.
- Les autres versions sont construites et ouvertes automatiquement, mais personne ne les a encore utilisées pour un vrai travail.

## 0.2.0

Première version publiée.

Licence : usage éducatif et non commercial seulement (voir le fichier LICENSE).

### Installer

| Votre ordinateur | Fichier |
|---|---|
| Windows | `Polis-Windows.exe` |
| Mac récent (puce Apple M1 ou plus) | `Polis-Mac-Apple.dmg` |
| Mac Intel (**ouverte en test automatique, pas encore essayée sur un vrai Mac Intel**) | `Polis-Mac-Intel.dmg` |
| Linux | `Polis-Linux.AppImage` |

Polis n’est pas signé : votre ordinateur affiche un avertissement la première fois.

- **Windows** : cliquez « Informations complémentaires », puis « Exécuter quand même ».
- **Mac** : glissez Polis dans Applications et ouvrez-le. Après le refus, allez dans Réglages Système, « Confidentialité et sécurité », puis cliquez « Ouvrir quand même ».
- **Linux** : rendez le fichier exécutable, puis ouvrez-le.

### Nouveau

- **Mises à jour** : sous Windows et Linux, Polis propose les nouvelles versions et les installe si vous acceptez. Sur Mac, il ouvre la page de téléchargement.
- **Nouvelle interface** : tout tient dans un seul cadre. Étapes à gauche, liste, vue, détails à droite, assistant en bas. Sombre par défaut, un bouton pour passer en clair. Polis s’ouvre sur la liste des projets.
- **Planches** : votre titre, votre nom et votre groupe s’écrivent sur la feuille.
- **Brief** en cinq parties : enjeux, intention, usagers, surfaces par pièce, contraintes reprises des règles.
- **Dossier des projets** : choisissez où Polis range vos projets, et retrouvez ceux d’avant.
- **Projets** : plusieurs projets sur une même parcelle, avec le prénom de chacun, enregistrés tout seuls. Bouton « Projets » : versions, corbeille, retour à un jour précédent.
- **Fichiers `.polis`** : un double-clic sur un projet l’ouvre dans Polis. Il contient maintenant les modèles importés. **Mettez Polis à jour sur tous les ordinateurs avant d’échanger ces fichiers** : une version plus ancienne répond « Ce fichier n’est pas un projet Polis ».
- **Analyse du site** : eau, arbres, sols, façades, formes, vues, marche à l’ombre, vent et accès, sur la carte ou en 3D, puis une synthèse du site qui sert de départ au brief.
- **Vue Google 3D** : réglage de la qualité. Il faut votre propre clé Cesium.
- **Coupe** : la ligne de coupe se déplace, se tourne et s’étire directement dans la maquette 3D.
- **Assistant** : vos conversations sont gardées sur cet ordinateur et peuvent être reprises. Ajoutez un PDF, un texte, une image, ou le chemin d’un fichier ou d’un dossier, lu sans être modifié. Une règle du PLU est montrée avec le texte exact du règlement.
- **PLU** : les chiffres viennent seulement du règlement officiel, à Paris et dans 24 communes de Nantes Métropole. Ailleurs, une règle se saisit à la main, avec sa preuve.
- **Hauteurs** de Paris et de Nantes sur la carte, et planches PLU, arbres et relief.
- **Toits** : le même bâtiment a le même toit depuis toutes les parcelles. Leur forme reste approchée.
- **Scans 3D** (`.ply`, `.sog`) : à placer, tourner, mettre à l’échelle et découper.
- **Table tactile** : une main posée ou plusieurs doigts ne valident plus une règle. La table garde la même interface que l’ordinateur, avec des boutons et des textes plus grands, et un bouton « Demi-tour » pour la personne en face.

### Limites sur Mac et Linux

- **La version pour Mac Intel n’a pas encore été essayée sur un vrai Mac Intel** : elle s’est ouverte avec la carte en test automatique, sur un Mac à puce Apple. Si elle ne marche pas chez vous, dites-le nous.
- La clé Cesium et celles de l’assistant ne sont pas enregistrées : il faut les redonner à chaque ouverture.
- Les fichiers Blender (`.blend`) ne s’importent que sous Windows.
- Les autres versions sont construites et ouvertes automatiquement, mais personne ne les a encore utilisées pour un vrai travail.
