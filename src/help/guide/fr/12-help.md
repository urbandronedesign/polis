# Aide

Les problèmes courants et leur remède, le clavier, vos données, les mots du métier et ce que Polis ne fait pas.

## Problème, cause, remède {#help-problems}

### Projets et enregistrement {#help-save}

| Message ou signe | Cause | Que faire |
|---|---|---|
| « Choisissez d’abord une parcelle. » | Aucune parcelle ouverte | Cherchez une adresse, ou cliquez une parcelle |
| « Dessin non enregistré : mémoire du navigateur pleine » | Le navigateur n’a plus de place | « Fichier », « Enregistrer un fichier .polis », puis libérez de la place |
| « Polis ne répond plus : rouvrez-le. » | Le programme local s’est arrêté | Rouvrez Polis ; le travail reste dans le navigateur |
| « Le disque est plein : rien n’a été enregistré. » | Disque sans place | Libérez de la place et réessayez |
| « Quelqu’un d’autre a enregistré ce projet entre-temps. » | Deux enregistrements en même temps | Choisissez dans « Projets », « Versions » |
| « Ce projet est dans la corbeille » | Supprimé de la liste | « Projets », puis « Remettre » |
| La fenêtre ne s’ouvre pas, « le port est pris » | Un autre programme occupe le port | Fermez-le ou redémarrez l’ordinateur ; vos dessins sont intacts |
| Le travail d’hier a disparu | Il est dans un autre navigateur, ou mis de côté | « Projets » : « Travail mis de côté », « Retrouver d’anciens projets » |

### Site, règles et données {#help-data}

| Message ou signe | Cause | Que faire |
|---|---|---|
| « non récupéré » | Le service n’a pas répondu ; cela ne veut pas dire « rien » | Vérifiez internet, redemandez plus tard |
| « Chargement » qui dure | Service lent | Attendez ; ce n’est pas un résultat |
| « non déterminé » | Aucune source officielle à citer | Lisez le document, demandez en mairie |
| « Aucune zone GPU sur cette parcelle » | Zonage non publié, ou service indisponible | Vérifiez sur le Géoportail de l’urbanisme |
| La recherche d’adresse ne répond pas | Pas de connexion | Reconnectez-vous |

### Atelier, imports, vue Google {#help-workshop}

| Message ou signe | Cause | Que faire |
|---|---|---|
| « La vue 3D n’a pas pu démarrer : WebGL est indisponible » | Navigateur ou carte graphique | Mettez à jour, essayez un autre navigateur |
| « Terrain IGN non reçu : rien à terrasser. » | Le terrain n’est pas arrivé | Vérifiez internet, puis rouvrez l’atelier |
| « Le dessin ou les réglages ont changé : cherchez à nouveau. » | Les solutions valaient pour l’ancien dessin | Relancez la recherche |
| « Choisissez d’abord le volume à couper. » | Plusieurs volumes, aucun choisi | Touchez le volume, puis relancez |
| « Format non reconnu » | Extension non lue | Exportez en `.glb`, `.obj` ou `.3dm` |
| « Blender n’est pas installé » | Un `.blend` demande Blender | Exportez en `.glb` depuis Blender |
| « Aucun volume lisible » (Rhino) | Pas de maillage de rendu | Affichez en Ombré, enregistrez sans « Save small » |
| « Ce PLY est un nuage de points » | Ce n’est pas un scan en splats | Choisissez le fichier final de l’entraînement |
| « Hauteur incertaine, vérifiez » (scan) | Le sol du scan n’est pas net | Réglez « Pied du scan » |
| « Clé Cesium refusée » | Clé fausse ou sans droit de lecture | Vérifiez la clé et le droit « assets:read » |
| « Votre compte Cesium n’a pas accès aux tuiles 3D de Google » | La ressource manque au compte | Ajoutez-la sur ion.cesium.com |
| « Limite atteinte » (vue Google) | Limite mensuelle que vous avez fixée | Changez-la dans les réglages, ou travaillez dans l’atelier |
| La ville Google se vide | Ouverture de plus de trois heures | Revenez à l’atelier et rouvrez la vue |

### Assistant et documents {#help-assistant}

| Message ou signe | Cause | Que faire |
|---|---|---|
| « Ollama ne répond pas » | Pas installé ou pas démarré | Lancez Ollama |
| « Ollama marche, sans aucun modèle installé. » | Aucun modèle | Installez un modèle qui gère les outils |
| Le modèle « ne voit aucune donnée » | Il n’utilise pas les outils | Choisissez un autre modèle |
| « Limite de jetons de cette conversation atteinte » | Plafond des réglages | Nouvelle conversation, ou plafond plus haut |
| Texte retiré d’une réponse | Phrase sans source sur une règle ou un chiffre | Lisez l’extrait montré |
| « Fenêtre bloquée » à l’export | Le navigateur bloque les fenêtres | Autorisez-les pour Polis |
| « Mise en page impossible » | Une partie du dossier a échoué | Relancez ; réessayez les cartes |

## Le clavier {#help-keys}

| Touches | Action |
|---|---|
| `F1` | Ouvrir ou fermer le guide |
| `Ctrl + K` | Chercher une adresse |
| `Ctrl + J` | Ouvrir l’assistant |
| `Ctrl + S` | Enregistrer le projet |
| `Ctrl + O` | Ouvrir un fichier `.polis` |
| `Alt + 1 à 5` | Aller à une étape |
| `F6`, `Maj + F6` | Zone suivante ou précédente de l’écran |
| `Alt + T` | Aller aux outils de l’étape |
| Flèches gauche et droite | Passer d’un outil au suivant |
| `Échap` | Annuler ce qui est en cours |

