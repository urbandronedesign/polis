# Les méthodes de calcul

## Avant de lire un résultat {#methods-read}

Un résultat de Polis est calculé, pas mesuré, sauf quand il porte le nom d’une mesure de producteur. Il décrit ce qui est chargé : bâtiments, terrain et arbres autour de la parcelle. Aucun calcul n’est une étude réglementaire, géotechnique, acoustique, thermique ou de vent. « Non calculé », « non récupéré » et « non déterminé » ne veulent pas dire zéro.

## Position du soleil et heures de soleil {#methods-sun}

- **Question** : où le soleil arrive-t-il, combien de temps ?
- **Entrées** : latitude, date, heure légale, bâtiments BD TOPO, toits LiDAR, terrain, arbres, volume dessiné.
- **Méthode** : position du soleil (NOAA et Meeus), rayon lancé toutes les 10 minutes vers le soleil, on note ce qui le bloque. Pour une saison ou l’année, le 15 de chaque mois vaut pour le mois entier, toutes les 30 minutes.
- **Hypothèses** : ciel sans nuage (« soleil possible ») ; soleil ignoré sous 5° de hauteur ; aucun bâtiment compté au-delà de la zone chargée (environ 200 m de chaque côté de la parcelle), donc un soleil bas peut être surestimé ; relief lointain compté jusqu’à 8 km dans les simulations seulement ; feuilles du 1er avril au 14 novembre ; une couronne laisse passer 3 % du soleil en feuilles, 50 % sans (Konarska et al., 2014).
- **Erreur** : hauteur du soleil comparée aux éphémérides du JPL (NASA) : écart typique de 0,004°. L’erreur des ombres vient surtout des hauteurs et des objets absents.
- **À ne pas en faire** : une preuve de droit au soleil ou de conformité.

Le résumé annuel de l’étape « Site » (hauteur à midi, durée du jour) utilise une formule plus grossière, précise à 1° environ.

## Lumière du ciel et énergie reçue {#methods-light}

- **Question** : quelle part du ciel voit une surface, et quelle énergie reçoit-elle ?
- **Méthode** : 256 directions réparties dans le ciel ; énergie avec les mesures de rayonnement (Erbs et al., 1982 ; Hay et Davies, 1980) ou un ciel clair ESRA avec un trouble de Linke de 3,5 (hypothèse).
- **Non compté** : lumière renvoyée par le sol et les façades. La vraie valeur est plus forte, surtout sur les murs au nord.
- **À ne pas en faire** : un facteur de lumière du jour d’une pièce, ni une production photovoltaïque.

## Température ressentie {#methods-comfort}

- **Question** : que ressent une personne dehors, au soleil et à l’ombre ?
- **Méthode** : température moyenne de rayonnement, qui résume le soleil et la chaleur reçus de tous côtés (équations SOLWEIG 1D), puis indice UTCI, qui y ajoute l’air, l’humidité et le vent, pour une personne qui marche lentement. De jour seulement.
- **Hypothèses** : température du sol et des murs estimée d’après la hauteur du soleil ; deux vents, celui de la station et 30 % de ce vent (0,5 m/s au moins) ; pas d’évaporation des arbres ni de l’eau.
- **Erreur** : la formule UTCI s’écarte de son modèle complet de 1,2 °C environ. Pour la température de rayonnement, et non pour le ressenti, SOLWEIG s’écartait des mesures de 4,8 °C environ (Göteborg, article de 2008). Le vent réel entre les bâtiments est la plus grande inconnue. Comparez soleil et ombre ; ne citez pas une valeur seule.
- **À ne pas en faire** : une température de nuit, ni un avis de santé.

## Météo et saisons {#methods-weather}

