# Shared research database: plan

Status: **proposal, nothing built.** 27 December 2026. For the lab: about 3 people, private network only.

## 1. Goal
Look something up once, reuse it in every project and on every computer. Fewer calls to public services, faster analyses, and a lab library that grows with each site.

## 2. Where we are (measured today)

Opening a parcel in Paris, map tiles not counted:

| Case | Data requests | Downloaded |
|---|---|---|
| First parcel, empty computer | 43 | 11.0 MB, of which 10.4 MB is Météo-France |
| Another parcel on the same street, same computer | 36 | 2.1 MB |
| First parcel again, same computer | 2 (the risk services, closed today) | 0 |

- **The same parcel on the same computer is already covered.** The two losses are between computers, and between neighbouring parcels.
- Answers live in each browser (about 5 MB at most, and dropped when a drawing needs the room). PLU texts and readings live in another browser store. Nothing is shared.
- Three people opening the same parcel today: 129 requests, 33 MB. With a shared store: 43 requests, 11 MB, **two thirds less**.
- For neighbours, most of the 36 requests ask the city the same questions again, one parcel at a time (20 go to Paris open data). Asking once per map square would save more than sharing alone.

## 3. Decision
**One SQLite file on the lab's server PC, written only by the Polis server already used for sharing.** Without a server, each Polis keeps the same database on its own computer.

| Option | Verdict |
|---|---|
| **SQLite inside the Polis server** | **Chosen.** Nothing to install or administer, one file to back up, ample for a small team |
| PostgreSQL + PostGIS | Better above roughly 20 people or for heavy map queries. Needs an administrator. The tables below can move there later |
| Cloud database | No: accounts, cost, and student work leaving the lab |
| SQLite file on a shared network folder | **Never**: two computers writing to it can corrupt it |

## 4. What goes in

| Library | Content | Shared how |
|---|---|---|
| **Sources** | Official answers exactly as received: address, date, licence, fingerprint | Automatically |
| **PLU** | Règlement PDF and text per document, zone chapters, the extracts Polis reads | Automatically |
| **Research** | Notes, photos, links and observations placed on a parcel, street or district, with author and date | When the author chooses « Partager » |
| **Projects** | Parcel, brief, drawing, cut, with earlier versions | With the team |
| **Meter** | Calls made and calls avoided, per service and day | Visible to all |

**Never stored:** Cesium keys, chat conversations, and Google's 3D tiles or anything derived from them (their terms forbid it). The database therefore does not reduce Cesium openings; the monthly counter and the radius setting do.

## 5. Rules that protect the work

1. **Only the server fetches.** Browsers ask the server; it calls the official service, from a fixed list, and stores the reply. A student's computer cannot put a false "official" answer in the library.
2. **PLU trust is unchanged.** Texts and extracts are shared; **decisions are not**. Polis may show "retained by Ana on 12 January, art. 10", but each project confirms its own rules. One person's mistake must not become everyone's rule.
3. **A failure is never stored as an answer.** "Not retrieved" stays different from "nothing here".
4. **Every figure keeps its date.** Each project records which version of each source it used, so a board can be explained months later even if the data has changed. An update is offered, never applied silently.
5. **Old data is labelled.** If a service is closed, Polis may show the last good answer, with its date.
6. **One request at a time for the same thing.** Three people opening the same parcel together cause one call.

## 6. How long answers stay valid

| Source | Look again after | Kept by |
|---|---|---|
| Address, cadastre | 30 days | parcel |
| Zoning, prescriptions, servitudes | 1 day, as now | parcel |
| Règlement PDF and text | Never: a revision has a new document number | document |
| Paris PLU plan, trees, noise, ground risks | 30 days | map square |
| Relief, measured roofs | 1 year | map square |
| Climate stations | 30 days | département |
| Risks (Géorisques) | 30 days | commune |
| Stops and lines | 7 days | map square |
| Air quality | 3 days, as now | point |

