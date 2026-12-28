# Lire les règles

L’étape « Règles » montre le zonage de la parcelle et le règlement d’urbanisme applicable. Ce chapitre décrit la démarche. Il ne donne aucune règle.

> Aide à la décision, pas un avis juridique. Vérifiez chaque règle dans le document officiel.

## La règle de confiance {#rules-trust}

- Polis n’énonce pas une règle sans sa source officielle : le Géoportail de l’urbanisme (GPU) ou le document officiel.
- Sans source officielle, la règle est « non déterminé ». Polis ne devine pas. Cela ne veut pas dire que la règle n’existe pas.
- Chaque extrait montre les mots exacts, l’article, la page quand elle est connue et un lien « document ».
- Vous confirmez chaque règle. La vérification du brief ne compare qu’avec les règles confirmées.

Polis lit les règles sans intelligence artificielle. Il peut se tromper : de sujet, de secteur ou d’exception. La responsabilité de la lecture reste la vôtre.

## Paris, Nantes et ailleurs {#rules-towns}

| Où est la parcelle | Ce que Polis donne |
|---|---|
| Paris et Nantes Métropole | Les extraits du règlement, avec des valeurs que vous pouvez retenir |
| Ailleurs | Les articles de votre zone, mot pour mot, sans chiffres ; vous pouvez [saisir une règle avec sa preuve](#rules-typed) |

Ailleurs qu’à Paris et Nantes, l’écran dit : « Polis a trouvé les articles, mais ne donne pas de chiffres ici ; lisez-les dans le règlement. » Un encadré « À vérifier » peut aussi dire que personne n’a comparé les extraits au document.

## Le zonage {#rules-zoning}

En haut du panneau :

- « Zonage · source officielle » : la zone, ou « non déterminé ».
- Le type de document, sa date d’approbation et le lien « document ».
- Selon le lieu, des faits lus sur les plans de la ville, marqués « À vérifier au plan ».
- « Prescriptions » et « Servitudes d’utilité publique (SUP) » : ce que le GPU publie sur la parcelle. Les servitudes nombreuses d’un même genre sont repliées, aucune n’est retirée.

Une ligne liée à la carte la montre quand vous la cliquez.

### Cas particuliers {#rules-special}

- « RNU » : la commune n’a pas de document local. Il n’y a pas de règles PLU à extraire.
- Carte communale : il n’y a pas de règlement écrit à lire.
- Site patrimonial couvert par un plan de sauvegarde (PSMV) : ses règles sont dans son propre règlement. Hors du Marais à Paris, Polis ne le lit pas et toute règle est non déterminée.
- Pas de document au GPU : Polis ne lit aucune règle.

## Récupérer le règlement {#rules-fetch}

1. Cliquez « Récupérer le règlement » dans la ligne d’actions, ou « Récupérer via le GPU » dans le panneau.
2. Polis télécharge le règlement en vigueur et lit le chapitre de votre zone.
3. « Document officiel » ou « Ouvrir le doc » ouvre le PDF. Gardez-le à côté.

À gauche, « Sujets du règlement » liste chaque sujet avec son état. Cliquez un sujet pour l’ouvrir.

| État affiché | Sens |
|---|---|
| « pas encore lu » | Le règlement n’a pas été récupéré |
| « au plan, à vérifier » | La réponse est sur un plan de la ville |
| « à lire » ou un nombre de valeurs | Des extraits attendent votre lecture |
| « retenue » ou une coche | Vous avez retenu la valeur |
| « non déterminé » | Aucun passage trouvé : la règle peut exister, cherchez-la dans le document |
| « à revoir » | Une valeur retenue a été retirée : lisez la raison |

« Retrouver un passage » : collez une phrase, puis « Chercher ce passage ». Polis donne sa page et sa zone dans le document. Il n’en lit aucun chiffre.

## Lire un extrait et retenir une valeur {#rules-retain}

La section « Lecture du règlement » montre, sujet par sujet, les passages exacts.

1. Lisez la citation en entier. Ouvrez « Lire la suite » ; Polis signale quand la suite contient une exception ou une condition.
2. Ouvrez « document » et vérifiez l’article, la zone et le secteur.
3. Cliquez « Retenir » avec la valeur qui s’applique.

Ne retenez pas une valeur sur la seule foi du bouton. Lisez aussi « Autres mesures citées, qui ne donnent pas la règle » et « Autres secteurs et cas particuliers ». Pour un cas particulier, cochez que votre parcelle y est : le bouton reste grisé sans cela.

Les libellés « Formule », « Non réglementé », « Voir document graphique », « Voir dispositions générales » et « À lire » veulent dire qu’il n’y a pas de valeur unique à retenir. Suivez le renvoi.

« Annuler ce choix » retire une valeur retenue. « Définitions du règlement » cite les définitions, qui disent comment chaque règle se mesure.

### La confirmation une à une {#rules-confirm}

Sous « Règlement », une règle à confirmer apparaît seule, avec sa citation. « Confirmer » la garde ; « Non déterminé » la refuse. Un compteur dit combien sont confirmées.

Au doigt, et toujours en mode table, confirmer demande un geste lent. Une valeur confirmée par ce geste porte la mention « À relire avec l’enseignant ».

Un PLU déjà lu sur cet ordinateur est repris. Une valeur retenue sur une autre parcelle revient « à confirmer » : vérifiez qu’elle s’applique ici. Si Polis indique une « Lecture ancienne », récupérez de nouveau le règlement.

## Saisir une règle avec sa preuve {#rules-typed}

Cette saisie est offerte là où Polis trouve un document et une zone, mais ne donne pas de chiffres. Elle ne l’est pas pour une commune au RNU, une carte communale ou un PSMV que Polis ne lit pas.

1. Cliquez « Saisir une règle », ou « Saisir une règle depuis cet extrait ».
2. Remplissez le sujet, la « Valeur », l’« Unité », l’« Article », la « Page du PDF » et la « Citation exacte ». Recopiez la phrase entière, avec ses exceptions. La page est celle du lecteur PDF.
3. Cliquez « Contrôler la preuve ». Polis vérifie que les mots sont à cette page. Il ne vérifie pas que la règle s’applique à votre parcelle.
4. Cochez chaque point « À vérifier avant de confirmer », relisez, puis « Confirmer cette règle ».

La règle est marquée « Saisie par une personne » et vaut pour cette parcelle seulement. Polis ne comprend pas le texte et peut laisser passer une erreur. Si le document est scanné, Polis ne peut pas contrôler la citation : vous pouvez seulement « Garder comme note », utilisée nulle part.

Si le règlement ou la zone change, la règle n’est plus utilisée tant que vous ne l’avez pas relue.

## Les calculs propres à Paris {#rules-paris}

La section « Formules Paris (indicatif) » peut apparaître, avec « Largeur de voie » à mesurer sur votre plan. Toutes les entrées sont visibles. Ce résultat n’est jamais une règle confirmée.

## Après les règles {#rules-next}

« Passer au projet : le brief » ouvre la suite. « Revenir au site » retourne à l’analyse. La partie « Export » produit le dossier d’analyse.

Avant de vous appuyer sur une règle : avez-vous ouvert le document, lu l’article entier et vérifié la zone ?
