# Projects, files and data: plan

27 December 2026. For the school: students in Paris and Nantes, one touch table, up to 3 PCs on one shared Polis. **Steps 1 and 2a are built** (section 11).

This plan **replaces sections 3, 4, 7, 8 and 9** of [the shared database plan](archive/shared-database-plan.md). Its sections 2, 5 and 6 still hold, except where section 6 below says otherwise.

## 1. Decisions

1. **The library lives in files, kept by the local Polis server.** The browser keeps only the work in progress.
2. **Two stores, because they do not have the same value.** `library` holds people's work: backed up, never emptied without a person. `sources` holds official answers: they can be fetched again, so they have a size limit and expire.
3. **Projects first, saved API calls second.** Lost work cannot be fetched again.
4. **A `.polis` file can carry its files.** Today it leaves imported models out without a word.
5. **Sharing a library with the lab comes last,** and never opens the library of the person who shares.

## 2. What was wrong (read in the code)

| Finding | State |
|---|---|
| Work was filed by parcel: two students on one parcel, same PC, and the second replaced the first | Fixed (2a) with a library. Without one, or with a closed one, the question was not asked: fixed after the second review |
| A PLU rule confirmed by one student was confirmed for the next one on that parcel | Same. It also passed through one exercise file opened by two students, and through a project in the trash: fixed |
| Imported models were not in the `.polis` file, and nothing said so | Fixed (1) |
| A scan is never kept, only its name and fingerprint | Step 2b |

## 3. Where things live

```
%LOCALAPPDATA%\Polis\       Mac: ~/Library/Application Support/Polis   Linux: ~/.local/share/Polis
  library\          library.sqlite   assets\ab\abcd…   incoming\   polis-library.json
  library-copies\   the list of each day, outside the library: deleting one folder leaves the other
  library-dev\      the same, for a development server
  library-lab\      the same, for shared work (step 5)
  sources\          sources.sqlite   large answers beside it (step 4)
```

**Not `%APPDATA%`:** a school account can carry that folder from PC to PC at each login.

**A library on a network drive is refused**, with a sentence: SQLite files get damaged there. If the list is gone but the copies or files are there, Polis refuses to open rather than show an empty library. Each browser also remembers the number of its library, and says when it changes or disappears.

**Why files and SQLite, not the browser.** Browser storage belongs to one browser and one address, and cannot be backed up by copying a folder. `node:sqlite` needs no new dependency. It works in the Electron version Polis ships (45.8.2). Node calls it a "release candidate", so one file uses it (`server/library/library.ts`).

**Why files stay outside the database.** Named by their SHA-256, they are stored once, cannot change unseen, and a backup copies only the new ones.

| Version | Library |
|---|---|
| Desktop app, `npm start` | The same folder. Tests must set `POLIS_DATA_DIR` |
| `npm run dev` | Its own, `library-dev` |
| Lab PCs, today | None: work stays in each browser and in `.polis` files. The server refuses `/api/library` |
| Lab PCs, step 5 | `library-lab` on the server PC, with the class code and a first name |

## 4. Files (assets)

Kinds: **model, scan, picture, document**. A règlement is not an asset (section 7).

| Recorded | Rule |
|---|---|
| Name, kind, size, SHA-256, date added | By Polis |
| Source, licence, author, date | Typed. Blank shows "non renseigné"; Polis never guesses. Asked again before a board is printed or a project shared |
| Coordinate frame | Lambert-93, Polis's DXF axes, or the file's own; unit; vertical axis. Or "non déterminé" |
| Projects using it | Worked out from the saved versions, so it cannot be wrong |
| Thumbnail | Step 2b. Made by the page, 64 KB at most |

**Position belongs to each project,** not to the file: one model can stand in two projects.

Limits: 1 GB a file. New files are refused when less than 2 GB would stay free.

**Google's tiles are never stored,** nor a model, trace or measure made from them. Polis cannot detect one, so the import screen must say it.