Dans [l’atelier](#volume-draw) :

| Touches | Action |
|---|---|
| `P`, `R`, `L`, `M`, `C`, `D`, `A` | Pousser-tirer, rectangle, polygone, déplacer, scinder, mesurer, planter |
| `E` | Étage seul |
| `O` | Commandes « Modifier » |
| `Ctrl + Z`, `Ctrl + Y` | Annuler, rétablir |
| `Ctrl + D` | Dupliquer |
| `Ctrl + A` | Tout choisir |
| `Ctrl + G`, `Ctrl + Maj + G` | Grouper, dégrouper |
| `Page ↑`, `Page ↓` | Un étage de plus ou de moins |
| `Suppr` | Retirer ce qui est choisi |
| Chiffres, puis `Entrée` | Taper une mesure |

Pour les touches de « Forme », voyez [« Modifier la forme »](#volume-shape), ou pressez `?` dans ce mode. Toutes les listes sont aussi dans « Aide », « Raccourcis du clavier ».

## Vos données {#help-privacy}

| Quoi | Où |
|---|---|
| Brief, dessin, dossier, règles confirmées | Dans le navigateur de cet ordinateur |
| Projets, versions, fichiers des modèles | Dans la bibliothèque de l’ordinateur, quand Polis en a une |
| Conversations gardées | Dans la bibliothèque, pas dans les `.polis` |
| Clés (Cesium, assistant) | Chiffrées par Windows pour votre compte ; ailleurs, en mémoire seulement |
| Scan 3D | Jamais copié : seuls nom, placement et découpes |

« Fichier », « Mes données… », dans l’application installée, montre les dossiers. Les règles confirmées restent dans le navigateur : ni les versions, ni les sauvegardes, ni les `.polis` ne les portent. Tous ceux qui utilisent cet ordinateur voient les projets.

Sortent de l’ordinateur : les demandes aux services de données (la parcelle et le secteur), la recherche d’adresse, la clé Cesium vers Cesium quand vous ouvrez la vue réaliste, et ce que vous envoyez à l’assistant selon [la voie choisie](#write-providers).

Pour sauvegarder : « Sauvegarder sur un autre disque » dans « Projets ». La copie de chaque jour reste sur le même ordinateur et ne protège pas d’une panne de disque. Effacer un prénom ne change pas le travail.

## Glossaire {#help-glossary}

| Terme | Sens | En anglais |
|---|---|---|
| PLU | Document d’urbanisme de la commune | Local urban plan |
| Règlement | Texte des règles du PLU | Written regulations |
| Zonage | Découpage du territoire en zones | Zoning |
| Destination | Usage d’un bâtiment au sens des règles | Permitted use |
| Emprise au sol | Surface couverte par le bâti, selon la définition du document | Building footprint |
| Surface de plancher | Surface réglementaire des planchers | Regulatory floor area |
| Surface utile | Surface qu’on utilise vraiment | Usable area |
| Gabarit | Forme maximale d’un bâtiment | Building envelope |
| Filet | Trait du plan qui fixe une façade ou une hauteur | Plan line rule |
| Égout | Bas du toit, haut des murs | Eaves |
| Faîtage | Sommet du toit | Ridge |
| Recul, retrait | Distance à une limite | Setback |
| Parcelle | Terrain au cadastre | Land parcel |
| Cadastre | Plan officiel des parcelles, indicatif | Land registry map |
| ABF | Architecte des Bâtiments de France | State heritage architect |
| Servitude | Contrainte attachée à un terrain | Easement |
| RNU | Règlement national, sans PLU local | National planning rules |
| Plan masse | Vue de dessus du projet et de ses abords | Site plan |
| Coupe | Vue d’une tranche verticale | Section |
| Terrassement | Travail de la terre pour poser le bâtiment | Earthworks |
| Déblai, remblai | Terre creusée, terre apportée | Cut, fill |
| Talus | Pente de terre entre deux niveaux | Bank |
| Palier | Partie plate entre deux talus | Step in a bank |
| Mur de soutènement | Mur qui retient la terre | Retaining wall |
| Plateforme | Sol plat où se pose un volume | Platform |
| ±0,00 | Niveau de départ des hauteurs du projet | Project datum |
| NGF | Référence officielle des altitudes | French levelling datum |
| GPU | Géoportail de l’urbanisme | National planning portal |
| IGN | Institut national de l’information géographique et forestière | National mapping agency |

Ces mots ont un sens précis dans chaque document : la définition écrite du PLU passe avant ce tableau.

## Ce que Polis ne fait pas {#help-limits}

- Polis ne donne pas d’avis juridique et ne dit pas qu’un projet est conforme.
- Polis ne calcule pas la capacité constructible et ne donne pas de verdict sur un projet.
- Polis ne remplace ni un géomètre, ni une étude de sol, de vent, d’acoustique ou d’ensoleillement réglementaire.
- Polis ne dessine pas à votre place et ne retient aucune règle sans vous.
- Polis ne garantit pas les données des services qu’il interroge ; « non récupéré » reste possible.
- Polis ne mesure pas dans la vue Google ni dans un scan.
- Polis ne sert pas à un usage commercial : c’est un outil d’enseignement.
- Polis ne marche pas entièrement sans internet.

En cas de doute, demandez à votre enseignant, puis à la mairie.
