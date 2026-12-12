# Operations analytics

The dashboard uses deterministic evidence from the prototype. The selected MYT range uses each Trip's scheduled origin departure, with an inclusive start and exclusive end. Line and direction filters use the same Trip population for summaries and drilldowns. Outbound originates at the configured campus. Inbound ends there.

| Metric | Evidence and denominator |
| --- | --- |
| Seats issued | Durable reservation records, including allocations subsequently cancelled. A Student who cancels and rebooks can have more than one seat issued. Ridership and terminal demand deduplicate per Student and Trip. |
| Actual boarded ridership | Reserved check-in and admitted Walk-in evidence count once per Student and Trip. Interrupted riders count as boarded. Completed and interrupted outcomes have separate counts. |
| Reserved seat-segment utilization | Retained reserved claims divided by the seated capacity summed across all operated segments. Historic allocations released before service may lack reconstructable segment claims. |
| Inferred occupancy | Boarded riders attributed to segments with actual departures along their intended journey, bounded by recorded alighting. The denominator uses seated plus standing capacity on those segments. |
| Capacity-caused unserved demand | Once per Student and Trip with an explicit boarding-capacity expiry or finalized FULL Walk-in outcome. Boarding takes precedence. Explicit final standing rejection takes priority for category attribution if both channels apply. |
| Withdrawn, restricted and service-caused demand | Explicit voluntary, account, credit, conflicting entitlement and service outcome reasons. Repeated attempts and actual boarded journeys are excluded from final demand counts. |
| Waitlist promotion rate | Promoted divided by promoted plus expired. Voluntary leaves, current waits and cancellations are outside the denominator. The capacity shortage metric filters the expiry reasons separately. |
| Reserved attendance | Attendance outcomes require boarding or definitive no-show evidence. Distinguish chargeable penalties, late-promotion exemptions and corrected or overturned outcomes. |
| Origin departure | For measured departures, planned through five minutes after is on time. Earlier is early. Later is delayed. Mean delay uses measured departures with early deviations clamped at zero. |
| Fleet service hours | Sum actual origin departure to terminal arrival on completed Trips with both timestamps, grouped by Bus. |

Administrative cleanup has its own exclusion count. Legacy outcomes without a capacity reason are disclosed and excluded from capacity-caused demand. Missing denominators yield an insufficient-data state. The time-bucket, origin–destination and fleet views reuse normalized passenger outcomes.

The optional Admin Gemini view reads bounded aggregate evidence only when explicitly configured. It can explain evidence and suggest a filter. Deterministic application code remains authoritative for metrics and operations. [Operations Intelligence configuration](OPERATIONS_INTELLIGENCE.md)
