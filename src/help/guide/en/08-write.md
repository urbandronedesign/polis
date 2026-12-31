# Writing: the assistant and the analysis file

This chapter covers the assistant at the bottom of the screen, the files you join to it, Claude through a separate connection, and the « Dossier d’analyse » (analysis file) to export. You remain the author: read every text a model writes.

## The assistant {#write-assistant}

It opens with `Ctrl + J`. It answers questions about the open parcel by reading Polis’s data, and shows its sources. Under the bar, choose a model first: without one, it does not answer. Choose a model that « lit le projet » (reads the project): without tools it sees no data and can only guess.

It offers sample questions and ready « Méthodes » (methods): analyse the site, read the PLU, compare volumes, read wind and water, read the district, write a board, review a project. They guide the assistant, they do not guarantee the answer.

A request that changes something (open a parcel, change the building, change step) waits for your click on « Autoriser » (allow) or « Refuser » (refuse).

### Rules in the answers {#write-rules}

A rule is never written in the model’s own words. Polis shows the official text of the extract, with its article and page. When a sentence of the model rests on no text that was read, it is withdrawn and Polis says so. When no source says it, the answer is « non déterminé » (not determined).

This filter is a net, not a proof: Polis cannot tell whether an extract applies to your project. Read the extract, open the official document, and retain the rule in the Rules step. The assistant never retains a rule for you.

It is an aid to decision, not legal advice.

## Choosing who answers {#write-providers}

The settings (« Assistant (barre du bas) », assistant in the bottom bar) offer several routes. What leaves the computer depends on the route.

