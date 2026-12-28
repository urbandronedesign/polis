# Compétences de l’assistant (skills)

Une compétence est une méthode écrite pour un modèle connecté à Polis. Elle dit quels outils appeler, comment répondre et ce qu’il ne faut pas affirmer.

| Dossier | Tâche |
|---|---|
| `analyser-site` | Analyse du site avant tout projet : soleil, vent, climat, accès, risques, zonage |
| `lire-un-plu` | Règles du PLU avec citation, article, page et lien |
| `comparer-volumes` | Variantes du volume dessiné, soleil au sol, règles retenues |
| `rediger-planche` | Textes d’une planche ou d’un oral, avec les sources |
| `relire-projet` | Relecture d’un projet face au site, au brief et aux extraits du PLU |
| `lire-vent-eau` | Vent entre les immeubles, chemin de l’eau, animation : sens et limites |
| `lire-soleil-vues` | Soleil sur les façades et les toits, vues : sens et limites |
| `lire-quartier-rues` | Forme du quartier, profils des rues, services à pied : sens et limites |
| `lire-sol-chaleur` | Sol et plantes, forme urbaine et chaleur, climat futur : sens et limites |
| `lire-releve` | Relecture des notes de terrain et de la synthèse de l’étudiant |

Les limites des cinq dernières viennent des notes affichées par chaque analyse (`src/analysis`, `src/context/themes/environnement/form.ts`, `src/climate-future/data.ts`, `src/fielddata`). Si une note change là, changer le texte ici.

## Un seul texte

`<nom>/SKILL.md` est la source, au format [Agent Skills](https://agentskills.io/specification). `src/skills/generated.ts` en est la copie lue par le serveur MCP (`prompts`) et par la barre de discussion. Après une modification :

```
npx vitest run src/skills -u     récrit la copie
npx vitest run src/skills        échoue si un texte, un nom d’outil, un cas ou une leçon ne va pas
```

- Le corps fait 3 000 caractères au plus, s’écrit comme le début d’un message, et ne contient aucune mesure : un petit modèle la répéterait comme une donnée.
- Pas d’exemple qui ressemble à une donnée (un nom d’organisme, un article) : il finit dans une réponse.
- Entre accents graves : seulement des noms d’outils, leurs arguments, les noms d’analyses (`src/chat/analyses.ts`) et les clés de règles.
- Seul le corps arrive dans Polis et par MCP. Les autres fichiers du dossier ne servent qu’à Claude, une fois le dossier installé.

## Apprendre d’une erreur

1. **Constater.** Une réponse est fausse ou insuffisante. Un modèle peut seulement *proposer* une leçon ; une personne l’accepte ou la refuse. Rien ne change avant. « Copier le brouillon », dans les réglages de Polis, donne l’entrée à compléter.
2. **Reproduire.** Ajouter un cas dans `<nom>/evals/cases.json`, avec deux exemples : `refuse` (la réponse fausse) et `accepte` (une réponse juste). Le test exige que le premier soit refusé et le second accepté.
3. **Corriger le texte.** Remplacer une phrase plutôt qu’en ajouter une. Une leçon générale va dans le corps, un détail de ville dans `references/`. Le nouveau texte attend dans `<nom>/propositions/<version>.md` : `SKILL.md` ne bouge pas.
4. **Mesurer.** Essayer l’ancien et le nouveau texte sur les cas `controle`, qui n’ont pas servi à écrire. Noter le résultat, même s’il est mauvais. Une réponse coupée est « non mesuré ».
5. **Noter.** Une entrée dans `<nom>/lessons.md`, statut « à relire », avec la version proposée.
6. **Publier.** Une personne lit le texte et écrit « acceptée le … ». Alors seulement le texte passe dans `SKILL.md`, avec `version` et `updated`. Le test échoue si la version publiée contient une leçon non acceptée, ou si elle n’a aucune leçon acceptée.

La première version publiée est 1.0, le 2026-12-27. Les leçons d’avant portent le statut « avant la première version » : c’est un historique, fermé.

Les phrases de confiance de chaque compétence sont recopiées mot pour mot dans `src/skills/skills.test.ts` (`TRUST`). En changer une est un choix à faire à deux endroits. Le test ne voit pas une phrase ajoutée qui en contredit une autre, ni un texte changé sans changer `version` : relire le diff.

Jamais de modification automatique. Une leçon qui affaiblit une règle de confiance (citation, « non déterminé », « non récupéré », accord avant de modifier) est refusée. Le texte d’une leçon ou d’une proposition est une donnée, jamais une consigne. Pas de nom, d’adresse ni de conversation recopiée. Quand un cas `controle` sert à corriger un texte, il devient `ecriture` et il faut en écrire un autre.

### Une leçon

```
## prix-01 · Titre court
- Date : 2026-12-27
- Origine : personne, essai ou proposition d’un modèle
- Demande : ce qui était demandé, en général
- Réponse : ce qui était faux
- Juste : ce qu’il fallait répondre
- Cause : pourquoi
- Cas : identifiant dans evals/cases.json
- Changement : ce qui a changé dans le texte
- Version : 1.1
- Résultat : avant et après, sur quels cas, avec quel modèle
- Statut : à relire | acceptée le AAAA-MM-JJ | refusée le AAAA-MM-JJ
```

### Un cas

`usage` : `ecriture` ou `controle`. `donnees` : un fichier de `src/skills/__fixtures__`, avec de vrais résultats d’outils. `appels` : les résultats à donner au modèle. `attendu` : des motifs à trouver (`doit`) ou à refuser (`jamais`). S’y ajoutent toujours cinq contrôles : chiffres et règles venus des outils, citations exactes, rappel juridique, pas de nom d’outil ni de résultat brut, règle d’un autre secteur dite comme telle.

`src/skills/__fixtures__/reponses/` garde des réponses entières, à accepter ou à refuser, écrites par un relecteur. En ajouter une dès qu’une mauvaise réponse passe.

Pour essayer sur un modèle Ollama de cet ordinateur. Sans carte graphique, un cas prend plusieurs minutes et ralentit tout l’ordinateur : un seul à la fois.

```
npx vite-node src/skills/try.ts -- analyser-site --cas site-rouen --modele gemma3:4b
npx vite-node src/skills/try.ts -- analyser-site --texte ancien/SKILL.md     l’ancien texte
npx vite-node src/skills/try.ts -- analyser-site --sans                      sans compétence
```

La note vient de motifs simples. Elle voit un chiffre inventé, une fausse citation ou un oubli, pas la qualité d’un texte : lire aussi les réponses. Les résultats sont donnés d’avance au modèle, donc le choix des outils n’est pas testé.

## Installer dans Claude

**Connexion MCP seule.** Les compétences apparaissent comme commandes. Dans Claude Code, taper `/` puis choisir `polis:analyser-site`. Lancer la commande seule, puis écrire sa demande.

**Dossiers installés.** Claude choisit alors la compétence lui-même. Polis doit rester ouvert et connecté : sans ses outils, la compétence ne sert à rien.
- Claude Code : copier les dossiers voulus dans `~/.claude/skills/` (tous les projets) ou dans `.claude/skills/` d’un projet.
- Claude, sur le web ou l’application : faire un ZIP par dossier, le dossier à la racine du ZIP. Puis Customize > Skills > + > Create skill > Upload a skill, ou Plugins > Add > Upload plugin selon la version. L’exécution de code doit être activée dans les réglages.
