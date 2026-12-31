# Polis on the multitouch table

27 December 2026, third version, after two specialist reviews. **Level A is built in the app. Level B is only a plan.**

## Avant la séance (one page for the teacher)

**Once, on the day the table is installed**

1. In Polis: **Réglages > Table tactile > tick "Cet écran est une table tactile"**. Always do this on the table. Without it, some screens would let one tap confirm a rule.
2. Try it: touch "Tout effacer" in the Volume step. A card with a slide must open. **If everything disappears at once, the setting is not on. Do not confirm rules on this screen.**
3. Do the seven checks of section 2.

**Before each class**

1. Roll up sleeves, take off bracelets, put cups and paper elsewhere. The screen takes everything near the glass for a finger.
2. Open the parcel, and save the `.polis` file.
3. Put a keyboard within reach for typing. **The keyboard acts at once, without the slide**: keep it on the teacher's side.

**What to tell the students**

- **One person draws at a time.** The other guides. Swap after ten minutes.
- One finger pulls or draws. Two fingers move and zoom.
- To confirm a rule: read the quote, slide the round button slowly to one end, lift, touch "Confirmer".
- **"Une main est posée sur l'écran"**: someone is leaning on the glass. Lift the hand.

**After the class**

Reread the rules marked **"à la table"** with the students. The slide shows that someone meant it, not that they understood it. Save the `.polis` file.

The table: **Speechi, 85 or 86 inches, infrared touch, 10 touches, driven by a separate Windows PC.** Two people work on it, **face to face, on one shared view**. How it will be installed is not decided. Students may confirm a PLU rule, by a slow slide. The trial with two students comes later.

