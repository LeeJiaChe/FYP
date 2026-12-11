export type ServiceStatus = "Boarding" | "Unconfirmed" | "Unavailable" | "Delayed" | "Operating" | "Scheduled";

export interface StopBoard {
  stops: { id: string; name: string }[];
  selected: string | null;
  updatedAt: string;
  services: {
    destination: string;
    line: string;
    direction: "INBOUND" | "OUTBOUND";
    status: ServiceStatus;
    scheduledAt: string;
    estimateAt: string | null;
    source: "SIMULATED" | "TIMETABLE" | null;
    sampledAt: string | null;
    capacity: { seated: number; standing: number } | null;
  }[];
}
