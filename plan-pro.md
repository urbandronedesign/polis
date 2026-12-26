# Polis: plan to make it a professional tool

*26 December 2026. Written from the position of a senior architect. Based on the code at commit `8991b5b` and on the official règlements of Lyon, Nantes, Bayonne, Angers and Annecy. Other sessions are changing data retrieval and rule extraction today, so some defects below may already be fixed.*

## 1. Verdict

**Go**, as an assistant that finds, quotes and organises the PLU rules of a parcel for an architect to check.

**No-go today** as a tool that states capacity or prints GO / NO-GO. Its rule model cannot hold the rules that decide capacity, and several defects turn a missing or misread rule into a confident answer. Do not send a Polis capacity figure to a client yet.

The foundation is right: a quote or "not determined", human confirmation, official sources. The financial engine is well ahead of the PLU reading that feeds it. Reverse that.

**Top five priorities**

1. **Stop the false answers.** Fix the defects in section 3 and hide the capacity and GO verdicts until they pass.
2. **Always reach the right text.** The right document, version, zone chapter, general provisions and plans, or a clear "I could not find it".
3. **Replace "12 keys, one value each"** with rules that carry conditions, formulas, exceptions and links to the plans.
4. **Build a reference set** of real parcels with answers checked by hand, starting now. Nothing is "pro" without it.
5. **Calculate capacity from the parcel's shape**, and only when every rule that decides it is settled.

## 2. What an architect needs, and when

| Moment | Question | What Polis should deliver |
|---|---|---|
| First call, before any fee | Is this parcel worth studying? | Zone, document and date, major blockers (PPRI, ABF, EBC, emplacement réservé), what is missing |
| Before an offer or promesse | What can be built, and what could sink it? | Sourced rule sheet, capacity as a **range** with its assumptions, questions for the service instructeur |
| Start of ESQ | What are my design limits? | Setbacks, height envelope, stationnement, pleine terre, with article and page |
| Before filing the PC | Has anything changed? | Comparison with the version in force, and a list of rules to recheck |

A **certificat d'urbanisme** is the real safeguard at the offer stage: it freezes the applicable rules for 18 months, except those protecting safety and public health ([ANIL](https://www.anil.org/jurisprudences-certificat-urbanisme-negatif/), [Actu-Juridique](https://www.actu-juridique.fr/urbanisme-construction/le-certificat-durbanisme-gagne-t-il-a-etre-qualifie-de-createur-de-droits/)) [S]. Polis should prepare that request, not replace it.

**What I would refuse to sign**

- A value without its article, page, document version and scope ("which secteur, which bande?").
- A height without its reference points: from which ground, and up to égout, acrotère or faîtage.
- A capacity figure that ignores setbacks, or does not list the rules it left out.
- "No servitude" when the truth is "the service did not answer".
- A GO verdict based on default prices.

## 3. Where the app stands

### Defects that can mislead you today

| What happens | Consequence |
|---|---|
| The check confirms that the quote exists in the text, but not that the value comes from that quote | A wrong number can appear beside a genuine quote |
| Text values are reduced to their first number. I ran that conversion: "L = H/2 minimum 3 m" gives **2**, "R+3" gives **3** levels instead of 4, "1 place pour 60 m²" gives **1** | Wrong setbacks, storeys and parking |
| The first quoted value found is kept and later ones are dropped | An annexe height can replace the main height; conflicts stay hidden |
| Setbacks are ignored by the app's capacity check. If you confirm one, the exported file makes the financial engine **crash** (tested) | Capacity is overstated on narrow plots, and the best-documented cases cannot be run |
| In the Python engine, unknown pleine terre counts as **0 %**, and unknown emprise as the **whole plot** | Breaks your own rule: missing must never become permissive |
| Permitted uses are compared with internal English codes, so "habitation" never matches | False "Destination non autorisée" alert, and the engine rejects the file (tested) |
| Failed or skipped passages, prescriptions and servitudes are reported as nothing found | Silence reads as "no constraint" |
| Zone, prescriptions and SUP are queried at one point, not over the parcel | Split zones and partial servitudes are missed |
| Default prices (€4,500/m² sale, €1,800/m² works) go into the export | A GO that means nothing. The taxe d'aménagement default, €930, is also out of date: [€892 in 2026](https://www.service-public.gouv.fr/particuliers/actualites/A15416) outside Île-de-France |

