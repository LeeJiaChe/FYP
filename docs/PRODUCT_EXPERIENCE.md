# Product experience and browser audit

Round 1 Chromium screenshots were taken from candidate `32d9da7e03b1fcf9f3e25e181f47ab5ad9b57aa1` in disposable fixtures. The Student overview led with an oversized greeting and branded illustration while the next action was lower on the page. The Driver overview had an unstructured assignment block. Admin used a consistent sidebar but placed lower-priority information in prominent cards. The public display URL was absent.

| Surface | Round 2 design |
| --- | --- |
| Student | Compact phone-first home with one primary journey action. Use the same Book, Journeys, Track and Account navigation on wider screens. A booked journey leads to its stop-specific ETA, with destination priority after check-in. |
| Driver | A tablet-first operating sheet pairs the current or next stop and timing with a single primary action. The route worklist stays secondary. QR scanning, physical-card confirmation and confirmation before departure or completion remain accessible. |
| Admin | Keep the desktop navigation and reduce prominent card styling. Surface services requiring confirmation or staffing. Students use a bounded search and a side-by-side record on wide screens. Timetable actions and audit history use existing operational data. |
| Public display | Use a full-screen departure board with stop selection and separate scheduling, estimate, service and freshness signals. On narrow screens each departure stacks into a readable row. |

Use the existing system typography, shared Light/Dark preference, neutral surfaces, restrained blue actions and a thin maroon brand accent. Keep clear focus indicators, semantic warning/error states and the existing reduced-motion preference. Use tabular numbers where times and counts must line up. A loading or failed projection has its own state and can be refreshed without replacing server state.

Before and after screenshots are generated from local synthetic sessions and stored under `test-results/round2-before/` and `test-results/round2-after/`. These files stay outside the review branch. The regression suite and manual exploration use repository-pinned Chromium when the configured Playwright MCP distribution cannot launch.
