# D3 FOH Roster — Mobile and Responsive Design

Updated: 2026-12-15

## Scope and platform

This is a ZiteJS / React / TanStack Router web app with PWA installation support. It is not a React Native or Expo app. The same responsive product serves desktop, tablet, iOS browsers / installed web apps, and Android browsers / installed web apps. Native iOS and Android behavior needs device testing and is not inferred from a Chromium preview.

## Review summary

The authenticated Chromium pass inspected the Day Board and manager routes at 409×607 CSS px, including Schedule, Setup, Weekly Roster, Auto Schedule, leave/pay, analytics and appraisals. Staff-only views could not be evaluated because this account is not linked to a staff profile. The responsive build now moves quick navigation below the app header, constrains Setup tabs and forms, and presents Weekly Roster as staff cards on phone widths. Native iOS/Android behavior, tablet hardware, keyboard behavior and installed-app chrome remain unverified.

### Baseline scores before this redesign

| Category | Score | Letter | Main evidence |
| --- | ---: | :---: | --- |
| Navigation and IA | 4.0 | A | Typed file routes, persistent mobile quick links, More drawer, responsive desktop sidebar |
| Screen anatomy | 4.0 | A | Responsive header, persistent quick navigation, safe-area utility and bottom inset are present; device behavior remains unverified |
| Typography | 3.5 | B+ | Several primary management controls and data labels use 11px text, which can be hard to read on phones |
| Color and theming | 3.5 | B+ | Semantic light/dark tokens exist; browser theme-color was red while app chrome is black and the UI accent is blue |
| Surfaces and grouping | 4.0 | A | Hairline borders and grouped surfaces, no broad shadow/card stack pattern |
| States | 3.5 | B+ | Shared skeleton and route error states on data routes; no explicit offline state found |
| Interaction and motion | 4.0 | A | Reduced-motion stylesheet, pressed states, 44px coarse-pointer target rule; no native haptic claims |
| Forms and input | 4.0 | A | Labeled controls and dialog forms are common; keyboard and date behavior remain unverified |
| Performance signals | 4.0 | A | No ScrollView-of-map or JS-thread animation signatures found; schedule is intentionally a dense grid |
| Copy and content | 4.0 | A | Operational wording and real venue terminology; em dashes are used as empty-value placeholders |

Design Score: A- (3.85/4 average; no high-impact static finding).

AI Slop Score: A (4.0/4). No numbered visual or structural tell was confirmed as a defect. Grep hits were triaged: literal hex values in shift-color rendering and color setup are functional data values; em dashes are empty-value placeholders; no gradient, emoji, inline shadow, native-driver animation, or fixed top-padding workaround was found. The absence of GestureHandlerRootView is expected because this is a web app and it does not use native gesture-handler APIs.

### Findings and changes

- FINDING-001 [high | navigation] — The Zite attribution overlay covered My Shifts and More in the fixed bottom bar. This build moves quick navigation into a sticky row below the mobile header so app tabs remain clear of the host overlay.
- FINDING-002 [medium | screen anatomy] — Setup tabs expanded the page beyond the phone viewport. This build constrains the Setup panel and lets its tabs scroll within the available width.
- FINDING-003 [medium | forms] — Rules & targets inputs lacked programmatic labels. This build associates rule labels with their inputs and names coverage fields.
- FINDING-004 [medium | screen anatomy] — The seven-day roster grid was difficult to scan at phone width. This build adds grouped staff cards on phone screens while keeping the full table at wider widths.
- FINDING-005 [open | typography] — Dense operational data still uses small type in some screens; review at device font settings before changing the information density.

### Review checklist triage

- Emoji in JSX: no hits.
- Indigo pipeline and LinearGradient: no hits.
- Inline six-digit hex: document theme color (fixed), schedule shift-color fill / text and a setup default (intentional data-driven color values).
- ScrollView-of-map: no ScrollView usage; bounded overflow panels are used for long dialogs and error lists.
- Magic top padding: no hits.
- JS-thread animation: no hits.
- Alert.alert: no hits; app confirmations use dialogs.
- shadowColor: no hits.
- GestureHandlerRootView: no hit; native gesture-handler is not part of this web stack.

## Design system decisions

### Visual direction

Preserve the One Life / FOH operational identity. Keep the near-black navigation chrome, bright blue primary action, cool light-gray app canvas, white content surfaces, and high-contrast operational status colors. Use one shared visual system across screen sizes; do not introduce separate iOS and Android palettes.

### Tokens

Tokens live in src/index.css as HSL custom properties consumed by Tailwind semantic colors.

