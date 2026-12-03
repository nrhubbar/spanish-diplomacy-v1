# Mobile UI for older adults (men 55+): research notes

Purpose: guide the phone redesign of a turn-based map strategy game in a browser; most items also help desktop.

Method and honesty note. Sources marked **opened** were fetched and read this session. Sources marked **secondhand** were seen only as a search snippet or as another paper's citation. Several primary sources could not be opened: Apple Human Interface Guidelines and Material Design (pages are script-rendered and returned only a title), the PubMed Central pages (bot check), and the PDFs of Jin et al. 2007 and the Maynooth target-spacing paper (paywall or unreadable PDF). Hwangbo et al. 2013, Kobayashi et al. 2011 and Leitao and Silva 2012 could not be found at all; do not cite them from this file. Where Apple or Material numbers appear, they are marked unverified. "Guideline" means a standards or vendor rule; "study" means measured data.

Unit note: CSS px, dp and mm do not convert exactly. The CSS reference pixel is 1/96 inch (0.26 mm), but phone CSS pixels are scaled to the viewing distance and are not a fixed physical size. Android states 48 dp is about 9 mm (opened, see row 2); that conversion is Android's, not a CSS rule. Millimetre figures in studies are physical sizes. Check every target on a real phone with a ruler.

## 1. Guidelines