| Route | What leaves | Cost |
|---|---|---|
| « Ollama, sur cet ordinateur » (on this computer) | Nothing to a service, except an address searched, sent to the IGN; an Ollama model flagged as « sur internet » (on the internet) sends like an online service | None |
| « Serveur de l’école ou de ce PC » (school server or this PC) | Your questions and parcel data go to that server; Polis cannot tell whether it passes them on | Depends on the server |
| « Claude, par clé API » (by API key) | Everything the assistant reads goes to Anthropic | Paid by use, apart from a Claude subscription |
| « Autre service internet » (other internet service) | Everything the assistant reads goes to that service | Depends on the service |
| Claude Desktop or Claude Code | See [the connection to Claude](#write-claude) | Your subscription |

On a Polis shared from another computer, the assistant is the lab’s, and you cannot put your own key there.

### Before the first sending {#write-consent}

Before the first sending over the internet, Polis asks « J’accepte, envoyer » (I accept, send) and says to whom. These leave: your questions, the parcel and address, the site data, the brief, the drawing, extracts of the règlement. Your field notes and your synthesis leave only if you accept it at the first reading. Joined files leave too. Do not write a name or personal data in the brief.

If the destination or the model changes, Polis asks again before sending. Keys are encrypted by Windows for your account; elsewhere they stay in memory until Polis closes.

## Joining files and folders {#write-files}

The paperclip, « Ajouter à la conversation » (add to the conversation), adds files. You can also drop them on the bar or paste an image.

| Accepted | Limit |
|---|---|
| PDF, Word (`.docx`), text (`.txt`, `.md`, `.csv`, `.json`) | PDF 60 MB, Word 30 MB, text 5 MB |
| PNG, JPEG, WebP, HEIC if the browser can read it | Image 30 MB |
| Ten files per conversation | 150 MB in all |

For a spreadsheet, save as CSV; for a presentation or a DWG plan, export to PDF. The place and date of photos are removed. Nothing leaves before « Envoyer » (send). Joined files stay in the open conversation: they are neither in the history nor in the `.polis` file.

A joined document is never read as the official PLU. What it says about a rule carries a « à vérifier » (to check) note. What the model reads from a picture could not be checked: open the page to compare.

If the model cannot see pictures, Polis says so and offers to choose another model or to send without what it cannot see.

### Linking a folder {#write-folder}

« Lier un dossier… » (link a folder) lets the assistant open the useful files, read only: it changes and deletes nothing. It sees the names, then the pages of the files it opens, with 500 files at most in the list. The location of the folder on the computer is never sent. With a model on the internet, Polis asks for your consent for the folder. « Voir la liste » (see the list) shows what it can open, « Délier » (unlink) removes the link.

Polis does not open files whose name suggests a password or a key. Check all the same that the folder holds nothing confidential.

## Claude, through a separate connection {#write-claude}

Your Claude subscription cannot answer in Polis’s bar. The opposite works: Claude Desktop or Claude Code, with your account, reads the project open in Polis, on the same computer.

1. In the settings, « Connecter Claude (abonnement) » (connect Claude, subscription), tick « Laisser Claude lire le projet ouvert dans Polis » (let Claude read the open project).
2. With Claude Desktop: « Télécharger l’extension Polis » (download the extension), then in Claude Desktop: Settings, Extensions, Advanced settings, Install Extension, and choose `polis.mcpb`.
3. With Claude Code: copy the command shown into a terminal (Node.js required). `/mcp` shows the state.
4. Ask for example « Avec Polis, présente la parcelle ouverte. » (with Polis, present the open parcel).

A separate box allows requests for changes; it is off at each start, and each change waits for your click. Your notes and synthesis need one more box.

What Claude reads goes to Anthropic. Claude on the web and the mobile app cannot connect. Polis cannot check answers written in Claude as it does in its own bar: verify each rule with its quote. Files joined in Polis are not visible there.

## Keeping conversations {#write-history}

« Garder mes conversations sur cet ordinateur » (keep my conversations on this computer) puts them in « Historique » (history). Anyone who opens Polis on this computer can read them. They are not in `.polis` files. The extracts of an old conversation were read that day: they may have changed. « Effacer » (erase) is final; safety copies already made do not change.

A paid service counts tokens; the limit per conversation is set in the settings, and the assistant stops when it is reached.

## The analysis file {#write-document}

Menu « Fichier » (file), « Dossier d’analyse : conclusion et mise en page… » (analysis file: conclusion and layout). Two tabs: « 1. Conclusion » and « 2. Mise en page » (layout). The parts of the file go from the site to the retained rules, maps, images, survey, your synthesis, conclusion, formal studies and sources. « Études formelles » (formal studies) shows all your proposals; open the step « Études » before the file, or the plans have no neighbours and no shadows.

### The conclusion {#write-conclusion}

Write it yourself, answering the questions: the parcel, strengths, constraints, open questions, leads for the brief. You can ask for a draft with « Rédiger la conclusion » (write the conclusion): the model receives only the facts Polis holds, then Polis removes the sentences that are not in them. « Voir ce qui part » (see what leaves) shows the list. A checkbox adds your notes. With an online service, consent is asked; the title, your first names, the course and the logo of the cover do not leave.

The numbers in square brackets point to the facts: keep them, they give the sources. « J’ai relu, j’accepte ce texte » (I have read it, I accept this text) says you have read it. « Proposer un autre brouillon » (propose another draft) writes another version, to compare.

### Exporting {#write-export}

| Output | How |
|---|---|
| « Exporter en PDF » | In the print window: « Enregistrer au format PDF » (save as PDF), scale 100 %, no margins |
| « Exporter en Word » | Word recalculates the pages: read them again; for the scale of plans, prefer PDF |
| « Exporter l’analyse en PDF » or « Markdown » | Menu « Fichier »: short file, parcel, site and rules |
| « Enregistrer l’image » (save the image) | Image of the model, in the workshop |
| « Plan masse » and « Coupe », DXF | See [drawings at scale](#volume-section) |

An image of the Google view goes into no document. A map that could not be fetched is flagged in the « Cartes » (maps) part; « Réessayer les cartes » (retry the maps) asks for it again. If « pas encore chargé » (not loaded yet) appears, wait for the site to finish loading and start again.

If the browser memory is full, the file is not saved: save the project to a file.
