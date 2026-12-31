# Help

Common problems and what to do, the keyboard, your data, the words of the trade and what Polis does not do.

## Problem, cause, remedy {#help-problems}

### Projects and saving {#help-save}

| Message or sign | Cause | What to do |
|---|---|---|
| « Choisissez d’abord une parcelle. » (choose a parcel first) | No parcel open | Search an address, or click a parcel |
| « Dessin non enregistré : mémoire du navigateur pleine » (drawing not saved, browser memory full) | The browser has no room left | « Fichier », « Enregistrer un fichier .polis », then free some space |
| « Polis ne répond plus : rouvrez-le. » (Polis no longer answers) | The local program has stopped | Open Polis again; the work stays in the browser |
| « Le disque est plein : rien n’a été enregistré. » (disk full) | No room on the disk | Free space and try again |
| « Quelqu’un d’autre a enregistré ce projet entre-temps. » (someone else saved meanwhile) | Two savings at once | Choose in « Projets », « Versions » |
| « Ce projet est dans la corbeille » (in the bin) | Removed from the list | « Projets », then « Remettre » (put back) |
| The window does not open, « le port est pris » (the port is taken) | Another program uses the port | Close it or restart the computer; your drawings are intact |
| Yesterday’s work has gone | It is in another browser, or set aside | « Projets »: « Travail mis de côté » (set aside work), « Retrouver d’anciens projets » (find old projects) |

### Site, rules and data {#help-data}

| Message or sign | Cause | What to do |
|---|---|---|
| « non récupéré » (not retrieved) | The service did not answer; it does not mean « nothing » | Check the internet, ask again later |
| « Chargement » (loading) that lasts | Slow service | Wait; it is not a result |
| « non déterminé » (not determined) | No official source to quote | Read the document, ask at the town hall |
| « Aucune zone GPU sur cette parcelle » (no zone on this parcel) | Zoning not published, or service unavailable | Check on the Géoportail de l’urbanisme |
| Address search does not answer | No connection | Reconnect |

### Workshop, imports, Google view {#help-workshop}

| Message or sign | Cause | What to do |
|---|---|---|
| « La vue 3D n’a pas pu démarrer : WebGL est indisponible » (3D could not start) | Browser or graphics card | Update, try another browser |
| « Terrain IGN non reçu : rien à terrasser. » (terrain not received) | The terrain has not arrived | Check the internet, then open the workshop again |
| « Le dessin ou les réglages ont changé : cherchez à nouveau. » (drawing or settings changed, search again) | The solutions were for the old drawing | Start the search again |
| « Choisissez d’abord le volume à couper. » (pick the volume to cut first) | Several volumes, none picked | Tap the volume, then start again |
| « Format non reconnu » (format not recognised) | Extension not read | Export to `.glb`, `.obj` or `.3dm` |
| « Blender n’est pas installé » (Blender not installed) | A `.blend` needs Blender | Export to `.glb` from Blender |
| « Aucun volume lisible » (no readable volume, Rhino) | No render mesh | Show in Shaded mode, save without « Save small » |
| « Ce PLY est un nuage de points » (a point cloud) | Not a splat scan | Choose the final file of the training |
| « Hauteur incertaine, vérifiez » (height uncertain, scan) | The scan’s ground is unclear | Set « Pied du scan » |
| « Clé Cesium refusée » (key refused) | Wrong key or no read right | Check the key and the « assets:read » right |
| « Votre compte Cesium n’a pas accès aux tuiles 3D de Google » (no access to Google tiles) | The asset is missing from the account | Add it on ion.cesium.com |
| « Limite atteinte » (limit reached, Google view) | Monthly limit you set | Change it in the settings, or work in the workshop |
| Google’s city goes blank | Opening older than three hours | Go back to the workshop and open the view again |

### Assistant and documents {#help-assistant}

| Message or sign | Cause | What to do |
|---|---|---|
| « Ollama ne répond pas » (Ollama does not answer) | Not installed or not started | Start Ollama |
| « Ollama marche, sans aucun modèle installé. » (no model installed) | No model | Install a model that handles tools |
| The model « ne voit aucune donnée » (sees no data) | It does not use tools | Choose another model |
| « Limite de jetons de cette conversation atteinte » (token limit reached) | Limit in the settings | New conversation, or a higher limit |
| Text withdrawn from an answer | A sentence on a rule or figure without source | Read the extract shown |
| « Fenêtre bloquée » (window blocked) on export | The browser blocks windows | Allow them for Polis |
| « Mise en page impossible » (layout impossible) | A part of the file failed | Start again; retry the maps |

## The keyboard {#help-keys}