- **Question** : quel temps fait-il d’ordinaire, par mois et par saison ?
- **Méthode** : cinq années de données horaires pour les simulations ; dix années complètes pour le climat du site. Une station est choisie par proximité, 100 m de dénivelé comptant comme 10 km, à 60 km au plus. Une « journée type » est la journée réelle la plus proche de la moyenne du mois.
- **Données manquantes** : un total mensuel ne compte que si tous les jours sont mesurés ; il faut au moins 8 années sur 10, sinon la valeur reste vide.
- **Mesures ou modèle** : pour les simulations, les mesures de Météo-France sont lues d’office à Paris. Ailleurs, le modèle ERA5 (maille d’environ 25 km) vient d’abord, et un bouton permet de lire les mesures. À Montsouris, ERA5 retrouve les directions du vent à 91 % mais donne des vitesses 18 % trop fortes (années 2020 à 2024).
- **Climat futur** : « Le climat demain » montre une fourchette de modèles par commune, pas une prévision pour une année ni pour la parcelle. « Un jour d’été en 2050 » montre une journée d’un seul modèle à une station, sans la chaleur gardée par la ville.

## Rose des vents {#methods-wind-rose}

- **Question** : d’où vient le vent, par saison ?
- **Méthode** : 16 secteurs, classes de vitesse ; calme sous 1 m/s. Mesures de Paris-Montsouris à Paris, ERA5 ailleurs, dit à l’écran.
- **À ne pas en faire** : le vent dans la rue.

## Vent entre les immeubles {#methods-windfield}

- **Question** : où le vent est-il freiné ou accéléré à 1,50 m, et que change le projet ?
- **Méthode** : équations de l’écoulement moyen sur une grille (mailles de 4 m), modèle de turbulence à une équation ; vent entrant selon l’Eurocode EN 1991-1-4 (ville basse ou ville dense). Le résultat est un rapport au vent d’un terrain dégagé.
- **Non compté** : arbres, pente, forme des toits, balcons, pointes des rafales, air chaud. Une cour ou un passage de moins de 8 m est mal vu.
- **Erreur** : comparé à trois maquettes en soufflerie (données de l’AIJ). Dans le vrai quartier, 52 lectures sur 100 tombent dans la bonne classe et 97 à une classe près ; répondre « Freiné » partout en aurait donné 54. Une hausse annoncée avec le projet était réelle 98 fois sur 100, mais seule une hausse nette sur deux était vue ; une baisse annoncée n’était réelle que 2 fois sur 3 : n’en tirez rien.
- **À ne pas en faire** : une étude de vent, ni la valeur d’un point.

Les « Flux animés » (flux au-dessus des toits, véhicules, eau) illustrent des données ou ces calculs ; la vitesse des véhicules comptés dans les rues est dessinée à 30 km/h, non mesurée.

## Soleil sur les façades et les toits {#methods-facades}

- **Question** : combien de soleil, de ciel et d’énergie reçoit chaque mur, étage par étage, et chaque toit ?
- **Méthode** : murs découpés en étages et travées, toits en carrés, lus au milieu de chaque case ; murs à moins de 50 m de la parcelle. Étages des voisins inconnus : tranches de 3 m.
- **Hypothèses** : comme pour les heures de soleil ; fenêtres, balcons, débords inconnus ; un mur collé à un autre n’est pas lu.
- **À ne pas en faire** : la lumière d’un logement, un droit au soleil, une production électrique.

## Toits des bâtiments voisins {#methods-roofs}

- **Question** : quelle est la forme des toits autour ?
- **Méthode** : dans chaque emprise BD TOPO, Polis cherche des pans plans dans les hauteurs LiDAR à 0,5 m et redresse leurs directions sur les murs. Si les hauteurs ne s’expliquent pas, le bâtiment reste un bloc à toit plat, et c’est dit.
- **Erreur** : chaque toit indique la part de sa surface à moins de 50 cm du relevé. Sous 75 %, la forme est dite approchée.
- **Manquent** : cheminées, lucarnes, édicules, acrotères ; changements depuis le vol.
- **À ne pas en faire** : un relevé de géomètre ou une métrique de toiture.

## Forme urbaine et densité {#methods-form}