*Example (invented plot): 15 × 40 m, CES 0.6, height 12 m, retrait L = H/2 on both sides. Polis computes 360 m² × 4 levels = 1,440 m². In reality, 6 m on each side leaves a strip 3 m wide.*

### Can 12 keys hold a real règlement? No.

These rules come from the official texts retrieved today:

| Town | Real rule | Why one value fails |
|---|---|---|
| **Lyon URm1** | Façade height: "hauteur graphique" in URm1, 22 / 19 / 16 / 13 m in URm1a to d; lower in the bande secondaire. For one building layout: R ≥ Hf/2, min 4 m, with a 12 m ceiling | Secteur, bande, plan, formula with floor and ceiling |
| **Nantes UM** | One case: 9 m (R+1+couronnement) in the 17 m bande principale, 6.50 m behind it; elsewhere, limits depend on street width | Bande, street width |
| **Bayonne UB** | CES 0.4 except UBc, UBe, UBg. Façade 11.30 / 14 / 12.80 / 18 m by secteur, plus a street gabarit **and** a roof limit. Distance ≥ H − 3 m | Three height rules apply together |
| **Angers UA** | Emprise: "Article non réglementé". Heights: "plan des hauteurs" | "Not regulated" and "see the plan" are answers, not failures |

**What matters most for capacity, in order**