| # | Guideline | Number | Source | Type | Applies to the game |
|---|---|---|---|---|---|
| 1 | Absolute floor for any tap target | 24 x 24 CSS px, or 24 px circle clear of neighbours | [WCAG 2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) (opened) | Guideline | Floor only; never use for core buttons. Region hit areas on the map may fall below it, so give each an alternative list control |
| 2 | Recommended touch target | 48 x 48 dp (about 9 mm), 8 dp gaps; physical range 7-10 mm | [Android accessibility help](https://support.google.com/accessibility/android/answer/7101858) (opened) | Guideline | Minimum for every button, tab, order chip |
| 3 | Enhanced target size | 44 x 44 CSS px | [WCAG 2.5.5](https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html) (opened) | Guideline | Treat as the hard minimum for this audience; see rows 4-6 for more |
| 4 | Physical minimum 1 cm; fingertip 1.6-2 cm; thumb pad about 2.5 cm; 2 mm spacing "often recommended" | 10 mm; 16-20 mm | [NN/g touch target size](https://www.nngroup.com/articles/touch-target-size/) (opened) | Guideline from observation, not an older-adult study | Primary buttons (End Turn, Confirm) 15-20 mm |
| 5 | Older adults, button size and gap | Secondhand: a review reports Jin, Plocher and Kiff (2007, 53+ group) recommending 19.05 mm (0.75 in) buttons; reaction time fell as size and gap grew | [Jin et al. 2007 abstract](https://www.springerprofessional.de/en/touch-screen-user-interfaces-for-older-adults-button-size-and-sp/2824982) (opened; abstract only, no figures) | Study (figure secondhand) | Plan 14-19 mm for primary controls where room allows; verify the figure in the full paper |
| 6 | Older adults, tap and swipe sizes | Best above 14 mm for taps and above 17.5 mm for swipes (secondhand, via search summary of a Maynooth paper); 8 mm "minimum" for good speed and accuracy cited from Lee et al. | [Maynooth target-spacing paper](https://mural.maynoothuniversity.ie/6045/1/PS-Target-Spacing.pdf) (PDF unreadable; secondhand) | Study (secondhand) | Supports a 14 mm default; swipe-driven controls need even bigger zones |
| 7 | Small targets hurt older users most | At 10 mm or below, time and errors rise, more so in older adults (secondhand summary) | search snippet only; no URL opened | Study (secondhand) | Do not drop below about 10 mm anywhere |
| 8 | Spacing does not rescue small targets | Make targets big first, then add gaps (about 2 mm minimum per NN/g; 8 dp per Android) | [NN/g](https://www.nngroup.com/articles/touch-target-size/) (opened) | Guideline | Keep 8 px or more between order buttons; leave padding in the 48 px area |
| 9 | Minimum text size | At least 12 pt (about 16 px) default; let users enlarge | [NN/g seniors, 2013](https://www.nngroup.com/articles/usability-seniors-improvements/) (opened) | Study-based guideline | Body text 16 px minimum, labels 14 px only if bold; offer text size setting |
| 10 | Text resize | Works to 200% with no loss of content | [WCAG 1.4.4](https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html) (opened) | Guideline | Test panels at 200% text; no clipped numbers |
| 11 | Reflow | 320 CSS px wide at 400% zoom; games and maps are excepted for the map itself, but not menus and panels | [WCAG 1.4.10](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html) (opened) | Guideline | Panels reflow; the map may pan in two dimensions |
| 12 | Contrast | 4.5:1 normal text; 3:1 large text (18 pt or 14 pt bold, about 24 px / 18.5 px) | [WCAG 1.4.3](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) (opened) | Guideline | Aim above 7:1 for body text for this audience (7:1 is the WCAG AAA level, not fetched here). Never colour alone for faction ownership |
| 13 | Gestures with paths or several fingers need a single-pointer alternative | any pinch or path swipe needs a tap or button | [WCAG 2.5.1](https://www.w3.org/WAI/WCAG22/Understanding/pointer-gestures.html) (opened) | Guideline | Zoom in/out buttons beside the map; pinch is optional extra |
| 14 | Dragging needs a click or tap alternative | any drag needs a single-pointer path | [WCAG 2.5.7](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html) (opened) | Guideline | Moving units, panning: provide arrows or select-then-tap-destination |
| 15 | Long press is unreliable | Older participants could not tell short from long press (secondhand, in an eye-tracking paper) | [arXiv 2101.00792](https://arxiv.org/pdf/2101.00792) (PDF unreadable; secondhand via search) | Study (secondhand) | Never require long press; offer a visible "details" button |
| 16 | Double tap is hard; tap and swipe are most discoverable | 100 adults aged 61-92: double tap harder; scale up/down easier than expected (secondhand) | search snippet only; paper not opened | Study (secondhand) | Single taps for everything; no double-tap zoom dependence |
| 17 | Hidden navigation costs time | Mobile: tasks 15% longer, navigation used 57% vs 86% with a visible-plus-menu design; discoverability down over 20% | [NN/g hamburger menus](https://www.nngroup.com/articles/hamburger-menus/) (opened) | Study (general adult sample, 179 people) | Keep the turn and order controls on screen, labelled |
| 18 | Gestures are hidden UI; undo matters more on touch | no number | [NN/g mobile UX](https://www.nngroup.com/articles/mobile-ux/) (opened) | Guideline | One-step undo for every order before end of turn |
| 19 | Time limits | Turn off, or adjust to 10x, or warn and allow 20 s extension at least 10 times | [WCAG 2.2.1](https://www.w3.org/WAI/WCAG22/Understanding/timing-adjustable.html) (opened) | Guideline | No real-time clocks; if an optional turn timer exists it must be off by default |
| 20 | Errors, confirmation, recovery | Seniors blamed themselves 90% of the time vs 58% of younger users; gave up nearly twice as often; unclear error messages hurt | [NN/g seniors](https://www.nngroup.com/articles/usability-seniors-improvements/) (opened) | Study | Plain error text that says what to do; confirm only irreversible actions (End Turn), undo the rest |
| 21 | Error prevention and visible options | "best designs carefully prevent problems"; make options visible rather than remembered | [NN/g heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/) (opened) | Guideline | Grey out illegal orders with a reason; show legal destinations highlighted |
| 22 | Menu depth | Two levels at most in progressive disclosure; avoid pull-down and walking menus for seniors | [NN/g progressive disclosure](https://www.nngroup.com/articles/progressive-disclosure/) (opened); [NN/g seniors](https://www.nngroup.com/articles/usability-seniors-improvements/) (opened) | Guideline plus study | Map, then one side panel, then one detail view; no third level |
| 23 | Thumb reach | 49% hold one-handed (67% right thumb), 36% cradle, 15% two hands (90% of those in portrait); centre of screen is touched more accurately than corners (author's own 2017 correction) | [Hoober, UXmatters](http://www.uxmatters.com/mt/archives/2013/02/how-do-users-really-hold-mobile-devices.php) (opened) | Observational study, general adults, not seniors | Put End Turn and the main action bar at the bottom centre; avoid corners |
| 24 | Scrolling | A 30-inch desktop screenful becomes 5 screenfuls on a 4-inch phone | [NN/g mobile UX](https://www.nngroup.com/articles/mobile-ux/) (opened) | Study (general adults) | Keep panels short; summarise first, detail on demand |
| 25 | Portrait versus landscape | 90% of two-handed use was portrait (same Hoober sample) | [Hoober](http://www.uxmatters.com/mt/archives/2013/02/how-do-users-really-hold-mobile-devices.php) (opened) | Observation | Design portrait first; landscape works as a bonus, since a map suits it |
| 26 | Older players' game complaints | Changing settings, small objects, time limits, rule comprehension, fast pace (secondhand) | search snippet of reviews; [mobile game guide for middle-aged and older adults](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC8176340/) (could not open) | Study (secondhand) | Rules help reachable from every screen; no pace pressure |

Not found with a number from any opened source: feedback delay, modal versus sheet, labels versus icons, number of choices per screen. Treat these as design judgement, not evidence (see section 5).

## 2. Consistency, learnability and progressive disclosure

- **Consistency.** NN/g's fourth heuristic says users should not wonder whether different words or actions mean the same thing ([heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/), opened). The seniors study found that half of the older participants kept written step lists for sites they used often, so a redesign that moves things breaks their notes; 45% hesitated to try new things ([NN/g seniors](https://www.nngroup.com/articles/usability-seniors-improvements/), opened). Inference: pick very few patterns (tap to select, tap a button to act, a side panel for details) and never change them between screens.
- **Recognition over recall** ([heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/)) matters more where memory scores were lower (49% vs 63% in the same study). Board wargame players already carry a mental model of a map with pieces; show the orders as visible labelled buttons.
- **Progressive disclosure** helps novices (fewer mistakes, less time on features they do not need) but works only if the split is right and the entry points are visible and labelled; more than two levels usually fails ([NN/g](https://www.nngroup.com/articles/progressive-disclosure/), opened).
- **Costs for this audience.** Hidden navigation reduced use and slowed tasks ([NN/g](https://www.nngroup.com/articles/hamburger-menus/), opened, general adult sample). Gestures are a "hidden, alternate" interface that is hard to discover ([NN/g mobile UX](https://www.nngroup.com/articles/mobile-ux/)). Inference for the game: disclose by showing a labelled "More" button, never behind an unlabelled icon or a swipe.
- No opened source tested consistency effects on older adults specifically in games. Motti, Vigouroux and Gorce's review of 36 touchscreen studies ([HAL](https://hal-univ-tlse3.archives-ouvertes.fr/hal-00877335), search summary only) concludes that prior experience and use situation matter and that gaps remain.

## 3. What older users struggle with, and what they do well

Struggles:
1. Slower, with lower success: users 65+ were 43% slower than ages 21-55; success 55.3% vs 74.5% ([NN/g](https://www.nngroup.com/articles/usability-seniors-improvements/)). The article is dated 2013 and general web, not phones.
2. Dexterity score 73% vs 95% and vision 82% vs 95% (same source), so small and close targets cause errors.
3. Reluctance and self-blame: 45% hesitant to try new things; 90% self-blame (same source). Errors must read as the game's fault and be reversible.
4. Unclear or overlooked error messages (same source).
5. Long press and double tap (rows 15-16, secondhand).
6. Losing track: visited and unvisited links looking the same caused lost way-finding (same source). Mark "done this turn" states clearly.
7. Small targets: error and time penalty larger for older adults (row 7, secondhand).

Strengths:
- Methodical: 95% rated methodical vs 35% of younger users, though this did not raise success (NN/g seniors).
- Persistent and patient (the brief), and more workplace computing experience than the 2002 cohort; some are confident power users (NN/g seniors).
- Tap and swipe were the most discoverable gestures (secondhand, row 16).
- Older adults chose their own best target sizes better than young adults in one study ([UW ASSETS 2019](https://faculty.washington.edu/wobbrock/pubs/assets-19.06.pdf), search summary only), which supports an adjustable button size setting.

## 4. Scoring rubric for a phone game UI (pass mark per criterion; score 10 criteria, pass at 9 of 10 with criteria 1, 3 and 5 mandatory)

| # | Criterion | Test | Pass |
|---|---|---|---|
| 1 | Target size | Measure every tappable element's hit area on a real phone | At least 48 CSS px (about 9 mm) for all; primary actions at least 14 mm |
| 2 | Target spacing | Measure gap between adjacent hit areas | At least 8 CSS px; 12 for destructive actions |
| 3 | Text size and scaling | Check smallest text; set browser text to 200% | Body at least 16 px, nothing under 14 px; no clipping at 200% |
| 4 | Contrast | Contrast checker on all text and key icons | At least 4.5:1 text, 3:1 icons; body at least 7:1 target; no meaning by colour alone |
| 5 | Gesture independence | Complete a full turn with single taps only | Every function reachable without pinch, drag, long press, double tap, hover |
| 6 | Visible controls | Count actions hidden behind icons without labels or swipes | Zero; every icon has a text label |
| 7 | Reversibility | Make each order, then undo | One tap undo for all pre-end-turn actions; confirmation only for irreversible ones |
| 8 | Depth and density | Count taps from map to any order; count choices on screen | At most 2 levels; at most 7 primary choices visible at once (7 is a judgement, see section 5) |
| 9 | Reach and orientation | Mark the bottom 40% of a portrait phone | End Turn and main actions are in it; works in portrait; no real-time pressure (timers off or adjustable) |
| 10 | Feedback and help | Tap every control and watch | A visible change within 100 ms (a common UX threshold, unverified here); help one tap from every screen; plain-English errors with next step |

## 5. Open questions and disagreements

- **Size numbers disagree by a factor of two:** 8 mm (Lee et al. cited secondhand), 9 mm (Android), 10 mm (NN/g), 14 mm and 17.5 mm (Maynooth, secondhand), 19.05 mm (Jin et al., secondhand), and 30 vs 40 mm for a multi-touch study (secondhand). Tasks, devices and error definitions differ. Recommendation: default 48 px+, scale primary buttons up, and offer a "larger buttons" setting. All older-adult figures need checking in the full papers.
- **Pixel versus millimetre.** NN/g says pixel values are meaningless because densities differ; WCAG and Android use CSS px and dp. Test physically.
- **Thumb zones.** Hoober retracted his own reach drawings in 2017 as based on a small informal sample; the centre of the screen is better than the corners. Treat reach heat maps with caution.
- **Hidden navigation.** The 15% mobile slowdown was only marginally significant (p < 0.1) in NN/g's data, and the mobile discoverability gap was smaller than on desktop.
- **Old data.** NN/g's seniors study is from 2013 on websites and does not set a pixel size. The mobile phone app evidence for 55-year-old men, who are younger than many study samples (65+, sometimes 53+), may be more favourable.
- **Gaps with no opened evidence:** sheets vs modals, labels vs icons, feedback latency, optimal number of choices per screen, and games-specific effects of consistent patterns. Apple 44 pt and Material 48 dp figures were not verified against the vendor pages here; Android's page and WCAG were.
- **Gender.** No opened source reports differences for men specifically; the audience brief is not backed by sex-specific data.
