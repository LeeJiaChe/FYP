# Campus Shuttle design review

The owner accepted `bb803ccdf2b8fef335a2f45e0d0483213969bd49` after the final gallery review. The [handoff](HANDOFF.md) records the fast-forward from `24c71246`. Use the [normal development launcher](DEVELOPMENT.md#normal-shared-development) for incremental work.

The accepted baseline retains the campus illustration, DM Sans, jade, mint and warm yellow palette, both themes, connected planner, wallet-style passes and role-specific operational views. The refinement adds the passenger stop diagram, clearer timing, a mobile notification sheet, linked promotion history and compact Driver and Admin controls.

The original workstation checkout preserves `test-results/product-design/index.html` for the transformation and `test-results/product-refinement/index.html` for the final review. The corresponding ZIP files sit beside those folders. The refinement gallery includes 25 comparisons in both themes, using synthetic data. These local files remain outside Git.

The design work began on `develop` at `24c71246`. The product specification still defines who may book, board and operate services. This record describes presentation decisions. The original [browser review](PRODUCT_EXPERIENCE.md) describes the previous interface.

## What changed the direction

On a 390 × 844 phone the earlier Home devoted most of the first screen to a greeting, an empty reservation panel and links to other screens. A new rider could not see a single available departure. The booking form required a date before the student could compare departures. Pass errors, status codes and credit history often carried more visual weight than the next action. Driver and administration views repeated the route and status across several panels.

I inspected the following shipped interfaces and guidance before implementation.

| Reference | Observation and application |
| --- | --- |
| [Transit](https://transitapp.com/) | The prominent destination entry and scannable service rows give an immediate reason to open the app. Home combines a planner, a running shuttle and aligned MYT departure times. Campus Shuttle has no location-based ranking, so it uses chronological order and explicit direction filters. |
| [Apple Wallet design guidance](https://developer.apple.com/design/human-interface-guidelines/wallet) | A distinct header identifies what is being presented while the code has an uninterrupted field. Each pass uses a type label, colour and a white scan area in both themes. The product issues its own short-lived codes. There is no external wallet integration. |
| [Linear’s interface redesign](https://linear.app/now/how-we-redesigned-the-linear-ui) | Subdued navigation and aligned headings let the work surface carry the contrast. Dispatch groups live trips, the next departures and exceptions that lead into existing workflows. |
| [Carbon data tables](https://www.carbondesignsystem.com/building-blocks/core/components/data-table/guidelines) | Search, filters and actions sit close to the records they affect. Timetable filters combine with text search and service block selection. Directories retain row actions. |
| [Google Identity branding](https://developers.google.com/identity/branding-guidelines) | The configured flow retains Google's SDK-rendered control. Loading, unavailable and retry messages surround it. The isolated fixture has no institutional credentials. |

## Two rendered alternatives

Both concepts used phone-sized sample content. The navy and amber departure board offered the most rows, but pushed the planning action into a dense timetable. The illustrated campus version made the first action clearer and gave the product a recognisable setting. It won for Home. Time alignment and the emphasis on the next arrival carry over from the board concept. An upcoming reservation replaces the illustration with pickup, seat and pass. Once boarded, the destination and tracking take priority.

## Design system

- The locally bundled variable [DM Sans](https://github.com/googlefonts/dm-fonts) Latin font uses the [SIL Open Font License](../app/fonts/OFL.txt). Icons use the existing Lucide dependency. The original generated campus illustration depicts a fictional setting. No third-party product art, map service or new runtime package was added.
- Light is the first-visit theme. The stored choice wins on subsequent visits. Jade signals action, ink anchors text, mint marks selection and yellow calls out seats and stops. Text also conveys status. Indigo distinguishes exit verification. The QR field stays white.
- Shared type, focus, input, dialog and navigation rules live in [campus.css](../app/campus.css). Passenger components use [passenger.css](../app/passenger.css), operational views use [operations.css](../app/operations.css) and the public display uses a scoped module. Spacing uses a four-pixel rhythm with larger insets between tasks. Compact labels sit below high-contrast times and stop names. Primary touch actions aim for at least 44 CSS pixels.
- Phone navigation stays within thumb reach. The native stop picker has a wrapping display label, and the list shows only valid onward stops after pickup selection. Dates narrow the results. A review step checks real capacity and distinguishes assignment, waiting and standing. Small-screen dialogs open against the lower edge. Motion follows reduced-motion preferences.
- Driver work pairs stop progress with an action area, held departures and passenger counts. Admin prioritises review items and searchable lists. The anonymous display emphasises direction, destination, delay and estimated arrival, with scheduled time and freshness alongside.

## Review procedure and limits

Use the [isolated demo](DEMO_GUIDE.md) and separate browser contexts. The review compared the same synthetic roles and stop at 390 × 844, 1024 × 860, 1440 × 960 and 1366 × 768. Seed-relative times and sample names vary. Browser regressions also exercise 320 px, keyboard controls, tab scroll reset and long labels. The no-service and failed-catalogue checks substitute an empty response and a 503 in the browser. All reservation, boarding, promotion and credit examples use disposable PostgreSQL data.

The rendered review exposed clipped stop names, excessive confirmation text, an ambiguous pre-boarding failure, desktop navigation positioning and low contrast in the dark arrival panel. These were corrected and screens reviewed again. The fixture runs with the guarded development server because production disables demo sign-in. Verify production compilation separately. Camera hardware, institutional OAuth, outdoor readability and student preference still need real-world evaluation.

## Refinement after the illustrated candidate

The review baseline is `c20913e`. [Transit’s line view](https://help.transitapp.com/article/445-how-to-track-departures-on-your-transit-line) distinguishes a scheduled time from a prediction and exposes the age of the location. [Citymapper’s trip guidance](https://www5.citymapper.com/news/2553/citymapper-introduces-ios-lock-screen-navigation) changes the destination of the countdown as the rider progresses. Here, a labelled stop diagram anchors the bus to the last recorded segment. Pickup gives way to drop-off after check-in. A stop event takes precedence over a forecast.

The delayed fixture can be well past its timetable while still on the first segment. Its reported delay is an input to the estimate, not a measurement of how late the current GPS sample is. Stop rows show recorded events or the original timetable. The booking endpoint supplies personal estimates. For a service viewed without a booking, the existing stop-board calculation uses available timetable and driver data plus a fresh simulated sample when available. The student catalogue does not expose a separate service confirmation time. Estimates can therefore differ between views. An elapsed forecast alone never advances the bus.

At 390 px, the shorter illustration leaves space for departures. Search narrows long stop lists. Review shows the selected segment’s seat count, since whole-bus occupancy cannot prove a single seat is available for that journey. A promoted request expands inside its reservation. The notification sheet preserves paging and returns focus to the bell. At 1024 × 860 and 820 × 1180, the Driver view keeps scanning and passenger controls beside the hold countdown. Desktop timetable rows align warnings and actions, with transfer details available on demand.