- **Question** : comment l’îlot de la parcelle se compare-t-il à ses voisins ?
- **Méthode** : un îlot est un groupe de parcelles qui se touchent ; surface de plancher estimée par emprise × niveaux (niveaux déclarés, sinon hauteur à la gouttière divisée par une hauteur d’étage médiane des bâtiments du lieu). « Bord bâti » : un mur à moins de 2 m de la limite.
- **Limites** : précision des contours 1 à 3 m ; bâtiments sans hauteur ni niveaux non comptés.
- **À ne pas en faire** : un droit à construire. La densité des voisins n’est ni une règle ni une capacité.

« Profils des rues » mesure tous les 5 m, perpendiculairement à l’axe, le premier mur de chaque côté, sa hauteur, les arbres et la pente. Une largeur n’est donnée que si les deux côtés existent.

## Vues depuis le lieu {#methods-views}

- **Question** : que voit un œil debout (1,60 m) ou assis (1,20 m) ?
- **Méthode** : rayons de tous côtés parmi les bâtiments, arbres et terrain chargés, de 45° vers le bas à 45° vers le haut.
- **Limites** : une vue peut continuer au-delà de la zone chargée ; un arbre sans feuilles laisse passer la moitié de la vue (hypothèse).
- **À ne pas en faire** : un avis sur la covisibilité avec un monument, qui relève de l’architecte des Bâtiments de France.

## Arbres {#methods-trees}

- **Question** : voit-on des arbres, quelle part du sol est sous couvert, à quelle distance est un parc ?
- **Sources fusionnées** : registre de la ville, OpenStreetMap, sommets vus par le LiDAR seul (4 m de haut au moins ; ce peut être un grand arbuste). Arbres de taille inconnue : marqués, non comptés.
- **Arbre vu** : au moins 2 points sur 5 de sa couronne visibles d’un même point de la façade, à 1,60 m du plancher.
- **Parc** : marche le long des rues jusqu’au premier endroit où une rue touche le parc.
- **Repère** : inspiré du « 3-30-300 » ; ce n’est ni une règle française ni une règle du PLU, et Polis n’additionne rien.
- **Arbres plantés** par vous : distincts des existants ; une taille non saisie est supposée.

## Couverture du sol {#methods-ground}

- **Question** : qu’est-ce qui couvre la parcelle, l’îlot et les 200 m autour ?
- **Méthode** : classes CoSIA comptées sur une grille de 0,5 m. Le sol sous les arbres n’est pas connu ; les écarts de moins de 5 points entre deux années ne sont pas des changements prouvés.
- **Vos surfaces** du projet sont saisies par vous, non vérifiées : ce n’est ni l’emprise au sol ni la pleine terre au sens du PLU. Aucune infiltration n’est calculée.

## Eau de pluie {#methods-water}

- **Question** : par où l’eau descend-elle selon la pente, et d’où arrive-t-elle sur la parcelle ?
- **Méthode** : grille d’altitudes de 2 m jusqu’à 400 m, creux remplis jusqu’à leur débord, une direction par case. Le calcul est refait 24 fois avec l’erreur du relevé : trait plein si le chemin revient dans au moins 80 % des cas.
- **Non connus** : égouts, caniveaux, bordures, murs, porches, pluie, infiltration, temps, hauteur d’eau.
- **À ne pas en faire** : une carte d’inondation.

## Bruit, air et risques {#methods-noise}

Polis ne calcule pas le bruit : il affiche les cartes stratégiques des producteurs (bruit routier calculé, à 4 m du sol, grandes routes et rues seulement). La valeur « au plus fort sur la parcelle » est la classe la plus forte touchée. Un blanc ne veut pas dire calme. L’air est la carte d’Airparif, interpolée entre les centres des carrés. Les risques sont les zones publiées, sans calcul d’aléa.

## Transports et marche {#methods-transport}