**28 December 2026: the special table layout is gone (user's decision).** The « Table » button keeps the regular interface. It adds larger text and targets, the slow slide for
every pointer, and « Demi-tour », which turns the map or the 3D for the person opposite. In « Études » it turns the whole wall, pictures and words (31 December 2026). The panels are read from one side. A test forbids anything but text sizes in `table.css`.

This plan fits inside [the next plan](../archive/plan-next.md) and [the new layout](workflow-ux.md). It adds no phase.

## 1. Verdict

| Level | Verdict | State |
|---|---|---|
| **A. One person's fingers** | **Go** | Built and tested with simulated fingers. To be tried on the real table |
| **B. Two people at once, one shared view** | **Not yet** | Needs a flat installation, a new prototype for face to face, and the trial of section 8 |
| **B+. Three to six people** | **No** | – |
| **C. Pass a project to another PC** | **Go, with what exists**: save and open the `.polis` file | Works today |
| **C+. Several PCs editing one project live** | **No** | – |

**Until level B exists, one person draws at a time.** The other looks, points and talks. A second finger can no longer spoil the first one's work, but it does nothing useful either.

**First uses on the table:** reading the site, then reviewing with a teacher. Both need only level A.

## 2. One-minute check at the table

| | Do this | You should see | If not |
|---|---|---|---|
| 1 | On the PC: Settings > System > About, line "Pen and touch" | "… 10 touch points" | A smaller number is the real limit. No touch at all: the USB cable is missing or in the wrong socket (look for "Touch") |
| 2 | Open Paint. Both of you put five fingers down and draw | Ten lines, without gaps or jumps | Count the lines. With fewer than 6, level B is not worth building |
| 3 | Rest a sleeve, then a forearm, then a cup on the glass | Marks appear. This is normal for infrared | No mark from a dry sleeve: the screen may be capacitive, a better case. Tell us |
| 4 | Touch the four corners | The mark is under the finger, on the table and not on another screen | Control Panel > Tablet PC Settings > Setup, or make the table the main screen |
| 5 | Read the label on the back | The model, such as "ST-86-UHD-AND-…" | Android menu > Settings > About |
| 6 | Look at the stand | It is made to tilt flat | Ask Speechi before laying it flat (section 3) |
| 7 | Open Polis. Touch any button with a finger | The buttons get larger | The screen presents itself as a mouse. Tick **"Cet écran est une table tactile"** in Réglages |

Then turn off the Windows gestures that use three or four fingers: **Settings > Bluetooth & devices > Touch > Three- and four-finger touch gestures**. Otherwise three fingers from two people may switch or minimise windows. Windows does not let an app block this [1].

## 3. What this table can and cannot do

**It does not know who is touching.** Windows gives each touch a number, a position and sometimes a size, never a person [2]. The number is only valid while the finger is down and can be reused later [3]. Polis can therefore say "from the left palette", never "by Léa".

**It sees everything near the glass.** An infrared frame sends beams just above the surface. A sleeve, a bracelet, a cup or a sheet of paper counts as a touch [4]. A pen is just another touch.

**It can mix fingers up.** With several fingers, some hide others, and false points can appear [5].

**Ten touches is the total for both people.** A resting forearm can use several. The software limit in Chromium, which Polis runs on, is 16, so it is not what limits us [6]. If a screen sends more than it announced, Windows ignores the whole message [2]; a screen should therefore ignore the 11th finger itself.

**Is "10" the right figure?** Not certain. Speechi's listings for 86-inch infrared screens give 20 or 40 touches, and one gives "10 simultaneous writing points" [7]. Ten may be the writing figure, or an older model. Checks 1 and 2 settle it.

**Is it infrared?** You say so, and the plan assumes it. But the one 85-inch page we found in Speechi's shop has "capacitive" in its web address; its infrared screens are listed as 84 or 86 inches. We could not open those pages. Check 3 and the label settle it. The plan works for both.

| Speechi 85/86-inch infrared | Found | Source |
|---|---|---|
| Resolution | 3840 × 2160 | Listing, seen in search results only |
| Precision | Under 1 mm | Speechi comparison sheet, read [8] |
| Weight | About 67 kg | Listing for one 86-inch model, search results only |
| Touch cable | USB, two sockets | Same |
| Smallest object, response time, brightness, glass | **Not found** | Ask Speechi. A comparable LG screen gives 2 mm, 10 ms and 390 nits [9] |

**Lying flat.** Speechi sells a stand that tilts "up to 90°" and turns the screen "into an interactive table top" [10]. So flat use exists in its range, **with that stand**. The page does not say which screen models, for how many hours, or what happens to heat and warranty. Another maker, SMART, warns against leaving one of its screens face up for long.

**Before buying or fixing anything, get Speechi's written answer** (support@speechi.net) to four questions:

1. May this exact model lie flat, face up, and for how many hours a day?
2. What about heat, and is the warranty kept?
3. Which stand, and does it take this weight?
4. How high is it when flat, and is there room for the knees of a seated person or a wheelchair?

**The safest choice is a stand that does both**, flat and upright. Working face to face needs a flat screen. If it ends up tilted or upright, the same single view serves two people standing side by side, and nothing is lost.

**Tables that do recognise people.** DiamondTouch did, through each person's chair [11]; it is an old product. MultiTaction recognises hands, pens and printed markers, not people [12]. There is no reason to buy one for this.

### PC and cables

- **Scaling: set Windows to 150 %.** One Polis pixel is then 0.735 mm. At 300 % the app no longer fits.
- **Graphics.** With one view, ordinary built-in graphics were acceptable in our prototype (section 7). A real site is heavier. If it is slow, Polis should draw the 3D at 2560 × 1440 at most; text stays sharp.
- **USB touch cable: 5 m at most** without an amplifier [13].
- **Picture:** ask for 4K at 60 images a second. We have not verified a maximum HDMI length.

## 4. Sizes and reach

The picture is about **1.88 × 1.06 m**.

| Item | Size on the table |
|---|---|
| Important button | 24 mm high; never under 15 mm |
| Space between buttons | 4 mm |
| Reading text | 9 mm (letters' full height); 7 mm for secondary words |
| Finger movement before a drag starts | 7 mm (10 pixels). A mouse keeps 4 pixels |

Microsoft's minimum is 7.5 mm per target. We go higher because infrared is triggered before the finger lands and people work at arm's length. In Polis, a finger now gets targets of at least 44 pixels, or 32 mm at 150 %.

**Reach.** Half of women reach about 69 cm forward, and one in twenty only 62 cm [14]. Comfortable work is nearer, 40 to 50 cm. Nobody comfortably reaches the far long edge.

- Everything a person needs is within **45 cm of their edge**.
- For a seated person or a wheelchair, tools can come as near as **30 cm**.
- The middle 15 cm hold no button: both people's hands meet there.
- A teacher stands at a short end, or everyone goes to one side.

## 5. The four uses

| Order | Use | What is shown | Needs |
|---|---|---|---|
| **1** | **Read the site** | The map, flat, with its north arrow | Level A |
| **2** | **Review with a teacher** | The same single view. The teacher at a short end, or everyone on one side | Level A |
| **3** | **Compare options** | **One version at a time in the same view.** A button on each side switches, or shows the other version as an outline | "Two variants", phase 3 |
| **4** | **Draw volumes together** | The same single view | Level B |

Comparison comes before drawing together: it is worth more to a class and asks less of the table.

## 6. One view, two people face to face

**There is one view, and never two.** No split screen, not even as an option. Both people see the same thing, at the same moment, and see each other's hands.

In a study of four pairs around a flat 2D map, people overwhelmingly preferred a shared view to separate windows, and standing straight across was very common for joint work [15]. It was a 2D map: it proves nothing for 3D.

### What the view shows

| | |
|---|---|
| **Usual picture** | The flat plan, or the 3D seen from almost straight above, without perspective. A north arrow is always visible |
| **Why** | On a table, people judge a 3D picture less well as its viewpoint moves away from theirs. For several people, a viewpoint above the middle without perspective was found a fair compromise [22] |
| **3D seen at an angle** | It favours one side. A button on each palette, **"Tourner vers l'autre côté"**, turns the whole view by 180° around its centre, so both people see it turn |
| **When it may turn** | Never while someone holds a volume; the button says so. Without animation when Windows asks for less movement |

**One camera, one rule: it does not move while a volume is held.** But a finger that rests without moving for 2 seconds stops blocking the others.

### Reading from both sides

Text seen upside down takes longer to read: 54 % longer for one word, about twice as long for a short phrase, 25 % longer for a number [23]. So:

| What | How |
|---|---|
| **Numbers and short labels** (heights, lengths, volume names) | Repeated on each side, or turned towards the side that touched |
| **Short messages** ("Déjà tenu") | Next to the finger, turned to its side |
| **Rule quotes, sources, answers** | **Always turned to the person reading.** The card opens on the side that asked. "Montrer en face" shows the other person a turned copy, without the slide |
| **Street names on the map** | They stay as they are. The map can be turned by 180° like the 3D |

Cards and palettes have three positions: 0°, 90° and 180°. No free angle. Polis never turns one by itself.

### Drawing without an "up"

"Pull upwards" means opposite things to two people face to face. So, on the table:

- Touching a volume opens a small menu **turned to the side that touched**: **+ étage**, **− étage**, "Annuler", "Supprimer".
- **+ and − étage are the main way to change a height.**
- A round handle could also do it in the view from above: away from the centre of the volume is higher, towards it is lower. In principle this reads the same from both sides. **Nobody has tried it.** If the trial shows doubt, drop it.
- Walls are pushed directly: that already works from any side.

### What stays harder for the person opposite

We should be honest: one view is not equal for two people face to face.

1. In 3D at an angle, one of them sees the building from behind. The turn button shares the problem; it does not remove it.
2. The map's own names are upside down for one person.
3. From above, heights are hard to see. They must be read as numbers.
4. The assistant's bar and the panels are fixed to one side until level B is built.

**If this proves tiring in the trial, both people should stand on the same side.** The same view works without any change.

### Hands on volumes

| Situation | What happens |
|---|---|
| Two people, two volumes | Both move. Each makes its own undo step |
| A second hand on a held volume | It does nothing and shows who is in the way: "Déjà tenu", next to the volume |
| A new volume being pulled out | It is held like any other, from its first moment |
| Two fingers on the view | They zoom and turn only if they land **at almost the same moment** and close together. Distance alone is not enough: the reviewer made one zoom out of two people's fingers |
| Tool, step, parcel or view change while a volume is held | Refused, with the reason |
| Touch lost, or Windows takes the focus away | The volume stays where last seen, as one undo step |
| Same finger found again | Only within 2 cm, and only for that same volume |
| A leap across the table | Ignored on distance alone, even after a pause |

### Undo

**One menu for each volume, opened by the finger that touched it.** It undoes that volume only. One general "Annuler" for the whole table is dangerous: it could undo the other person's work. The menu must also cover "Rétablir", a deleted volume (its menu stays for a moment where it was), and changes that touch several volumes (undone together, and said so).

In one study of large screens, undo by region was tried, and the best-liked version followed the area in view [20]. **"Per volume" is our own step beyond that study.** The trial must check it.

### Confirming a rule, accepting a change

This is built. With a finger, these actions need **a slow slide, then a separate tap**: "Confirmer" and "Retenir" on a PLU rule, "Autoriser" for the assistant, agreeing to send data to the internet, "Tout effacer" and "Repartir d'un rectangle".

1. The first tap opens a card. It changes nothing.
2. The knob starts in the middle and goes to **either end**. It must move for at least 0.6 s, without a leap.
3. "Confirmer" then works for 5 seconds, by a short tap.

**"Sans glisser"** does the same with three separate short taps, for people who cannot slide. **Any other contact on the screen closes the 5 seconds**, whichever way was used: it may be a sleeve, or the other person. A touch lost for a quarter of a second is forgiven.

**Who skips the slide:** the keyboard, always. The mouse, unless the table setting is on. A pen never does, because some frames present fingers as a pen.

"Annuler ce choix", which withdraws a confirmed rule, asks for the same gesture.

A rule confirmed this way is marked **"confirmée à la table, par la classe. À relire avec l'enseignant."** It never carries a name: the table does not know who slid. **The slide proves that someone meant it. It does not prove that they read or understood the quote.** The quote stays visible beside the slide, and one slide confirms one rule.

**No assistant can confirm a rule.** No such tool exists.

### The assistant

Built now:

- Accepting a change needs the slide.
- A proposal expires only when **its own** volume changed, not when another one did.
- A change is refused while someone holds that volume.
- While a finger holds a volume, "Annuler", "Rétablir", "Supprimer" and "Tout effacer" are greyed, and nothing can change that volume or what carries it.

For level B, before any building, a prototype with prepared answers (no model) must show:

| Situation | Question |
|---|---|
| Two questions at once | Is "1 question avant la vôtre" enough? Today the second question is ignored |
| A proposal while the other person draws nearby, then on the same volume | Is the refusal understood? |
| Accepting while a finger rests on the volume | Does anyone get stuck? |
| An answer read from the opposite side | Is "Montrer en face" used? |
| A request from an outside program in the middle of a talk | Does it surprise? Does it move the drawing? It must not |
| **A wrong proposal** | **Do they notice?** |

- Each question shows its **side**, "Demandé côté A". It means a side, never a person.
- The assistant can open another step of Polis without asking (`aller_a`). For two people this moves the picture under their hands. On the table it should become a button to press.
- **Students write down their own idea before asking.** A 2026 study of 24 people suggests that a group may defer to an assistant (summary only read).
- It speaks when asked. No unprompted advice.

### Not worth doing for a school

- Recognising people, by chair, badge or camera.
- Objects on the glass, whole-hand or three-finger gestures.
- Private areas on a table everyone can see. Phones as remote controls.
- An assistant that listens or comments all the time.
- **Cut after the review:** free rotation at any angle, a session record, two views. The `.polis` file already keeps the work.

## 7. What was tested

**No real table and no real people yet.** Real touch events were sent by the browser's test tools.

### Level A, in the app (93 rue Sedaine, 2560 × 1440)

| Tried | Before | Now |
|---|---|---|
| Second finger on another roof while one is pulled | It took over | Ignored; one undo step |
| Rectangle drawn with a finger | The view turned | The view stays still |
| Two-finger zoom on a volume, and on the plan | Nothing | Works; nothing moves |
| A finger still for a second, then a leap of 300 pixels | Followed | Ignored |
| Assistant changes volume 2 while volume 1 is pulled (**mouse too**) | The change was lost | Both are kept |
| Tap, rest, tremble, fast sweep or leap on "Tout effacer", "Retenir", "Autoriser", internet consent | One tap was enough | Nothing happens |
| Slow slide either way, then tap | – | Works |
| A button touched while a palm rests elsewhere | Dead: the browser gives no click | Works, and a greyed button stays greyed |
| "Supprimer" by a second finger while a volume is pulled | It vanished, came back, and the next "Annuler" deleted it | Greyed; one "Annuler" takes back the movement |
| A lower volume raised from the panel while the one above is pulled | The upper one floated or was buried | Refused until the finger lifts |
| 535 random contacts in 130 s on the confirmation card | 2 erasures by "Sans glisser" in 80 s, others by greyed buttons | None |
| Site map: tap, slide, zoom, turn, tremble up to 12 pixels, scroll the list | Not tried | Works |
| Charts and context maps read by a tap | Needed a mouse, or vanished | Works |
| Controls under 44 pixels | 154 of 172 in the workshop | None, apart from a few text links |

Two mouse and keyboard sessions, ours and the reviewer's, gave the same results as before level A, with the table setting off.

### A hand that rests on the glass

**A resting palm blocks drawing and map taps for its first 2 seconds.** Then Polis says "Une main est posée sur l'écran" and stops counting it: one finger can again draw, pull a volume and read the map. Tested in simulation, with one palm in the workshop and up to nine contacts on the map.

**What stays blocked while the hand is there:** moving, turning and zooming the view. The camera still counts the hand, and the view may move oddly. A palm that keeps moving by more than 7 mm is never ignored. Buttons are not affected. Lifting the hand is always the right answer.

### The prototype (not in the app)

It showed two people at once in 28 checks. On the reviewer's run one check failed once, then passed three times: **one intermittent fault**. It was designed for people side by side, so **it must be redone for face to face** before the trial.

Time for one image with one view, busy laptop, built-in graphics, typical and slow cases: 25 / 28 ms at 3840 × 2160, 20 / 20 ms at 2560 × 1440. Under 33 is acceptable. The scene was invented and lighter than a real one.

## 8. The trial, before level B

**Conditions:** level A is comfortable on the real table; the screen lies flat, with Speechi's agreement; the prototype is redone with one view for face to face.

**Two sessions of 20 minutes, two students:** one drawing together; one with a **simpler rule: one person draws, the other guides, and they swap after ten minutes.** The simpler rule needs almost no building. It may be enough.

| Count | Why |
|---|---|
| Share of time when both draw at once | The reason for level B |
| Accidental interruptions, and time to recover | The cost of one shared view |
| Surprises with undo | Is "per volume" understood? |
| Talk and touches of each person | Does one of them stop taking part? |
| Who reaches across, how often the view is turned | Is face to face right? |
| Slides made without opening the quote | Does the slide mean anything? |
| False touches per minute | Is infrared good enough? |

**Stop level B if both draw at once for less than about 15 % of the time.** This figure is the reviewer's choice, not a research result. Also stop if the simpler rule works as well.

## 9. The work left

Times are for the coding agents that build Polis, and rough. Trying things at the table is what takes days.

### Level A, remaining

| Item | Phase | Size |
|---|---|---|
| Try everything on the real table; adjust 0.6 s, 10 pixels and 120 pixels | Now | Half a day of people's time |
| Number pad for exact measures. Today: Windows' on-screen keyboard | 3 | S |
| Full screen for the table; block Windows edge swipes | 2 | S |
| 3D limited to 2560 × 1440, if a real site is slow | 3 | S |
| Move and zoom the view beside a resting palm | 3 | S |

### Level B, if the trial says go

| Step | Content | Files |
|---|---|---|
| **B1** | Several held volumes at once; a menu and an undo for each | `model.ts`, `tools3d.ts`, `plan2d.ts` |
| **B2** | View that turns by 180°, seen from above without perspective; finger positions right when turned; + and − étage | `scene3d.ts`, `plan2d.ts`, `tools3d.ts` |
| **B3** | Palettes and cards for either long side; labels for both sides | new `src/ui/palette.ts`, `toolbar.ts`, `chat.ts`, `render.ts` |
| **B4** | Assistant: side, visible queue, `aller_a` as a button | `chat.ts`, `tools.ts` |

About 3 to 5 hours of agent work. One view is simpler than the two of the first version. **Risk: medium to high**, because it changes how undo is stored.

**Already in place because level A needed it:** each finger is followed by its own number; a volume can be held; each movement changes only its own volume. **Not in place:** the app still allows one movement at a time, and every position assumes that the view is upright.

### Level C

Save the `.polis` file on the table, open it on a PC, and back. **No live editing by several PCs**: it would need accounts, merging and a server that never stops.

## 10. Least certain

1. **Real infrared behaviour.** Simulated fingers are cleaner than real ones.
2. **Whether the screen presents fingers as touches, a pen or a mouse** (check 7). As a mouse, one tap confirms a rule **until the table setting is ticked**.
3. **The slide against a real sleeve.** A slow sleeve or palm that lands exactly on the knob and slides to the end, followed by a short tap exactly on "Confirmer" and nowhere else within 5 seconds, still passes. It did not happen in 535 random contacts; only the table can tell.
4. **Face to face on one view in 3D**: the compromise comes from research, not from our own trial.
5. **Google's view and its cut-out by finger**: written, not tried, to spare the monthly quota.
6. Flat use, heat, warranty, and the exact model.
7. Whether students draw at the same time at all.

## 11. Questions only you can answer

1. **What did the check of section 2 show?** Above all, lines 2 and 7, and the model on the label.
2. **What did Speechi answer** about flat use?
3. **Which graphics card does the table PC have?** (Task Manager > Performance > GPU)
4. **Will there be a keyboard at the table?**

## Annex A. What level A changed

| Problem found | Now | Files |
|---|---|---|
| One movement for the whole view; any finger drove or ended it | The first finger owns it; others are ignored | `tools3d.ts`, `plan2d.ts`, `cutEditor.ts` |
| A movement put back old copies of all volumes | It changes only its own | `blocks.ts`, `model.ts`, `chat/tools.ts` |
| A finger turned the view while drawing | It draws; two fingers move the view | `scene3d.ts` |
| No finger zoom on the plan or over a volume | Two fingers | `plan2d.ts`, `scene3d.ts` |
| Entrée and Échap needed for a polygon | "Fermer la forme", "Annuler le tracé" | `toolbar.ts` |
| Values shown only under a mouse | Tap to read; a long press shows a button's note | `simulation.ts`, `charts.ts`, `wind.ts`, `climate.ts`, `context/view.ts`, `transit-scene.ts`, `touch.ts` |
| One tap confirmed a rule or an assistant's change | Slide, then tap | `deliberate.ts`, `render.ts`, `chat.ts`, `workshop.ts` |
| Nothing said how a rule was confirmed | "à la table" in the panel, on the map and in the dossier | `rules.ts`, `readings.ts`, `choices.ts`, `dossier.ts`, `control.ts` |
| Small targets | At least 44 pixels once a finger is used; unchanged with a mouse | `touch.css` |

## Annex B. Rules for whoever builds on it

- One owner per touch, by `pointerId`. A drag goes through `ownChange` and `hold`; never write back a whole list of volumes.
- `hold(block, true)` for a finger. While it lasts, `edit` refuses what touches that volume and `undo` and `redo` wait: check what they return.
- An action that commits something goes through `deliberate()`. Never call `.click()` for a finger: it would pass for a keyboard. Send a `click` whose `pointerType` is `touch`, and check `takesTap` first: such a click passes through a disabled button.
- Nothing may be readable only on hover.
- Turning the view: the plan's `X`, `Y` and `world`, and the 3D's projection and camera movements, must all turn together. Turning the picture alone puts every finger in the wrong place.
- Tests use real touch events (`Input.dispatchTouchEvent`). Leaving a finger out of a move does **not** lift it: send `touchEnd`.
- Windows edge swipes can be turned off by policy (`AllowEdgeSwipe`) on Pro, Enterprise and Education [21].

## Sources

"Read" means the page or paper was opened. "Summary" means only an abstract or search result was seen.

1. Microsoft, three- and four-finger touch gestures: learn.microsoft.com/troubleshoot/windows/win32/finger3or4-touch-interaction-no-longer-works. Read.
2. Microsoft, touchscreen HID collections: learn.microsoft.com/windows-hardware/design/component-guidelines/touchscreen-required-hid-top-level-collections. Read.
3. W3C, Pointer Events 3: w3.org/TR/pointerevents3. Read.
4. BenQ, types of touch technology: benq.com/en-us/education/edtech-blog. Read.
5. Patent US9395849B2, ghost points in infrared frames. Read.
6. Chromium source: `web_touch_event.h`, `motion_event.h`. Read.
7. Speechi product listings. Summary: the shop refused our visits.
8. Speechi, comparison of screens and projectors (PDF, speechi-support). Read.
9. LG 86TR3PJ product page. Read. Another maker, for scale only.
10. Speechi, interactive display mounts: speechi.com/interactive-display-mounts. Read.
11. Dietz and Leigh, DiamondTouch (MERL TR2003-125). Read.
12. MultiTaction MT550W8 data sheet, 2014-15. Read.
13. ViewSonic and Digi support pages on USB length. Read.
14. Forward reach table, NC State University, from a 2012 US Army survey. Read; inches assumed.
15. Tang et al., *Collaborative Coupling over Tabletop Displays*, CHI 2006. Read. Four pairs, a flat 2D map.
16. Kruger et al., *How People Use Orientation on Tables*, GROUP 2003. Read.
17. Scott, Carpendale and Inkpen, *Territoriality in Collaborative Tabletop Workspaces*, CSCW 2004; read through Scott's later paper (Waterloo, 2013).
18. Morris et al., *TeamTag*, CHI 2006. Summary.
19. Morris et al., *Beyond "Social Protocols"*, CSCW 2004 (MERL TR2004-123). Read.
20. Seifried et al., *Regional Undo/Redo Techniques for Large Interactive Surfaces*, CHI 2012. Summary. Undo by region, not by object.
21. Microsoft, LockDown policy: learn.microsoft.com/windows/client-management/mdm/policy-csp-lockdown. Read.
22. Hancock et al., 3D on tabletop displays and the choice of projection, 2009. Summary, through the review.
23. Wigdor and Balakrishnan, *Empirical Investigation into the Effect of Orientation on Text Readability in Tabletop Displays*, ECSCW 2005. Read in part. The effect was smaller than earlier work had suggested, and searching for a word among labels turned in various ways cost only 3 to 18 % more time. Long texts were not tested, so quotes are still turned to the reader.

Against us: Hornecker et al. (CSCW 2008, summary only) found that touch brings more interference but also more awareness, and that giving people ways to negotiate matters more than preventing conflicts. This is why level B should block so little. References 16 to 19 informed the first version and its palettes; they still hold.
