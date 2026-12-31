# Écrire : l’assistant et le dossier

Ce chapitre couvre l’assistant en bas de l’écran, les fichiers que vous lui joignez, Claude par une connexion à part, et le « Dossier d’analyse » à exporter. Vous restez l’auteur : relisez tout texte écrit par un modèle.

## L’assistant {#write-assistant}

Il s’ouvre avec `Ctrl + J`. Il répond à des questions sur la parcelle ouverte en lisant les données de Polis, et montre ses sources. Sous la barre, choisissez d’abord un modèle : sans modèle, il ne répond pas. Choisissez un modèle qui « lit le projet » : sans outils, il ne voit aucune donnée et ne peut que deviner.

Il propose des exemples de questions et des « Méthodes » prêtes : analyser le site, lire le PLU, comparer des volumes, lire le vent et l’eau, lire le quartier, rédiger une planche, relire un projet. Elles guident l’assistant, elles ne garantissent pas la réponse.

Une demande qui change quelque chose (ouvrir une parcelle, modifier le bâtiment, changer d’étape) attend votre clic sur « Autoriser » ou « Refuser ».

### Les règles dans les réponses {#write-rules}

Une règle n’est jamais écrite dans les mots du modèle. Polis affiche le texte officiel de l’extrait, avec son article et sa page. Quand une phrase du modèle ne s’appuie sur aucun texte lu, elle est retirée et Polis le dit. Quand aucune source ne dit, la réponse est « non déterminé ».

Ce filtre est un filet, pas une preuve : Polis ne peut pas savoir si un extrait s’applique à votre projet. Lisez l’extrait, ouvrez le document officiel, et retenez la règle à l’étape Règles. L’assistant ne retient jamais une règle à votre place.

C’est une aide à la décision, pas un avis juridique.

## Choisir qui répond {#write-providers}

Les réglages (« Assistant (barre du bas) ») proposent plusieurs voies. Ce qui sort de l’ordinateur dépend de la voie.