- **Arrêts** : distances à vol d’oiseau dans « Site » (500 m).
- **Temps à pied** : IGN, 4 km/h.
- **Fréquence** : moyenne des jours de semaine hors vacances, Île-de-France seulement ; intervalle moyen de 7 h à 19 h.
- **« Vivre ici à pied »** : plus court chemin sur les rues de l’IGN ; 4 km/h pour un adulte, 3 km/h pour un enfant ou une personne âgée (choix de Polis). Pentes, feux et traversées non comptés. Aucune note.
- **« Le chemin à l’ombre »** : le plus court chemin vers un arrêt, un parc ou une école, à 1 000 m au plus, et sa part à l’ombre heure par heure, ciel sans nuage. Hors de la maquette : « non calculé ». Non comparé à des photos.

## Population et prix {#methods-people}

- Population : carrés de 200 m, ceux coupés par le bord comptés selon la part visible. Valeurs de l’année de la source.
- Prix : médiane par section du cadastre des ventes d’un seul appartement, de 9 m² ou plus, entre 1 000 et 30 000 €/m². Ni prix du terrain, ni loyer, ni estimation.

## Relief, pente et coupes {#methods-terrain}

- **Altitude et pente** : altitudes tous les 2,5 m ; un plan est ajusté sur 30 m autour du centre. Si le plan explique moins de la moitié du relief, aucune direction de pente n’est donnée.
- **Coupes** : le trait A-B coupe les volumes, les toits et le terrain ; sous les bâtiments, le sol est déduit.
- **Ombres en plan** : exactes pour des blocs à toit plat, non dessinées sous 4° de soleil.
- **Export DXF** : longueurs réelles près de l’origine, avec le déplacement vers Lambert-93 et l’écart maximal écrits dans le fichier.

## Terrassement et plateformes {#methods-earth}

- **Question** : combien de terre bouge, et où faut-il un mur, pour poser le bâtiment à ce niveau ?
- **Entrées** : terrain IGN, contour des volumes au sol et leur niveau, limite de la parcelle, réglages du talus.
- **Méthode** : sur une grille de 0,5 m (plus large sur une très grande parcelle), le sol est plat sous le bâtiment et autour, puis monte ou descend à la pente choisie jusqu’au terrain naturel. Rien ne change hors de la parcelle. Là où un talus ne peut pas finir avant la limite, ou entre deux plateformes, l’écart restant est un mur ; sous 20 cm, il n’est pas compté.
- **Hypothèses** : pentes de talus proposées par Polis, à faire vérifier par un enseignant ou un géotechnicien ; sol le même partout ; terre comptée en place, sans l’augmentation de volume une fois creusée ; ni fondations, ni sous-sol, ni accès de chantier.
- **« Proposer »** : essaie de nombreux niveaux et garde les meilleurs pour la terre et pour les murs. Le bâtiment glisse de 3 m et tourne de 15° au plus. La recherche avance pas à pas : une meilleure place peut exister.
- **Erreur** : le terrain de l’IGN ne voit pas un muret. À côté d’un mur, la grille peut faire différer déblai et remblai de quelques pour cent.
- **Dans les autres calculs** : soleil, eau, coupes et DXF prennent le terrain fini « avec le projet ». Pour le vent, le sol est plat : les murs et les marches entre plateformes n’y sont pas.
- **À ne pas en faire** : un devis, une étude de sol, ou une preuve de stabilité.

## Bâtiments existants {#methods-existing}

« Garder ou démolir ? » rassemble les valeurs publiées de chaque bâtiment, en distinguant mesuré, déclaré, estimé et calculé. Volume estimé : emprise × hauteur à la gouttière, sans combles ni sous-sol. Deux sources qui divergent sont montrées toutes les deux. Polis ne donne pas d’avis.

## Placer les données de terrain {#methods-field}

- **Ordre** : position écrite dans le fichier, sinon trace GPS à la même heure, sinon entre les photos voisines (10 minutes au plus), sinon à la main.
- **Erreur** : chaque lieu dit comment il a été trouvé et de combien il peut se tromper ; « estimé » entre voisines (marche supposée à 1,4 m/s).
- **Plan dessiné à la main** : calé par 2 à 4 points, sans le déformer ; l’écart dit la qualité du dessin.
- **Mesures** : appareils non étalonnés ; le niveau sonore d’un téléphone se trompe facilement de 5 à 10 dB. Un comptage vaut pour ses quelques minutes.

