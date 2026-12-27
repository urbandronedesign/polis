# Polis partagé au labo

Un ordinateur fait tourner Polis, les autres l'ouvrent dans Edge ou Chrome. Prévu pour environ 3 personnes, sur le réseau du labo seulement.

## Mettre en route
1. Sur l'ordinateur serveur : dans l'application Windows, **Fichier → Partager sur le réseau du labo…** ; ou, depuis le dossier du projet, `npm run build` puis `npm run lab`.
2. Si Windows demande une autorisation, ne cocher que « Réseaux privés ».
3. Sur les autres ordinateurs, ouvrir l'adresse affichée et saisir le code.

L'ordinateur serveur doit rester allumé, sans mise en veille, et garder la même adresse : demander au service informatique une adresse fixe. Si elle change, les dessins restent dans chaque navigateur, mais sous l'ancienne adresse. D'où l'intérêt d'enregistrer ses projets (`.polis`).

## Réglages
`%APPDATA%\Polis\lab.json`, créé au premier partage. Pour proposer l'assistant à tout le monde sans rien régler, y ajouter :

```json
"llm": { "url": "http://ADRESSE-DU-SERVEUR:PORT", "model": "NOM-DU-MODELE", "name": "Nom affiché" }
```

Pour changer le code, le modifier dans ce fichier (8 lettres ou chiffres au moins), puis relancer le partage.

## Ce qui est à chacun
- Dessins, conversations et règles PLU retenues : dans le navigateur de chaque ordinateur.
- Clé Cesium : une par personne (offre gratuite individuelle), gardée en mémoire 12 h au plus. Celle du serveur n'est jamais transmise. Les tuiles de Google vont directement de Google à chaque ordinateur : leurs conditions interdisent de les stocker ou de les redistribuer.

## Limites
- Les échanges ne sont pas chiffrés (http) : une personne qui écoute le réseau du labo pourrait lire le code et les clés Cesium. À réserver à un réseau de confiance.
- Ne pas faire tourner un autre site web sur l'ordinateur serveur, à la même adresse : les navigateurs lui enverraient aussi le laissez-passer de Polis.
- Seules les adresses privées sont acceptées. Ne jamais ouvrir ce port sur internet.
- Pas de projets partagés ni de travail à plusieurs sur un même dessin.
