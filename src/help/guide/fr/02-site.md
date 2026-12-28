# Le site

L’étape « Site » décrit le lieu avant toute règle, tout brief et tout dessin. Les sources et les méthodes ont leurs propres chapitres.

## Choisir une parcelle {#site-parcel}

1. Tapez au moins trois caractères dans la recherche d’adresse (`Ctrl + K`), puis choisissez dans la liste.
2. Ou cliquez une parcelle sur la carte.

Polis cherche la parcelle au cadastre et son zonage, puis charge les données du site. Elles arrivent une à une ; « Chargement » n’est pas un résultat.

Une fois une parcelle ouverte, un clic sur la carte ne la change pas : il lit la carte à ce point. Pour passer à une autre parcelle, cliquez hors de la vôtre puis « Étudier la parcelle à ce point », ou cherchez une adresse.

Erreur courante : après un clic sur la carte, le champ de recherche garde l’ancienne adresse. Fiez-vous au numéro de parcelle.

« Cadrer la parcelle » recentre la carte. « Secteur » montre tout le carré de données.

## Le panneau du site {#site-panel}

Les boutons « À retenir », « Climat », « Risques », « Terrain » et « Export » sautent à une partie du panneau.

Les encadrés « À vérifier » signalent ce que Polis n’a pas pu contrôler. Lisez-les.

### À retenir {#site-summary}

Le site en quelques lignes : « Terrain », « Relief », « Soleil », « Climat », « Vent », « Accès », « Risques », « Protections », « Règles ». Chaque ligne répète des données montrées plus loin. La ligne « Protections » compte les servitudes de patrimoine publiées pour la parcelle et dit de vérifier auprès de l’architecte des Bâtiments de France. Aucune publiée ne veut pas dire aucune protection.