| Keys | Action |
|---|---|
| `F1` | Open or close the guide |
| `Ctrl + K` | Search an address |
| `Ctrl + J` | Open the assistant |
| `Ctrl + S` | Save the project |
| `Ctrl + O` | Open a `.polis` file |
| `Alt + 1 to 5` | Go to a step |
| `F6`, `Shift + F6` | Next or previous area of the screen |
| `Alt + T` | Go to the tools of the step |
| Left and right arrows | Go from one tool to the next |
| `Esc` | Cancel what is in progress |

In [the workshop](#volume-draw):

| Keys | Action |
|---|---|
| `P`, `R`, `L`, `M`, `C`, `D`, `A` | Push-pull, rectangle, polygon, move, split, measure, plant |
| `E` | One storey only |
| `O` | « Modifier » (modify) commands |
| `Ctrl + Z`, `Ctrl + Y` | Undo, redo |
| `Ctrl + D` | Duplicate |
| `Ctrl + A` | Select all |
| `Ctrl + G`, `Ctrl + Shift + G` | Group, ungroup |
| `Page Up`, `Page Down` | One storey more or less |
| `Delete` | Remove what is picked |
| Digits, then `Enter` | Type a measure |

For the keys of « Forme » (shape), see [« Editing the shape »](#volume-shape), or press `?` in that mode. All the lists are also in « Aide » (help), « Raccourcis du clavier » (keyboard shortcuts).

## Your data {#help-privacy}

| What | Where |
|---|---|
| Brief, drawing, analysis file, confirmed rules | In the browser of this computer |
| Projects, versions, model files | In the computer’s library, when Polis has one |
| Kept conversations | In the library, not in `.polis` files |
| Keys (Cesium, assistant) | Encrypted by Windows for your account; elsewhere, in memory only |
| 3D scan | Never copied: only name, placement and crops |

« Fichier », « Mes données… » (my data), in the installed app, shows the folders. Confirmed rules stay in the browser: neither versions, backups nor `.polis` files carry them. Everyone who uses this computer sees the projects.

What leaves the computer: requests to the data services (the parcel and area), the address search, the Cesium key to Cesium when you open the realistic view, and what you send to the assistant according to [the route chosen](#write-providers).

To back up: « Sauvegarder sur un autre disque » (back up to another disk) in « Projets ». The daily copy stays on the same computer and does not protect against a disk failure. Erasing a first name does not change the work.

## Glossary {#help-glossary}

| French term | Meaning | English equivalent |
|---|---|---|
| PLU | The town’s planning document | Local urban plan |
| Règlement | The written rules of the PLU | Written regulations |
| Zonage | Division of the territory into zones | Zoning |
| Destination | Use of a building in the sense of the rules | Permitted use |
| Emprise au sol | Area covered by buildings, as the document defines it | Building footprint |
| Surface de plancher | Floor area as the regulations count it | Regulatory gross floor area |
| Surface utile | Area actually used | Usable area |
| Gabarit | Maximum shape of a building | Building envelope |
| Filet | Line on the plan that fixes a façade or a height | Plan line rule |
| Égout | Bottom of the roof, top of the walls | Eaves |
| Faîtage | Top of the roof | Ridge |
| Recul, retrait | Distance to a boundary | Setback |
| Parcelle | Plot in the cadastre | Land parcel |
| Cadastre | Official parcel plan, indicative | Land registry map |
| ABF | Architecte des Bâtiments de France | State heritage architect |
| Servitude | Constraint attached to land | Easement |
| RNU | National rules, where there is no local PLU | National planning rules |
| Plan masse | View from above of the project and its surroundings | Site plan |
| Coupe | View of a vertical slice | Section |
| Terrassement | Working the earth to set the building | Earthworks |
| Déblai, remblai | Earth dug, earth brought in | Cut, fill |
| Talus | Slope of earth between two levels | Bank |
| Palier | Flat part between two banks | Step in a bank |
| Mur de soutènement | Wall that holds back earth | Retaining wall |
| Plateforme | Flat ground a volume stands on | Platform |
| ±0,00 | Level the project’s heights start from | Project datum |
| NGF | Official altitude reference | French levelling datum |
| GPU | Géoportail de l’urbanisme | National planning portal |
| IGN | National geographic and forest information institute | National mapping agency |

These words have a precise meaning in each document: the written definition in the PLU comes before this table.

## What Polis does not do {#help-limits}

- Polis does not give legal advice and does not say that a project complies.
- Polis does not calculate buildable capacity and gives no verdict on a project.
- Polis does not replace a surveyor, nor a soil, wind, acoustic or regulatory sunlight study.
- Polis does not draw in your place and retains no rule without you.
- Polis does not guarantee the data of the services it queries; « non récupéré » remains possible.
- Polis does not measure in the Google view or in a scan.
- Polis is not for commercial use: it is a teaching tool.
- Polis does not work fully without internet.

If in doubt, ask your teacher, then the town hall.
