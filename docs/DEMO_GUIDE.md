# Isolated campus shuttle demonstration

Start from a credential-free checkout. Use the pinned Node version and PostgreSQL 17 tools. The demo provisions and verifies a disposable private PostgreSQL cluster with scenario data and one local Socket.io scheduler. All times and capacities are synthetic. The sample TAR UMT route names are demonstration context.

```sh
npm ci
npx --no-install prisma generate
TEST_DATABASE_CONFIRM=FYP_BUS_INTEGRATION npm run demo:fixture
```

Open the printed loopback address. Use three separate browser profiles or contexts for Student, Driver and Admin. The verified fixture offers quick sign-in. [Demo accounts](../framework/DEMO_ACCOUNTS.md) lists the additional fixture identities. Open `/stop-display` in a fourth browser window without signing in.

## Visual review

On the login page, expand **Staff and demo access** if needed. Pick a quick account or use **Explore student scenarios** to fill the form, then press **Sign in**. The controls are available only in the guarded fixture. The fixture deliberately runs without Google credentials.

| Account | What to try |
| --- | --- |
| Student 6 | Start with no bookings. Choose an outbound Home departure to prefill Book, or use Where to? to start from a stop. |
| Student 1 | Open the next reservation and scroll through Journeys to a completed ride. A QR code is issued only during boarding at the pickup. |
| Student 2 | Compare the deduction and recovery in Account, then open the inbox. |
| Student 3 | Inspect credit restrictions and the pending standing request. |
| Students 4 and 5 | Open Journeys in separate profiles. Cancel Student 4's seat on the full PV13 trip and watch Student 5 move from waiting to a reservation. |
| Student 10 and Driver 1 | Start boarding in the driver profile, then open the student pass. Use the demo scan fallback or checked manual verification. |
| Admin Staff | Follow a review item from the dashboard, filter Timetable and monitor the active service. |

For a delayed service, select **Hospital ATM Tuanku Mizan** on the public board. The simulator and boarding gates use real elapsed time. Restart the private fixture for a fresh imminent departure.

## Six-minute walkthrough

1. As Student 6 in **Book**, use the campus stop and Wangsa Maju Section 2 on the current MYT day. Choose the imminent service and confirm. In **Journeys**, show the automatically assigned seat and scheduled pickup.
2. In Driver **Trip**, start boarding on the current duty. Use **Manifest** to show expected passengers. Use the sandbox token fallback in **Scan boarding pass** or use **Manual board** with explicit visual-card confirmation. Observe the successful admission, duplicate result and departure gate.
3. In Admin **Live Operations**, view recorded progress, the occupied segment and simulated telemetry. In **Timetable**, show the overdue outbound Jalan Genting Klang fixture and the continuing-service action.
4. On the public display, choose the campus stop and compare scheduled time, delayed service, anonymous seated or standing capacity and the update time.
5. In Admin **Students**, open a fixture account and show attributable credit and status history. Use the separate synthetic appeal if demonstrating restoration. Check the Student inbox in its own browser.

Stop with **Ctrl+C** in the terminal that started the fixture. This stops the loopback app, realtime process and private database. Rerun the same command to recreate the scenario.

## Extended verification scenarios

| Scenario | Reproducible path |
| --- | --- |
| Automatic assignment | Student Book → Review journey → Confirm Reservation, then the seat in Journeys. |
| Adjacent seat reuse | The Booking PostgreSQL suite assigns the same seat across adjacent legs and checks conflicting segments. |
| Waitlist promotion | The PV corridor fixture has a full complete journey. Join the queue with another fixture Student, then cancel a conflicting seat from its owner. The realtime E2E test demonstrates queue and reservation updates across independent browsers. |
| Standing admission and retry | Use a standing intent and the Driver manifest or signed pass. The PostgreSQL scenario fills standing capacity and retries the same request once capacity becomes available. |
| Early arrival and departure floor | Start the imminent origin within its 15-minute window or record an intermediate arrival before its pickup schedule. Departure stays unavailable until both the scheduled time and the two-minute dwell. |
| Delay with retained reservation | The active Wangsa inbound fixture reports synthetic traffic delay. Track that service or set a reasoned delay on an eligible Driver duty. |
| Unconfirmed origin | Admin Timetable shows an overdue outbound Jalan Genting Klang service. Use its reasoned continuing-service or cancellation action. |
| QR and manual admission | Two contexts exercise the boarding pass, Driver scan, manifest and physical-card confirmation. The fixture token verifies the signed credential. |
| No-show, recovery and appeal | The extended demo loads a synthetic past departure and deduction with two eligible recovery days. Sign in as fixture Student 2 or open the Admin Student record, then use the reasoned appeal workflow. |
| Compatible replacement | Before boarding, choose an eligible service with the 28-seat Bus. Edit the assignment to same-capacity `DEMO-SPARE` and give a reason. PostgreSQL verifies the preserved snapshot and incompatible rejection. |
| Cancellation or interruption | Cancel an unstarted service from Timetable. For interruption, board a fixture passenger before ending the active service. Check the reason, affected journey and inbox. PostgreSQL exercises completed, boarded and unboarded passengers together. |
| Stop display and multiple browsers | Open the public display, then use another browser to report a delay at an active service's upcoming stop. Wait for bounded refresh. Private views retain signed Trip invalidation. |

Several timing boundaries use integration tests so the presentation can avoid waiting for midnight or multi-hour expiry. Recorded clock controls stay within the tests. Institutional sign-in, physical cameras, email delivery, paid providers and hosted rollout require separate acceptance.