1. **Hauteur**: reference points, bande, secteur, gabarit, plan des hauteurs, attique or couronnement.
2. **Implantation**: retraits as formulas, right to build on the limit, bande de constructibilité, distance between buildings.
3. **Prescriptions and SUP**: PPRI, ABF, EBC, emplacements réservés, marges de recul. Rarely relevant, but decisive when they are.
4. **Emprise and pleine terre / CBS together.** Often one sets the footprint and the other the basement.
5. **Stationnement** by use. This often decides whether the project is viable.
6. **OAP.** The project must be *compatible* with them, and must *conform* to the règlement ([legal guide](https://www.club-plui.logement.gouv.fr/IMG/pdf/guide_juridique_orientations_amenagement_et_programmation_plu_-_nov_2019.pdf)) [S].
7. **Destinations, sous-destinations and mixité sociale.**

Aspect extérieur matters for design but hardly for capacity. Quote it; do not model it.

**Other points the model must respect**

- **Old and new formats.** Since the 2016 reform the numbering is a recommendation and every article is optional; graphic rules can replace or complete written ones ([ministry guide](https://www.haute-saone.gouv.fr/index.php/contenu/telechargement/19424/144425/file/guide_modernisation_du_contenu_du_PLU.pdf)). Search by subject, never by "article 10".
- **National law can override the PLU.** The 26 November 2025 law widened the reduced-parking perimeter around stations from 500 to 800 m, with a cap of 0.5 place per logement ([Banque des Territoires](https://www.banquedesterritoires.fr/decryptage-de-la-loi-de-simplification-du-droit-de-lurbanisme-et-du-logement-du-27-novembre-2025)). Polis only searches for stops within 500 m. The exact conditions must be read on Légifrance.
- **RNU is not an absence of rules.** Building is in principle limited to the parties urbanisées ([collectivites-locales.gouv.fr](https://www.collectivites-locales.gouv.fr/competences/les-regles-generales-durbanisme)) [S], and national distance rules apply (R.111-16 to R.111-18). Polis currently stops at "no PLU rules to extract".

### The rule model to build

Each rule should hold:

- **Subject and scope**: zone, secteur, bande, destination, type of street or plot.
- **Value or formula**, with minimum, maximum, unit and reference points.
- **Exceptions**, and how it combines with others: adds to, replaces, or most restrictive wins.
- **Source**: règlement de zone, dispositions générales, plan, OAP, SUP or national law; with quote, article, page and version.
- **One of five states**: *determined · not regulated (quoted) · see plan · depends on a fact to supply · not determined*. Only the first two can feed a calculation, and only once you have confirmed them.

Separate two confirmations: **"this is what the règlement says"** (once per zone) and **"this is what applies to my parcel"** (every time). Today, confirming a zone's rule reuses it on every parcel of that zone.

## 4. Roadmap

Sizes are relative. Each phase starts only when the previous one passes.

### Phase 0: Make it safe (S)
**Outcome:** Polis may be incomplete, but it no longer misleads.
- Fix the defects in section 3. Hide capacity, brief "fit" and GO / NO-GO.
- **Accept when:** every example in the defects table gives the right value or "not determined"; with the network cut, each section says "not retrieved", never "none".

### Phase 1: The right text, every time (M)
**Outcome:** for a parcel, the zone chapter, dispositions générales, lexique, relevant plans, OAP and SUP, each with version and page.
- Query the whole parcel. Work page by page. Never fall back silently to the table of contents.
- If the official file is only a pointer, as in Annecy, say so and ask for the document.
- **Accept when:** on 20 real parcels, the zone, document and date match the Géoportail de l'urbanisme (GPU) on all 20, the correct chapter opens on at least 19, and the last one is declared as a failure.
- **Depends on:** the GPU, whose archive download returned an error today. Manual PDF import must always work.

### Phase 2: Understand the rules (L), the heart of the project
**Outcome:** a rule sheet you can use in a meeting, with the capacity subjects from section 3.
- Order: hauteur, implantation, emprise, pleine terre / CBS, stationnement, destinations. Finish one before starting the next.
- Code locates the articles; AI only proposes a reading; you confirm beside the original page. You must be able to **correct** a value, which the screen does not allow today.
- Plans: show the plan and ask you to read the value. Do not automate this yet.
- **Accept when:** the thresholds in section 5 are met, and Lyon, Nantes, Bayonne and Angers are represented without losing a condition from the table above.
- **Depends on:** phase 1, the reference set, and the AI decision in section 6.

### Phase 3: Honest capacity (M)
**Outcome:** a low / high range with the limiting rule named.
- Use the parcel's shape, street sides, setbacks, bandes, levels, pleine terre and stationnement. Simple 2D areas per level; no 3D studio.
- If a decisive rule is open, show no total and say which rule is missing.
- **Accept when:** on 10 plots you have already studied, your own SdP falls inside the range on at least 9, any gap is explained, and the range is narrow enough to be useful (suggested: ±15 %).

### Phase 4: The studio's deliverable (S to M)
**Outcome:** a 2 to 4 page note with your studio's header.
- Lead with blockers, rule table, capacity, reservations and questions to the mairie; quotes in an annex. Add a draft CU request and a pre-PC version check.
- Reopen the financial engine only here, with your own prices.
- **Accept when:** you would send it after editing only your commentary, on three live projects, and it takes clearly less time than by hand.

### Cut or postpone

| Cut | Postpone |
|---|---|
| AI-written brief commentary; climate and air quality in the main note | DVF prices, investment returns, sensitivity |
| Any return to a 3D platform | Automatic reading of plans; shared studio database; whole-commune processing |
| "Agent" features that do not improve PLU reading | Selling Polis to other studios |

**Watch:** a national standard for machine-readable règlements ([CNIG SRU](https://cnig.gouv.fr/IMG/pdf/260303_standard_cnig_sru_niveau1_v2023_rev2026-03.pdf)) is being drafted, with no regulatory status yet [S]. Align rule names with it where that costs nothing.

**Buy or build?** Commercial tools now claim much of this. Fonciable advertises rules, buildable volume and bilan [from €199 a month](https://lespepitestech.com/startup-de-la-french-tech/fonciable); I have not tested it. Before phase 3, run one such tool on your reference set. If it beats Polis on wrong answers, buy it for capacity and keep Polis for sourced reading.

## 5. Proving quality

**Reference set.** 20 parcels across at least 10 documents and about 15 rule checks each, so about 300 answers:
- Lyon, Nantes, Bayonne, Angers and Annecy, then towns where you have obtained a PC.
- Include an old 14-article PLU, a recent PLUi, an RNU commune, an ABF sector, a PPRI, an OAP, a parcel across two zones, and a scanned PDF.
- An architect writes the answers **before** seeing Polis's. A second person checks the capacity rules. Keep 5 parcels aside, never used for tuning.

**Four possible results, not equal**

| Result | Weight |
|---|---|
| Correct, with the right scope and quote | Success |
| "Not determined", with the right passage shown | Acceptable |
| "Not determined", with nothing useful shown | Weak |
| **Wrong presented as right**: value, secteur, missed exception or old version | **Serious failure** |

**Go / no-go for relying on the rule sheet** (my proposed thresholds, measured *before* you correct anything)

| Measure | Go | Stop and fix |
|---|---|---|
| Wrong presented as right, capacity rules | 0 | 1 or more |
| Wrong presented as right, all rules | at most 1 % | above 1 % |
| Correct passage shown | at least 95 % | below 90 % |
| Capacity rules correctly determined | at least 60 % | below 40 % |

Between the two columns, keep improving and do not move to the next phase. Zero errors in 300 checks still allows a true error rate of about 1 %, so your confirmation remains necessary. Rerun the set after every change to the AI or the extraction.

**Project stop rule:** if phase 2 cannot reach "Go" after two serious attempts, stop automated interpretation. Keep Polis as a PLU finder and note builder; that is still useful.

## 6. Local AI on this machine: not viable for interpretation

The machine has 16 GB of memory, no NVIDIA card detected, and two small models. With its present settings Polis reads about 10,000 characters at a time, so Bayonne's UB chapter becomes about 15 fragments and a rule is often separated from its exception. Better article search will help, but I would not trust `gemma3:4b` to interpret conditions.

| Option | For | Against |
|---|---|---|
| **A. No AI**: code finds the articles, you enter the values | Works now, private, safest | More reading for you |
| **B. Hosted AI, public PLU text only** | Strongest reading, no purchase, quick to test | Changes your "local only" rule; cost per use; contract to check |
| **C. A workstation with a graphics card** | Private, works offline | Purchase and upkeep; quality still to be proven. Guides suggest [about 10 GB of graphics memory for a 12B model, 18 to 20 GB for 27B](https://docs.clore.ai/guides/language-models/gemma3) [S], plus room for long texts |
| **D. Stay with the present small models** | Free | **No-go** for interpretation |

**Recommendation:** build on A, and test B on the reference set. Send only the règlement extract: no address, client, brief or project name. Buy C only if you refuse B, and only after testing the exact model on a rented or borrowed machine.

## 7. Risks

| Risk | Position to take |
|---|---|
| **Liability** | A disclaimer does not remove your devoir de conseil. The Ordre states that using AI ["n'emporte pas transfert de responsabilité"](https://www.architectes.org/sites/cnoa/files/2026-07/CNOA%20-%20Rapport%20IA%20-%20mai%202026.pdf). The architect reads, corrects and signs. |
| **Insurance** | I found no MAF position on AI-assisted feasibility studies. Ask your insurer in writing whether paid or free studies are covered and must be declared. |
| **PLU revisions** | Nantes' text is dated 6 February 2026, and Annecy's PLUi took effect on 12 March 2026. Print version and check date on every note; recheck before the promesse and before the PC. |
| **GPU gaps** | Publication there has been [a condition of enforceability since January 2023](https://www.ecologie.gouv.fr/politiques-publiques/geoportail-lurbanisme-mode-demploi), but the same page says it is filled progressively and lacks some risk plans. Check with the mairie or DDT(M). |
| **Data licences** | Reuse terms for GPU documents not confirmed. Internal use looks low-risk; check before selling or redistributing. OSM data requires attribution. |
| **Confidentiality** | The Ordre asks architects to protect professional secrecy when using AI. Keep briefs, prices and client names local. The code repository is public: never store projects, briefs or your confirmed rule base in it. |
| **Over-trust** | The more polished the note, the less it is checked. Show open points first, and never offer "confirm all". |

## 8. Decisions for you

1. **Hide capacity and GO / NO-GO until phase 3?** I recommend yes, now.
2. **Allow public PLU text to go to a hosted AI?** I recommend a test, with the strict limits in section 6. If no, choose between manual entry and a workstation.
3. **Who writes and checks the reference answers?** This needs an architect's time and cannot be delegated to the AI. Without it, stop at phase 1.
4. **Which territory and project type first?** I recommend collective housing in the 5 to 10 communes where you really work, not all of France.
5. **Internal tool or product?** I recommend internal only. Selling changes the insurance, licence and support obligations.

Also write to your insurer now; the answer may shape the note in phase 4.

## 9. What remains unverified

- **[S]** marks sources seen only as search extracts, not read in full.
- Légifrance could not be opened. Read the current text of L.151-35, L.151-36, L.152-1, L.152-6, L.410-1 and R.111-16 to R.111-18 before coding any national rule. My sources disagree on the numbering of the RNU distance rules.
- GPU reuse terms, MAF cover, and competitors' real accuracy.
- The règlement examples come from automatic text extraction. They illustrate the structure of the rules; check them against the PDF before using them on a project. In Bayonne's text the "≥" sign disappears, which is itself a reason to show the original page beside every rule.