Au-dessus, « Prévoir d’abord » propose « Cacher les chiffres et prévoir » (voir [vos prévisions](#field-predict)).

### Les données du site {#site-data}

| Partie | Ce qu’on voit | Ce que ce n’est pas |
|---|---|---|
| « Ensoleillement (calculé) » | Hauteur du soleil à midi et durée du jour, été et hiver | Les ombres des immeubles |
| « Air » | Indice européen de qualité de l’air et particules, d’un modèle | Une mesure à l’adresse |
| « Topographie » | Altitude, pente moyenne sur 60 m, exposition | Un relevé de géomètre |
| « Risques » | Risques recensés pour la commune, argiles | Un diagnostic de la parcelle |
| « Transport » | Arrêts à moins de 500 m, avec leur distance | Les horaires |
| « Appels aux services » | Combien de demandes Polis a faites ; « Redemander aux services » | Une donnée du site |

Une donnée « non récupérée » veut dire que le service n’a pas répondu. Cela ne veut jamais dire « rien ici ».

Cliquer une ligne liée à la carte montre la couche correspondante.

### Climat et vent {#site-climate}

« Climat par saison » s’appuie sur les mesures d’une station de Météo-France, dont le nom et la distance sont écrits. Choisissez « Année » ou une saison. Vous voyez une phrase, un tableau avec la normale, des graphiques et les tableaux par mois ou par heure. La température heure par heure est lue à Paris seulement.

La rose des vents montre d’où vient le vent. « Voir les graphiques en grand », ou l’onglet « Climat » sous la carte, ouvre les graphiques en bas.

Une station mesure l’air en site dégagé. En ville il fait plus chaud, surtout la nuit, et le vent d’une rue diffère de la rose.

### Le climat demain {#site-future}

La section « Le climat demain » montre des projections de modèles pour la commune entière, vers 2030 à 2100 : l’écart entre les modèles et leur milieu. Lisez « À savoir avant de l’utiliser ». Ce n’est ni une prévision pour une date ni une valeur pour la parcelle.

### Suite et export {#site-next}

Plus bas : le [relevé de terrain](#field-open) et [votre synthèse](#field-synthesis), puis « Étape suivante : les règles ». La partie « Export » ouvre « Dossier d’analyse : conclusion et mise en page… », « Exporter l’analyse en PDF », « Markdown » et « Cartes pour planches ».

Sous la carte, une ligne de repères résume la parcelle. Touchez un repère pour lire son détail.

## Les analyses du site {#site-analyses}

Les analyses colorent la maquette. Elles sont à l’étape « Volume » : liste « Analyses du site », puis « Choisir une analyse… ». L’atelier demande à qui est le projet si la parcelle a déjà du travail.

Rien n’est calculé avant votre demande. Une seule analyse colore la maquette à la fois (sauf l’eau et ses gouttes). Si une carte « n’est plus à jour », recalculez. « Retirer de la maquette » l’enlève.

Ce sont des calculs de Polis ou des données publiées, pour comparer et comprendre. Aucun ne remplace une visite ni une étude.

### Vent et eau {#site-wind-water}

| Analyse | Geste | Résultat et limites |
|---|---|---|
| « Vent, eau et transports en mouvement » | Choisir un flux | Voir [les flux animés](#maps-particles) |
| « Vent entre les immeubles » | Choisir une direction, « Calculer le vent dans les rues » | Où le vent accélère ou est freiné, à 1,50 m. Calcul approché, pas une étude de vent ; arbres et toits non comptés |
| « Où va l’eau » | « Montrer le chemin de l’eau » | Chemins selon la pente et les bâtiments. Caniveaux et égouts inconnus. Tirets : tracé moins sûr |

### Soleil et vues {#site-sun-views}

| Analyse | Geste | Résultat et limites |
|---|---|---|
| « Ce qu’on voit d’ici » | « Choisir un point » ou « Sol libre de la parcelle » | Tour d’horizon et plan de ce qu’un œil voit ; « Enregistrer le plan (SVG, A4) ». Au-delà du modèle, inconnu |
| « Soleil sur les façades » | « Montrer sur la maquette » | Soleil possible, lumière du ciel et énergie, mur par mur. Fenêtres non connues |
| « Soleil sur les toits » | « Montrer sur la maquette » | Lumière reçue par les toits. Calcul de Polis |
| « Le chemin à l’ombre » | « Un arrêt », « Un parc » ou « Une école », « Chercher le chemin » | Part du trajet à l’ombre par heure. « Non calculé » ne veut pas dire au soleil |
| « Un jour d’été en 2050 » | « Ouvrir la journée » | Une journée chaude d’un modèle à une station ; Paris et Loire-Atlantique. Pas le site ; sans données préparées, aucune valeur |
| « Et si l’hypothèse change ? » | « Calculer les deux cartes » | Deux cartes avec une seule hypothèse différente, pour voir où la réponse bascule |

### Quartier et rues {#site-district}

| Analyse | Geste | Résultat et limites |
|---|---|---|
| « La forme du quartier » | « Mesurer les îlots » | Sol couvert, niveaux, planchers par îlot. Décrit l’existant, pas un droit à construire |
| « Profils des rues » | « Mesurer les rues » | Largeur, hauteurs, arbres et pente tous les 5 m. Tirets : mesure incertaine |
| « Vivre ici à pied » | « Chercher autour » | Lieux à 5, 10 et 15 minutes par les rues. Un lieu absent de la source peut exister |
| « Garder ou démolir ? » | « Ouvrir les fiches » | Faits sur les bâtiments, puis vos réponses ; « Imprimer la fiche A4 ». Polis ne donne pas d’avis |

### Sol, plantes et relevé {#site-ground}

| Analyse | Geste | Résultat et limites |
|---|---|---|
| « Sol et plantes » | « Montrer le sol et les plantes » | Bâti, sol revêtu, plantes, arbres. Lu sur photos aériennes, à vérifier. Ce n’est pas la pleine terre au sens du PLU |
| « Arbres vus, couvert, parc » | Toucher la façade d’un voisin ou dessiner un projet | Arbres vus, couvert, parc le plus proche (parcs préparés pour Paris et Nantes). Des arbres privés manquent |
| « Relevé de terrain » | « Poser sur la maquette » | Vos observations sur la maquette, par heure. Ce ne sont pas des mesures officielles |