These are starting values. The user can always ask for a refresh. Expired answers still used by a project are kept.

## 7. Structure

```
source_answer   key, service, url, fetched_at, expires_at, licence, sha256, body (compressed; large files beside the database)
answer_area     source_answer → map square, for "what do we know here?"
plu_document    gpu_doc_id, partition, approved, sha256, text
plu_zone        gpu_doc_id + zone, reader_version, extracts
note            id, place, text, author, created_at, licence of attachments, shared
project         id, name, parcel, team, updated_at, version
project_version project, version, author, content (.polis format)
project_source  project → source_answer used
call_log        day, service, calls, avoided, bytes, failures
```

- `.polis` files stay the exchange format: the database must never be the only way to get one's work out.
- **Two people on one project:** one edits, the others read. If two versions meet, both are kept and the user chooses.
- **People:** the class code opens the library; a name is asked once, for authorship. This is not proof of identity. Teacher access and deletion rights come with step 4.

## 8. Steps
Each step is useful alone and can be the last.

### Step 1. Meter and shared sources (medium)
Server-side store for the services Polis already calls, plus a small "calls made / avoided" panel.
- **Accept when:** a parcel opened on a second computer causes **0** new calls to services that answered the first time; three simultaneous openings cause one; an unplugged service never leaves a false "nothing here"; Polis works as today without a server.

### Step 2. Ask by map square (medium)
Paris plan, trees, noise, stops and risks asked once per square instead of once per parcel.
- **Accept when:** a second parcel on the same street makes **12 requests or fewer** instead of 36, and the dossier of 10 test parcels is identical to today's.

### Step 3. PLU library (small)
Règlements and extracts shared; existing browser libraries can be imported.
- **Accept when:** a zone read on one computer opens on another without download, and no rule arrives already confirmed.

### Step 4. Projects and research notes (large)
Save to the lab, project list, versions, notes on the map, « ce que nous savons déjà ici » in the site analysis.
- **Accept when:** a project closed on one computer reopens on another; two conflicting versions are both recoverable; a deleted project can be restored for 30 days.

### Step 5. Prepare a study area (small)
The teacher draws a district before the course; the server collects its data gently, within each service's limits.
- **Accept when:** a class can analyse any parcel of the district with the internet cut, map background and Google view excepted.

## 9. Running it
- **Backup:** automatic every night with SQLite's own backup, 14 copies kept, plus one weekly copy on another disk. A restore is tested in step 1; an untested backup does not count.
- **Size:** to be measured in step 1. Limit 20 GB by default; the oldest answers that no project uses go first. Research and projects are never deleted automatically.
- **Security:** private network and class code, as today. Traffic is not encrypted (http): fine for open data and coursework, not for confidential projects.
- **Personal data:** names and notes are personal data. Keep to first names, agree on a deletion date (end of the school year?), and ask the school's data protection contact before step 4.

## 10. Risks

| Risk | Answer |
|---|---|
| Out-of-date rule used in a project | Document number checked daily; revision announced; date on every figure |
| Server PC off | Each Polis keeps working with its own store, and sends shared work when the server returns |
| Licences of open databases (ODbL: OpenStreetMap, City of Paris) | Fine to our knowledge for use inside the lab with credits. Publishing the database itself would need a check |
| A service limits or changes its access | Meter shows it; one place to fix |
| SQLite not usable inside the packaged Windows app | Works with the Node used for development (checked: SQLite 3.53, map index and backup included). **Not yet checked in the packaged app**: first task of step 1 |

## 11. To decide
1. **Which PC is the server,** and can it stay on with a fixed address?
2. **Research notes:** private until shared (recommended), or shared by default?
3. **How long to keep student projects** after the course?

**Recommendation:** build steps 1 to 3 first. They bring most of the saving, hold no personal data, and change nothing in how people work. Start step 4 after the sharing test.