## 5. The `.polis` file, version 2

| Kind | Content | Use |
|---|---|---|
| No imported file | Exactly today's JSON, version 1 | Older Polis still open it |
| Light | JSON, version 2, naming its files by fingerprint | Between PCs that share a library |
| **With its files** (default when saving) | A zip: `project.json` and `assets/<sha256>` | Handing in, moving, archiving |

- Today's files open unchanged. **An older Polis refuses a project with models and says "Ce fichier n'est pas un projet Polis"**. The release notes must say: update every PC before exchanging projects with models.
- **Nothing in the zip is compressed,** so nothing can swell when opened.
- Limits: 2 GB, 200 files, 2 MB of text. Names inside are fingerprints and never become paths. Duplicates, overlaps and anything unexpected are refused. Each file is checked against its fingerprint before use, and the text against its checksum. A file is said to be saved only once Polis has read it again.
- **Optional parts.** The section line, notes taken on site, a synthesis: each is a named part with its own version, size limit, check and files (`src/project/parts.ts`). A part that Polis does not know or cannot read is kept as it came, said, and written back. It never keeps the rest from opening.
- Never inside: keys, conversations, règlement texts, who confirmed a rule, Google data.
- A scan stays a reference until step 2b. A scan in separate files must be exported as one `.sog` to be kept.

## 6. Versions, trash, backup

- **Autosave:** the drawing keeps saving in the browser at once. The library receives a version every 2 minutes of work, when changing project or parcel, and when closing. Nothing is written when nothing changed.
- **Kept:** the last 20 automatic versions, then one an hour for a day, then one a day for 30 days; and every version saved by hand.
- **Two people, one project:** the second save never replaces the first. It becomes a version beside it, and a person chooses. While the same person goes on, their next automatic version takes the place of their previous one beside. Each version has a random mark, because numbers are used again after a restore.
- **Going back** saves the old version again as the newest. Nothing disappears.
- **Trash:** a project put there is closed on the screen. It is emptied after 90 days (a semester), counted from the later of its trash date and its last save. One project can be deleted at once, after a slide and a question. A file that a project uses cannot go there. A file that any kept version names is never deleted.
- **Daily copy:** the list of projects is copied in one step and checked each day on the PC (14 kept). It protects from a mistake or a damaged list, not from a broken disk. A damaged list never replaces a good copy. Polis advises a restore only when SQLite says the list is damaged; other errors are tried again within the hour. Every file is read again once a month.
- **Restore:** a button in « Projets », which works even when the library cannot open. The current list is set aside and can come back the same way. Work on screen is saved again after it.
- **Backup on another disk:** a button in « Projets » copies every project and its files into a folder chosen in the window of Windows. Files already there are not copied again. It refuses a folder that holds another library's backup, and warns when the folder is on the same disk. The confirmations of rules are not in it. **Taking a backup back** puts it in place of the library; the list before is set aside. The library then has a new identity, so that two PCs never write over each other's backup. Only the installed application can ask for a folder. (Buttons and return: not tested yet.)
- **A model the library refuses,** or a full disk: the work is set aside whole in the browser, it is said, and the person can go on.
- **When the library does not open:** the browser keeps the drawing, Polis says so, and Ctrl+S gives a `.polis` file.
- **Sources:** 2 GB by default (the earlier plan said 20). Oldest first; answers used by a project are kept. Work is never deleted to make room.

## 7. PLU trust

1. **Only the server writes in `sources`.** The règlement PDF is kept with its GPU document number, address, date and fingerprint. If the same number gives another file, Polis warns and does not replace it silently.
2. **What is shared is the PDF, not the text read from it.** Today each browser extracts the text, and a browser cannot vouch for it. Each page extracts again from the shared PDF, until the server does it itself. This corrects the earlier plan, which shared texts and readings.
3. **A confirmation is never handed on without someone choosing in this window.** Projects are stored in the `.polis` format, which has no place for it; the PLU knowledge export leaves it out too. Confirmations stay in the browser where they were made, **under the project they were made in**. A file always becomes a new project, with none. Until someone chooses « Continuer » or « Commencer le vôtre », Polis shows, saves and signs nothing of the work it found.
   Limit: « Continuer » gives the confirmations of that project to whoever touches it, and there are no accounts. At a table left open, « Changer de personne » asks again.
