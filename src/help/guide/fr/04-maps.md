# Les cartes

La carte du centre montre des couches à lire. L’étape « Planches » produit des cartes à l’échelle pour vos rendus.

## Le fond de carte {#maps-base}

La ligne d’actions offre « Plan IGN », « Photo » et « OSM ». « Cadrer la parcelle » et « Secteur » règlent le cadrage.

**À l’essai : le plan IGN dessiné.** « Réglages », « Essais », « Carte : plan IGN dessiné (vectoriel) ». C’est le même plan de l’IGN, plus léger à charger et net de près. Il ne montre ni les sens uniques ni l’ombre des bâtiments, et cache un nom quand deux se gênent. Si l’IGN ne répond pas, Polis le dit et remet les images. Après « Demi-tour » à la table, les images servent aussi, parce que leurs noms tournent avec la carte.

## Les couches {#maps-layers}

À gauche, « Couches affichées » liste ce qui est dessiné. Ouvrez « Ajouter une couche » et cochez. La croix retire une couche.

| Thème | Exemples de couches |
|---|---|
| « Règles (PLU) » | Zonage, prescriptions, servitudes, hauteurs au plan ; à Paris, filets et protections |
| « Risques » | Inondation, remontée de nappe, carrières, argiles, sols pollués, installations classées |
| « Transports » | Arrêts, stations et lignes, accès à pied, fréquence, vélo |
| « Environnement » | Arbres et essences, relief, bruit routier, air, espaces verts, chaleur |
| « Bâti et population » | Pleins et vides, usages, hauteurs, densité, toits, rues, population, prix de vente |
| « Climat » | Course du soleil, vent et pente |
| « Histoire » | Époques du bâti, cartes anciennes |

Certaines couches n’existent qu’à certains endroits et ne sont pas proposées ailleurs.

Une seule surface colorée s’affiche à la fois ; lignes et points s’ajoutent. Les données s’arrêtent au cadre pointillé autour de la parcelle.

## Partir d’une question {#maps-questions}

« Partir d’une question » allume les couches utiles. La phrase sous la question dit ce que la carte ne dit pas.

| Question | Limite à retenir |
|---|---|
| « Que dit le PLU ? » | Ce que montre le plan ; les règles se lisent dans « Règles » |
| « Qu’est-ce qui fait de l’ombre ? » | L’ombre heure par heure est dans « Volume » |
| « Comment vient-on ici ? » | Personne n’a compté les piétons |
| « D’où peut venir l’eau ? » | Ni les réseaux ni la nature du sol ne sont connus |
| « Où sont les arbres et les jardins ? » | Les arbres privés manquent aux inventaires |
| « Qu’est-ce qui fait du bruit ? » | Routes seulement, bruit calculé |
| « De quand date le quartier ? » | Des dates souvent approchées |
| « Comment le quartier est-il bâti ? » | Ni façades ni matériaux |
| « Qui habite autour ? » | Des carrés de 200 m : un quartier, jamais un immeuble |

« Mes couches d’avant » revient en arrière. « Couches de départ » rétablit le réglage habituel. « Couches reprises » signale un choix gardé du dernier usage de cet ordinateur.

## Lire la légende et la carte {#maps-read}

- Cliquez une ligne de légende pour garder ces éléments et pâlir les autres. `Échap` revient.
- « Couleurs » : « Avec le plan » ou « Pleines ».
- « Source et limites » donne la source, la précision et l’échelle de lecture. Ouvrez-le avant de citer une carte.
- Survolez la carte pour une lecture courte ; cliquez pour la fiche complète, avec la source.

| Message | Sens |
|---|---|
| « Rien ici » | La source a répondu, sans rien dans ce cadre |
| « Non couvert » | La source ne traite pas ce territoire |
| Message d’erreur et « Réessayer » | La donnée n’a pas été récupérée |

Aucun des trois ne prouve l’absence sur place.

## Le site dans le passé {#maps-history}

Le bouton « Ancien » ouvre « Le site dans le passé ». Choisissez une période et glissez le fondu entre « Aujourd’hui » et « Passé ».

| Période | Nature |
|---|---|
| XVIIIe siècle (Cassini), 1820-1866 (état-major) | Cartes, calage approximatif |
| 1949 (Paris et abords), 1950-1965 à 2006-2010 | Photos aériennes |
| 1950 | Carte |

Les cartes anciennes sont à petite échelle : lisez le quartier, ne mesurez pas la parcelle. Plusieurs photos sont assemblées sur des années. « Pas d’image ici » : vous voyez le fond actuel.

## Les flux animés {#maps-particles}

Ils sont dans « Volume » : « Analyses du site », « Vent, eau et transports en mouvement ».

| Flux | Ce qu’il montre |
|---|---|
| « Vent » | Selon la saison, le moment et la direction ; « Au-dessus des toits » ou « Entre les immeubles (calcul approché) » |
| « Passages des transports » | L’offre publiée, pas des véhicules observés ; la vitesse dessinée est la même pour tous |
| « Véhicules comptés » | Des comptages de la Ville de Paris ; les rues sans compteur ne sont pas animées |
| « Eau de pluie » | Les chemins de « Où va l’eau », à afficher d’abord |

Réglages : « Temps » pour la vitesse, « Animé » ou « Flèches fixes », « Plus de traits » pour le vent. Lisez « À savoir » sous la légende. Le nombre de flèches ne compte rien. Une animation aide à voir ; ce n’est pas une simulation de circulation ni une étude de vent.

Hors de Paris, les mesures de vent peuvent demander un téléchargement : le bouton indique sa taille.

## Les planches {#maps-boards}

« Planches », dans les étapes, ouvre les cartes à l’échelle. « Mettre en planche », dans une légende, ouvre directement la carte.

1. Choisissez une carte à gauche : « Bâti », « PLU », « Environnement », « Transports », « Population », « Logement » ou « Risques ».
2. Réglez « Feuille » (A4 à A1) et « Échelle » (1:1000 à 1:10000). Les échelles trop proches pour la donnée sont grisées.
3. Remplissez le « Cartouche » : « Titre », « Auteur », « Groupe, date ».
4. « Imprimer ou PDF », ou « SVG ».

« Agrandir à l’écran » aide à vérifier. Si la donnée manque, la carte n’est pas dessinée : un vide serait faux. Chaque planche porte ses sources, ses dates et ses limites ; gardez-les dans vos rendus.

La liste mène aussi à « Plan masse, coupe et vues », au « Dossier d’analyse », à « Ma synthèse du site » et à la « Feuille de relevé » (voir [le terrain](#field-sheet)).

Erreur courante : redimensionner une planche dans un autre logiciel. L’échelle écrite n’est alors plus vraie.
