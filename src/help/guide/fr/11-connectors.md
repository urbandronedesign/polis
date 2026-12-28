# Connecteurs : vos comptes et vos serveurs

Polis fonctionne sans aucun compte, avec des données ouvertes. Si vous avez un accès à un fournisseur de cartes, ou si votre école a un serveur cartographique, un connecteur ajoute ses fonds à la carte.

## À quoi cela sert, et ce que cela ne change pas {#connectors-why}

Un connecteur donne un autre fond sous vos couches : une photo plus récente, un plan plus discret, votre propre carte dessinée dans Mapbox Studio, ou le plan que publie votre école.

> Un fond sert à regarder. Il ne change ni les analyses, ni les règles du PLU, ni la maquette. Il n’entre pas dans les planches ni dans les documents : la plupart des fournisseurs limitent l’impression.

## Relier un compte {#connectors-account}

1. Au-dessus de la carte, ouvrez « Autres… », puis « Gérer les connecteurs… ». La même page s’ouvre depuis le menu « Fichier ».
2. Choisissez un fournisseur et suivez « Obtenir une clé ». Le compte se crée sur son site, avec votre propre adresse.
3. Collez la clé dans son champ, puis « Enregistrer et essayer ». Polis demande une image et dit si la clé est acceptée.
4. Revenez à la carte : ses fonds sont dans « Autres… ».

**Mapbox.** Prenez le jeton public, qui commence par `pk.`. Polis refuse le jeton secret, qui commence par `sk.` : il donne trop de droits. Si vous limitez le jeton à certaines adresses, ajoutez celle de Polis, donnée par le message d’erreur.

**Votre carte Mapbox Studio.** Une fois la clé enregistrée, collez l’adresse de votre carte, de la forme `mapbox://styles/nom/identifiant`. Une carte faite avec le style « Standard » de Mapbox ne peut pas être affichée de cette façon.

L’erreur habituelle est de partager une seule clé avec toute la classe : toutes les demandes s’additionnent sur le même compte, et la part gratuite peut s’épuiser en une séance.

## Fournisseurs qui ont une part gratuite {#connectors-free}

Parts lues sur les sites des fournisseurs le 28 décembre 2026. Elles changent : vérifiez-les avant de créer un compte.

