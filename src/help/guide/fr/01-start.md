# Démarrer avec Polis

Polis est un outil d’enseignement pour une école de design. Il réunit, pour une parcelle en France, l’analyse du site et des règles d’urbanisme, puis sert à écrire un brief et à dessiner des volumes.

Polis est une aide à la décision. Ce n’est ni un avis juridique, ni une étude technique, ni un document officiel.

## À quoi sert Polis {#start-purpose}

- Comprendre un site avant de dessiner : climat, soleil, relief, risques, transports, cartes.
- Lire le règlement d’urbanisme avec la source de chaque règle.
- Noter ce que vous voyez sur place.
- Écrire un brief, essayer plusieurs formes, en choisir une et la développer.

Les élèves travaillent à Paris et à Nantes. Ailleurs, Polis montre les articles du règlement sans donner de chiffres (voir [les règles](#rules-towns)).

## Le site d’abord, le projet ensuite {#start-workflow}

La barre verticale de gauche donne les étapes. Rien n’est verrouillé après le choix d’une parcelle : l’ordre est un guide.

| Groupe | Étape | Ce que vous y faites |
|---|---|---|
| « Analyse » | « Site » | Données du site, relevé, synthèse |
| « Analyse » | « Règles » | Zonage et règlement du PLU |
| « Analyse » | « Planches » | Cartes à l’échelle |
| « Projet » | « Brief » | Le programme et les intentions |
| « Projet » | « Études » | Plusieurs formes côte à côte, puis un choix et ses raisons |
| « Projet » | « Volume » | Dessin en 2D et 3D, analyses sur la maquette |

Sous chaque étape, une ligne courte dit ce qui attend : par exemple « 1 manque », « à récupérer » ou « à écrire ».

Sans parcelle, seule l’étape « Site » est active. Commencez par [choisir une parcelle](#site-parcel).

## L’écran {#start-screen}

| Zone | Contenu |
|---|---|
| Barre du haut | Menus « Fichier », « Affichage », « Aide » ; recherche d’adresse ; parcelle, surface et zone ; boutons à droite |
| Étapes, à gauche | Les étapes et le bouton « Projets » |
| Ligne d’actions | Titre de l’étape, outils, fond de carte « Plan IGN », « Photo » ou « OSM » |
| Liste, à gauche | Les couches de la carte, ou les sujets du règlement |
| Au centre | La carte, ou l’atelier volume ; une ligne de repères sous la carte |
| Détails, à droite | Le panneau de l’étape |
| En bas | L’assistant |

Les boutons « Liste » et « Détails » cachent ou montrent les panneaux. Sur un écran étroit, ils sont repliés à l’ouverture.

### Le clavier {#start-keys}

| Touches | Action |
|---|---|
| `Ctrl + K` | Chercher une adresse |
| `Ctrl + J` | Ouvrir l’assistant |
| `Ctrl + S` | Enregistrer le projet |
| `Ctrl + O` | Ouvrir un fichier `.polis` |
| `Alt + 1 à 6` | Aller à une étape |
| `F6`, `Maj + F6` | Passer d’une zone de l’écran à la suivante ou à la précédente |
| `Alt + T` | Aller aux outils de l’étape |
| `Échap` | Annuler ce qui est en cours |

La liste complète est dans « Aide », « Raccourcis du clavier ».

## Les projets {#start-projects}

Un projet réunit votre travail sur une parcelle. Le bouton « Projets » ouvre la liste.

- « Votre prénom » est facultatif. Il est écrit à côté de chaque version.
- « Ouvrir » reprend un projet. « Versions » montre ses états précédents.
- « Corbeille » garde un projet supprimé 90 jours.
- « Changer de personne » recharge la page avant que quelqu’un d’autre s’assoie.

Si une parcelle a déjà du travail, Polis demande « À qui est ce projet ? ». Choisissez « Continuer ce projet » ou « Commencer le vôtre ». Rien n’est effacé. Tous ceux qui utilisent le même ordinateur voient les projets.

Dans la bibliothèque, Polis enregistre aussi de lui-même, toutes les deux minutes et quand vous quittez la fenêtre.

### Les fichiers .polis {#start-files}

« Enregistrer un fichier .polis » (menu « Fichier ») crée un fichier à garder ou à transmettre. « Ouvrir un fichier .polis… » le relit ; vous pouvez aussi le déposer sur la fenêtre.

| Le fichier contient | Il ne contient pas |
|---|---|
| Parcelle, dessin, brief, largeur de voie | Les clés |
| Relevé (photos et voix comprises), synthèse | Les conversations |
| Modèles importés ; pour un scan 3D, son nom, son placement et ses découpes | Le scan lui-même |
| Règles saisies par une personne, à contrôler et confirmer de nouveau | Les règles lues par Polis |

Attention : un fichier avec un relevé peut contenir des images et des voix de personnes. Ne le donnez qu’à votre groupe.

## Où sont les données {#start-data}

Le travail est gardé sur l’ordinateur qui fait tourner Polis : dans ce navigateur, et dans la bibliothèque des projets quand Polis en a une. Les règles confirmées restent dans le navigateur ; elles ne partent ni dans les versions ni dans les sauvegardes. Le travail fait dans un autre navigateur ne se voit pas.

- « Sauvegarder sur un autre disque », dans « Projets », copie les projets sur une clé USB ou un autre disque.
- « Retrouver d’anciens projets » cherche les projets restés sur l’ordinateur.
- Dans les réglages, la « Base de connaissance PLU » s’exporte et s’importe.

Polis a besoin d’internet pour la plupart des données. La recherche d’adresse ne marche pas sans connexion.

## Clair, sombre et table tactile {#start-display}

Le bouton « Clair » ou « Sombre », en haut à droite, change l’apparence. Le plan, la maquette et les documents restent sur fond clair.

Le bouton « Table » est fait pour un grand écran tactile où deux personnes se font face. Il agrandit boutons et textes. « Demi-tour » tourne la carte, la maquette, la vue réaliste ou le mur des « Études » pour la personne en face ; il est grisé sur le plan 2D de l’atelier. Les panneaux ne tournent pas.

En mode table, les actions à ne pas faire par accident (retenir une règle, effacer) demandent un geste lent : faites glisser le rond jusqu’à un bout, levez le doigt, touchez « Confirmer ». « Sans glisser » remplace le glissement par des touchers séparés.

## Mises à jour {#start-updates}

L’application installée propose « Rechercher une mise à jour… » dans le menu « Aide ». Sous Windows et Linux, elle propose aussi d’elle-même les nouvelles versions, dans une carte en bas à droite : « Télécharger », puis « Redémarrer maintenant ». Vous pouvez travailler pendant le téléchargement, et « Plus tard » range la carte. Sur Mac, la carte ouvre la page de téléchargement. Polis ouvert dans un navigateur n’a pas cette commande.

L’installateur n’est pas signé : Windows peut afficher un avertissement de programme inconnu.