| Voie | Ce qui part | Coût |
|---|---|---|
| « Ollama, sur cet ordinateur » | Rien vers un service, sauf l’adresse cherchée, envoyée à l’IGN ; un modèle Ollama signalé « sur internet » envoie comme un service en ligne | Aucun |
| « Serveur de l’école ou de ce PC » | Vos questions et les données de la parcelle vont à ce serveur ; Polis ne sait pas s’il les transmet | Selon le serveur |
| « Claude, par clé API » | Tout ce que l’assistant lit part chez Anthropic | Payant à l’usage, hors abonnement Claude |
| « Autre service internet » | Tout ce que l’assistant lit part chez ce service | Selon le service |
| Claude Desktop ou Claude Code | Voir [la connexion à Claude](#write-claude) | Votre abonnement |

Sur un Polis partagé depuis un autre ordinateur, l’assistant est celui du labo, et vous ne pouvez pas y mettre votre clé.

### Avant le premier envoi {#write-consent}

Avant le premier envoi sur internet, Polis demande « J’accepte, envoyer » et dit à qui. Partent : vos questions, la parcelle et l’adresse, les données du site, le brief, le dessin, des extraits du règlement. Vos notes de terrain et votre synthèse ne partent que si vous l’acceptez à la première lecture. Les fichiers joints partent aussi. N’écrivez pas de nom ni de donnée personnelle dans le brief.

Si la destination ou le modèle change, Polis redemande avant d’envoyer. Les clés sont chiffrées par Windows pour votre compte ; ailleurs elles restent en mémoire jusqu’à la fermeture.

## Joindre des fichiers et des dossiers {#write-files}

Le trombone, « Ajouter à la conversation », ajoute des fichiers. Vous pouvez aussi les déposer sur la barre ou coller une image.

| Accepté | Limite |
|---|---|
| PDF, Word (`.docx`), texte (`.txt`, `.md`, `.csv`, `.json`) | PDF 60 Mo, Word 30 Mo, texte 5 Mo |
| PNG, JPEG, WebP, HEIC si le navigateur le lit | Image 30 Mo |
| Dix fichiers par conversation | 150 Mo au total |

Pour un tableur, enregistrez en CSV ; pour une présentation ou un plan DWG, exportez en PDF. Le lieu et la date des photos sont retirés. Rien ne part avant « Envoyer ». Les fichiers joints restent dans la conversation ouverte : ils ne sont ni dans l’historique, ni dans le `.polis`.

Un document joint n’est jamais lu comme le PLU officiel. Ce qu’il dit sur une règle porte une mention « à vérifier ». Ce que le modèle lit sur une image n’a pas pu être contrôlé : ouvrez la page pour comparer.

Si le modèle ne voit pas les images, Polis le dit et propose de choisir un autre modèle ou d’envoyer sans ce qu’il ne voit pas.

### Lier un dossier {#write-folder}

« Lier un dossier… » laisse l’assistant ouvrir les fichiers utiles, en lecture seule : il ne modifie ni ne supprime rien. Il voit les noms, puis les pages des fichiers qu’il ouvre, 500 fichiers au plus dans la liste. L’emplacement du dossier sur l’ordinateur ne part jamais. Avec un modèle sur internet, Polis demande votre accord pour le dossier. « Voir la liste » montre ce qu’il peut ouvrir, « Délier » retire le lien.

Polis n’ouvre pas les fichiers dont le nom évoque un mot de passe ou une clé. Vérifiez quand même que le dossier ne contient rien de confidentiel.

## Claude, par une connexion à part {#write-claude}

Votre abonnement Claude ne peut pas répondre dans la barre de Polis. L’inverse marche : Claude Desktop ou Claude Code, avec votre compte, lit le projet ouvert dans Polis, sur le même ordinateur.

1. Dans les réglages, « Connecter Claude (abonnement) », cochez « Laisser Claude lire le projet ouvert dans Polis ».
2. Avec Claude Desktop : « Télécharger l’extension Polis », puis dans Claude Desktop : Settings, Extensions, Advanced settings, Install Extension, et choisissez `polis.mcpb`.
3. Avec Claude Code : copiez la commande affichée dans un terminal (Node.js requis). `/mcp` montre l’état.
4. Demandez par exemple « Avec Polis, présente la parcelle ouverte. »

Une case à part autorise les demandes de changement ; elle est coupée à chaque démarrage, et chaque changement attend votre clic. Vos notes et synthèse demandent une case de plus.

Ce que Claude lit part chez Anthropic. Claude sur le web et l’application mobile ne peuvent pas se connecter. Polis ne peut pas relire les réponses écrites dans Claude comme il le fait dans sa barre : vérifiez chaque règle avec sa citation. Les fichiers joints dans Polis n’y sont pas visibles.

## Garder les conversations {#write-history}

« Garder mes conversations sur cet ordinateur » les range dans « Historique ». Elles sont lisibles par toute personne qui ouvre Polis sur cet ordinateur. Elles ne sont pas dans les `.polis`. Les extraits d’une conversation ancienne ont été lus ce jour-là : ils ont pu changer. « Effacer » est définitif ; les copies de sécurité déjà faites ne changent pas.

Un service payant compte des jetons ; la limite par conversation se règle dans les réglages, et l’assistant s’arrête quand elle est atteinte.

## Le dossier d’analyse {#write-document}

Menu « Fichier », « Dossier d’analyse : conclusion et mise en page… ». Deux onglets : « 1. Conclusion » et « 2. Mise en page ». Les parties du dossier vont du site aux règles retenues, aux cartes, aux images, au relevé, à votre synthèse, à la conclusion, aux études formelles et aux sources. « Études formelles » montre toutes vos propositions ; ouvrez l’étape « Études » avant le dossier, sinon les plans n’ont ni voisins ni ombres.

### La conclusion {#write-conclusion}

Écrivez-la vous-même, en répondant aux questions : la parcelle, les atouts, les contraintes, les questions ouvertes, les pistes pour le brief. Vous pouvez demander un brouillon avec « Rédiger la conclusion » : le modèle ne reçoit que les faits que Polis possède, puis Polis retire les phrases qui n’y sont pas. « Voir ce qui part » montre la liste. Une case à cocher ajoute vos notes. Avec un service en ligne, un accord est demandé ; le titre, vos prénoms, le cours et le logo de la couverture ne partent pas.

Les numéros entre crochets renvoient aux faits : gardez-les, ils donnent les sources. « J’ai relu, j’accepte ce texte » dit que vous l’avez lu. « Proposer un autre brouillon » écrit une autre version, à comparer.

### Exporter {#write-export}

| Sortie | Comment |
|---|---|
| « Exporter en PDF » | Dans la fenêtre d’impression : « Enregistrer au format PDF », échelle 100 %, sans marges |
| « Exporter en Word » | Word recalcule les pages : relisez-les ; pour l’échelle des plans, préférez le PDF |
| « Exporter l’analyse en PDF » ou « Markdown » | Menu « Fichier » : dossier court, parcelle, site et règles |
| « Enregistrer l’image » | Image de la maquette, dans l’atelier |
| « Plan masse » et « Coupe », DXF | Voir [les dessins à l’échelle](#volume-section) |

Une image de la vue Google ne va dans aucun document. Une carte non récupérée est signalée dans la partie « Cartes » ; « Réessayer les cartes » la redemande. Si « pas encore chargé » apparaît, attendez la fin du chargement du site puis relancez.

Si la mémoire du navigateur est pleine, le dossier n’est pas enregistré : enregistrez le projet dans un fichier.