| Fournisseur | Part gratuite | Carte bancaire | À savoir |
|---|---|---|---|
| [Mapbox](https://www.mapbox.com/pricing) | 200 000 images de carte par mois | À vérifier à l’inscription | Facturé au-delà |
| [MapTiler](https://www.maptiler.com/cloud/pricing/) | 100 000 demandes et 5 000 sessions par mois | Non | Usage non commercial, impression jusqu’à A4 |
| [ArcGIS Location Platform](https://location.arcgis.com/pricing/) | 2 000 000 d’images de carte par mois | À vérifier à l’inscription | Facturé au-delà si vous l’activez |
| [CARTO](https://carto.com/basemaps) | 5 000 000 d’images par mois | Non | Usage non commercial, l’enseignement est cité |
| [TomTom](https://developer.tomtom.com/pricing) | 200 000 images de carte par mois | Non | |
| [Stadia Maps](https://stadiamaps.com/pricing/) | 200 000 crédits par mois, un par image | Non | Usage non commercial, licence à part pour imprimer |
| [Thunderforest](https://www.thunderforest.com/pricing/) | 150 000 images de carte par mois | À vérifier à l’inscription | Fonds pour les transports et le vélo |
| [Geoapify](https://www.geoapify.com/pricing/) | 3 000 crédits par jour, soit 12 000 images | Non | Compté par jour |
| [HERE](https://www.here.com/get-started/pricing) | 30 000 images de carte par mois | Oui | Facturé au-delà |

Ces neuf fournisseurs ont leur place dans la page « Connecteurs ».

### Autres services gratuits pour une école {#connectors-others}

- [Copernicus Data Space](https://dataspace.copernicus.eu/) : images des satellites européens, 10 000 demandes par mois avec un compte gratuit. Un service WMS créé dans ce compte se relie comme un serveur, voir plus bas.
- [Google Earth Engine](https://earthengine.google.com/noncommercial/) : gratuit pour l’enseignement et la recherche, avec un quota de calcul par mois. Polis ne s’y relie pas : il se programme dans son propre éditeur.
- [Planet](https://www.planet.com/industries/education-and-research/) : images satellites pour les universités, sur dossier.

### Et Google Earth {#connectors-google-earth}

Google Earth affiche ses propres [couches de données](https://developers.google.com/maps/documentation/earth/available-data-layers?hl=fr) : occupation du sol, population, pentes, températures. Elles se regardent dans l’application Google Earth ; Google n’indique pas de service pour les afficher ailleurs. Polis ne s’y relie donc pas.

Pour une parcelle, elles sont aussi peu détaillées en France : 10 à 128 mètres pour les images, le code postal pour la population et les arbres. Le parcellaire et les zones constructibles n’y couvrent pas la France. Elles restent utiles pour situer un site dans sa région.

## Le compteur et sa limite {#connectors-limit}

Polis compte chaque image demandée à un fournisseur et s’arrête à la limite du mois. Au départ, cette limite est la moitié de la part gratuite. Changez-la dans la page « Connecteurs », sous « Limite d’images par mois ».

Le compteur ne connaît que cet ordinateur. Le vrai total, et une éventuelle facture, sont dans votre compte chez le fournisseur : fixez-y aussi une limite quand il le permet.

## Relier un serveur de votre école {#connectors-server}

Sous « Vos serveurs », deux types sont compris.

| Type | Adresse à donner | Ensuite |
|---|---|---|
| Service WMS | L’adresse du service, sans la demande | « Ajouter », puis « Lire les couches » et en choisir une |
| Carreaux | Une adresse qui contient `{z}`, `{x}` et `{y}` : XYZ, WMTS ou ArcGIS Server | « Ajouter » : l’essai se fait aussitôt |

Pour ArcGIS Server, l’adresse finit par `/MapServer/tile/{z}/{y}/{x}`. Les carreaux doivent suivre le découpage habituel des cartes en ligne (EPSG:3857).

L’accès peut être libre, par clé, par jeton, ou par nom et mot de passe. Demandez à la personne qui tient le serveur lequel choisir. Écrivez le crédit du producteur : il s’affiche avec la carte.

Polis ne lit pas encore les données vectorielles (WFS). Il ne passe pas non plus par une page de connexion de l’école.

## Où vont les clés {#connectors-keys}

- Sous Windows, elles sont chiffrées par le système pour votre compte. Sur Mac et Linux, Polis les garde seulement en mémoire : il faut les redonner à chaque démarrage.
- Elles n’entrent ni dans un fichier `.polis`, ni dans une exportation.
- La clé d’un fournisseur part uniquement vers lui. Il voit alors quelles zones de la carte vous regardez, comme tout site de cartes.
- Le mot de passe d’un serveur reste dans Polis et ne part que vers ce serveur.
- Un Polis partagé sur le réseau n’a pas de connecteurs : les clés sont personnelles.

« Effacer la clé » l’enlève de cet ordinateur. Pour l’annuler partout, supprimez-la aussi dans votre compte.

## Quand un fond ne s’affiche pas {#connectors-trouble}

| Ce que vous voyez | Cause probable | Que faire |
|---|---|---|
| « refuse cette clé » | Clé mal copiée, supprimée, ou limitée à d’autres adresses | Copiez-la de nouveau, vérifiez les adresses permises dans votre compte |
| « ne répond pas à Polis » | Connexion coupée, ou réseau de l’école qui bloque le fournisseur | Essayez « Plan IGN », puis un autre réseau |
| « La limite du mois est atteinte » | Compteur de Polis | Augmentez la limite si votre compte le permet |
| « Ce serveur n’a pas donné une image » | Mauvaise adresse ou mauvaise couche | Lisez de nouveau les couches |
| « Le certificat de ce serveur n’est pas valable » | Serveur interne sans certificat reconnu | Voyez avec le service informatique |