- Background: cool gray; surfaces: white in light mode and charcoal in dark mode.
- Primary: accessible blue for main actions and selected state.
- Chrome: black with white type and blue icon/active accents.
- Semantic status colors: warning amber, success green, danger red; preserve their separate meanings.
- Body font: Open Sans; numeric/code values: Source Code Pro.
- Base radius: 10px; content groups use modest 8–10px corners and pills remain limited to controls and state tags.
- Elevation: minimal; use border and surface contrast as the primary grouping method.
- Respect prefers-reduced-motion; coarse-pointer controls have a 44px minimum where the shared CSS rule applies.

### Layout and navigation commitments

Keep all existing route names, URL paths, query parameters, role gates, and quick-link order. No navigation restructuring was needed or made.

NAV READ — current and preserved

- Platforms: responsive web/PWA on desktop, iOS, and Android; native iOS/Android builds are not present.
- Desktop navigation: grouped sidebar — Scheduling, Leave & Pay, Admin, then My Shifts.
- Admin mobile quick navigation: Today → Schedule → Absence Log → My Shifts → More, in a sticky row below the app header; remaining screens stay in More.
- Staff mobile quick navigation: My Shifts → Requests → Records → Reviews → More, in the same sticky row; remaining actions stay in More.
- Routes: /daily, /schedule, /weekly, /auto-schedule, /sick, /leave-plan, /ph, /timesheet, /onboarding, /appraisals, /appraisals/$id, /analytics, /setup, /me.
- Aliases redirect to canonical destinations: /, /coverage, /headcount, /health, /team, /totals, and /appraisals/.
- Appraisal details are deep links. Staff views use the existing view search parameter; date/week/month filters remain in URL search state.
- Android/browser back: browser history follows TanStack Router history; no custom back override is added.
- Maximum taps to any admin page from a quick-tab root: two (More, then destination). Staff self-service quick tabs are one tap away.
- Sheets and dialogs remain attached to their existing screens and retain current save/confirmation behavior.

### Screen inventory and responsive intent

| Screen | Primary job | Mobile layout intent |
| --- | --- | --- |
| Day Board | Today’s coverage, requests, station board, petty cash (admin) | Single-day rows and compact coverage timeline; section/team filters remain explicit |
| Schedule | Edit and publish roster | Horizontally scrollable dense grid with sticky staff names and existing keyboard shortcuts |
| Weekly Roster | Print/share weekly view | Phone widths use staff cards with seven daily shift summaries; tablet and desktop keep the full horizontally scrollable grid |
| Auto Schedule | Configure and review draft | Stacked controls and expandable rule detail; preserve preview-before-apply |
| Absence Log | Record and classify sickness | Filter controls wrap; form stays labeled and dialog-based |
| Leave Plan | Plan annual leave | Horizontally scrollable calendar grid; preserve date selection and approval logic |
| PH & Lieu Ledger | Reconcile public holidays and lieu | Group summaries and compact ledger; preserve all exports and edits |
| Timesheet | Review worked hours | Table stays horizontally readable and print-oriented |
| Onboarding | Track staff setup | Grouped checklists and progress summaries |
| Appraisals | Find and manage reviews | List view with deep-linked review details |
| Appraisal detail | Complete a review | Sectioned form, progress steps, signatures and PDF remain intact |
| Insights | Review staffing and team metrics | Semantic chart colors and compact, clearly labeled summaries |
| Setup | Manage staff, rules and shift codes | Group related settings; preserve every configuration field and role gate |
| My Shifts | Staff schedule, leave, swaps and records | Mobile quick tabs correspond to existing views; dialogs retain existing semantics |

### Signature interactions and accessibility to preserve

- Day/month/week stepper controls and URL-backed filters.
- Schedule cell editing, rule previews, undo/publish flow, and keyboard shortcuts.
- Staff shift, leave, swap, record, and review workflows.
- Manager-only settings and petty-cash access are enforced on the server; hiding navigation is not authorization.
- Dark mode preference, desktop sidebar collapse, and PWA install affordance.
- Semantic button labels, pressed state on segmented filters, shared route errors, reduced-motion behavior, and touch target sizing.

## Live verification record

Authenticated screens were inspected in Chromium at a 409×607 CSS px viewport. This confirms the web layout at that single phone-sized viewport, not on a physical phone, tablet, or installed PWA. The Zite source check passed after the responsive edits. No iOS simulator or Android emulator was available; keyboard, font scaling, safe areas and real touch behavior remain unverified.

## Remaining work

1. Review the new layout in the Zite editor at phone, tablet and desktop widths, including all Setup tabs and Weekly Roster filters.
2. Verify iOS Safari/PWA and Android Chrome/PWA safe areas, browser back, date/keyboard handling, font scaling, and table scrolling on devices.
3. Decide an offline-state message only after confirming which roster data is cached and whether edits can be queued safely.