4. **A PDF added by a person stays a document.** It is never read as the règlement.

## 8. Licences and expiry

Each answer keeps its service, address, date and licence. To add to the earlier plan:

| Source | Point |
|---|---|
| Open-Meteo | Free for non-commercial use, education included; CC BY 4.0. Limits apply per internet address: 10,000 calls a day, 5,000 an hour, 600 a minute. **The whole school counts as one,** so a class must share answers |
| City of Paris, OpenStreetMap, some IDFM data (ODbL) | Use with credits. Giving out the database itself may bring duties: check first. So `sources` is never exported |
| IGN, Géorisques, Météo-France, DVF | Licence Ouverte for the data our site plan checked: credit and date |
| Google 3D tiles | Never stored |

A failure is never stored as "nothing here". An expired answer may be shown only with its date.

## 9. Moving existing work

**Nothing is erased from the browser.** A drawing carries no address, so a parcel is moved when it is next opened, not all at once.

1. On opening a parcel, its drawing, brief, street width, typed rules, scan placement and models become "Projet 1", with their confirmations.
2. The project is read back and compared. If anything fails, the browser copy stays in use and Polis says so.
3. The browser keeps the open project only: its **working copy**. Another project replaces it in one step, after it is safe in the library. If that fails, nothing changes.
4. A part that cannot be read is set aside exactly as it is.
5. Without a library (lab), opening a file sets the old work aside whole. « Projets » gives it back.

A parcel is open in one window at a time; the second one is refused, with a sentence.

Work is saved before the workshop closes: when the browser is full, the workshop alone holds the last drawing.

PLU texts are not moved: the official file is fetched again. Each lab PC must save its own work as `.polis`: the server cannot see it.

## 10. Screens

**Projects (built, plain).** A dialog behind « Projets ». Shows: first name, open project, projects of this parcel and of others, versions, trash, work set aside, daily copies. The question « À qui est ce projet ? » comes once in each window, in every state of the library. Also: change person, delete one project for good, erase a first name. The first name is optional; blank means an unnamed person, never the one before. The screen says that everyone on this PC can open every project. To add: town, duplicate.

**Library.** Shows: files by kind, thumbnail, name, size, source and licence or "non renseigné", projects using it. Does: add, correct the details, place in the open project, download, trash. Filters: kind, unused, no licence.

**Upkeep.** Shows: space used by projects, files, sources and trash; free disk space; date of the last backup; calls made and avoided. Does: back up, restore, check, empty the trash, empty the sources, open the folder.

On the table, every target is 44 px and deleting takes a slide and a confirmation. Opening another project empties the assistant's conversation.

## 11. Steps

| Step | Content | Done when |
|---|---|---|
| **1. File with its models** | Save and open `.polis` with models | Built |
| **2a. Projects** | First name, library, autosave, versions, trash, confirmations by project, daily copy, restore | Built. Two students keep separate projects on one parcel |
| **2b. Files** (M) | Library screen, thumbnails, scans kept | A scan opens without being found again |
| **3. Upkeep** (M) | Backup to another disk (written, not tested), space used | A backup is restored on another PC, by someone who did not build it |
| **4. Sources** (M, then M) | Shared answers and call meter; then one request per map square; règlement PDF | A second PC reopening a parcel makes no new call; a neighbour makes 12 or fewer |
| **5. Lab** (L) | `library-lab`, first names, conflicts | Two PCs save the same project and both versions are there |

**Not planned:** folders, tags, live editing by two people, cloud, accounts.