## La synthèse du site {#methods-synthesis}

« À retenir » reprend en quelques lignes des données montrées ailleurs dans l’analyse, sans nouveau calcul. Ce qui manque ou charge encore le dit. Ce n’est pas un jugement sur le site.

## Vérification du brief {#methods-brief}

- **Entrées** : le brief, les règles que vous avez retenues, les faits du site.
- **Signale** : surfaces absentes, ou pièces supérieures à la surface de plancher visée ; hauteur visée à comparer ou supérieure à la règle retenue ; destination à comparer avec la règle retenue ; commune au RNU ; risques non récupérés ou à étudier ; pente de plus de 15 %.
- **Pose** des questions sur ce qui n’est pas écrit.
- **Limite** : sans règle retenue, rien n’est comparé ; aucun signal ne veut pas dire conforme. Le nombre de niveaux visé n’est pas comparé. Polis ne dit pas si une destination est autorisée : il montre les mots du règlement à côté de votre choix. Si un modèle de langue local fonctionne, il ajoute un commentaire ; ce texte n’est pas contrôlé par le garde-fou de l’assistant.

## Et si l’hypothèse change ? {#methods-whatif}

La même carte est calculée deux fois avec une seule différence : arbres avec ou sans feuilles, autre direction du vent, toits mesurés ou blocs plats. La réponse « bascule » quand la classe de la légende change et que l’écart atteint un seuil. Elle montre où vérifier ; elle ne donne pas la probabilité d’une hypothèse.

## Lire le règlement {#methods-plu}

1. Polis télécharge le fichier officiel du Géoportail de l’urbanisme et isole le chapitre de la zone. Aucun texte collé ni autre adresse ne sert à lire un chiffre.
2. Il cherche les articles par thème et recopie les passages, avec article et page : pas de modèle de langue pour les citations.
3. Des chiffres, formules ou mentions « non réglementé » ne sont proposés qu’à Paris et Nantes Métropole. Ailleurs, les articles sont montrés à lire. Un contrôle de 16 zones dans 16 villes avait trouvé 60 chiffres faux sur 166.
4. Vous confirmez chaque règle. Une règle gardée est recherchée de nouveau dans le texte : si la citation n’y est plus, elle est retirée et c’est dit.
5. Une règle saisie à la main exige article, page et citation exacte, comparées au document (les signes typographiques et espaces sont ignorés). Un document scanné ne peut pas être contrôlé : la note n’est utilisée nulle part.

Sans source, la valeur est « non déterminée ». Les PDF scannés ne sont pas lus. Un site patrimonial avec son propre plan n’est pas lu par ces règles. C’est une aide à la décision, pas un avis juridique.

## Le garde-fou de l’assistant {#methods-guard}

- Chaque phrase du modèle est comparée à ce que les outils ont renvoyé. Un chiffre absent, une règle non lue, une citation introuvable, un maximum devenu minimum, un verdict sont retenus. Pour une règle, Polis écrit le texte officiel à la place des mots du modèle.
- Une seconde lecture par le modèle peut seulement retirer des phrases. Sur les jeux d’essai, avec un modèle, les phrases fausses montrées sont passées de 10 à 1 et de 16 à 4 sur 100. Autres modèles : non mesurés. Cette lecture est faite par le modèle que vous avez choisi, quel que soit le fournisseur ; si elle n’aboutit pas, Polis le dit et une règle inventée a pu rester.
- La conclusion rédigée pour le dossier est comparée de la même façon à une liste de faits sourcés.
- Ce contrôle porte sur l’assistant de Polis. Les réponses écrites par Claude dans son propre programme, relié à Polis par MCP, n’y passent pas.
- **C’est un filet, pas une preuve** : des erreurs restent possibles, et il ne sait pas si un extrait s’applique à votre projet. Lisez l’extrait montré à côté.
