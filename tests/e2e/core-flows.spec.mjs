import { test, expect } from "@playwright/test";

const mytServiceDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kuala_Lumpur",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

async function login(page, identity, password = "password123") {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(identity);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/(?:student|driver|admin)$/);
}

async function openJourney(page, routeName, boardingStop) {
  await page.getByRole("button", { name: "Book Shuttle" }).click();
  const response = await page.request.get("/api/routes");
  const { routes } = await response.json();
  const route = routes.find((item) => item.name === routeName);
  const stops = route.stops ?? route.routeStops.map((item) => item.stop.name);
  await page.getByLabel("From").selectOption({ label: boardingStop?.stopName ?? stops[0] });
  await page.getByRole("combobox", { name: /Where are you going/ }).selectOption({ label: stops.at(-1) });
  const boardingTime = boardingStop ? new Date(boardingStop.plannedDeparture) : null;
  await page.getByLabel("Date").selectOption(boardingTime ? mytServiceDate.format(boardingTime) : { index: 1 });
  const departures = page.getByRole("article").filter({ hasText: routeName });
  const departure = boardingTime
    ? departures.filter({ has: page.locator(`time[datetime="${boardingTime.toISOString()}"]`) })
    : departures.first();
  await departure.getByRole("button", { name: "Review journey" }).click();
  await expect(page.getByRole("dialog", { name: "Review your journey" })).toBeVisible();
}

async function selectOptionContaining(select, text) {
  const value = await select.locator("option").filter({ hasText: text }).getAttribute("value");
  if (!value) throw new Error(`No option containing "${text}"`);
  await select.selectOption(value);
}

test("fresh seed exposes the ten canonical directional routes without retired placeholders", async ({ page }) => {
  await login(page, "admin1@admin.tarc.edu.my", "admin1");
  const response = await page.request.get("/api/admin/routes");
  expect(response.ok()).toBeTruthy();
  const { routes } = await response.json();
  expect(routes).toHaveLength(10);
  expect(routes.map((route) => route.name).sort()).toEqual([
    "Jalan Genting Klang → TAR UMT",
    "Melati Utama → TAR UMT",
    "PV10/PV12/PV13 corridor → TAR UMT",
    "TAR UMT → Jalan Genting Klang",
    "TAR UMT → Melati Utama",
    "TAR UMT → PV10/PV12/PV13 corridor",
    "TAR UMT → Teratai Residency",
    "TAR UMT → Wangsa Maju Section 2",
    "Teratai Residency → TAR UMT",
    "Wangsa Maju Section 2 → TAR UMT",
  ]);
  for (const route of routes) {
    expect(route.routeStops.length).toBeGreaterThanOrEqual(2);
    expect(route.routeStops.map((stop) => stop.position)).toEqual(
      route.routeStops.map((_, position) => position),
    );
  }
  expect(JSON.stringify(routes)).not.toMatch(/Internal Ring|Block [3-6]|PV15|PV16/);

  const tripsResponse = await page.request.get("/api/trips");
  expect(tripsResponse.ok()).toBeTruthy();
  const { trips } = await tripsResponse.json();
  expect(trips.length).toBeGreaterThanOrEqual(13);
  const now = Date.now();
  expect(trips.some((trip) =>
    trip.status === "NOT_STARTED" &&
    new Date(trip.departureTime).getTime() >= now &&
    new Date(trip.departureTime).getTime() <= now + 15 * 60_000,
  )).toBeTruthy();
  const trackingTrip = trips.find((trip) => trip.status === "DEPARTED");
  expect(trackingTrip).toBeTruthy();
  const locationResponse = await page.request.get(`/api/trips/${trackingTrip.id}/location`);
  expect(locationResponse.ok()).toBeTruthy();
  const { location } = await locationResponse.json();
  expect(location?.source).toBe("SIMULATED");
});

test("student reserves a journey and the driver verifies its QR pass exactly once", async ({ browser }) => {
  const page = await browser.newPage();
  await login(page, "student6@student.tarc.edu.my");
  await openJourney(page, "TAR UMT → Wangsa Maju Section 2");
  await expect(page.getByText("A numbered seat will be assigned for your entire journey.")).toBeVisible();
  await page.getByRole("button", { name: "Confirm Reservation" }).click();

  await expect(page.getByText("Seat confirmed", { exact: true })).toBeVisible();
  await expect(page.getByText(/Your QR code appears when boarding opens/)).toBeVisible();
  const bookingArticle = page.getByRole("article").filter({ hasText: "TAR UMT → Wangsa Maju Section 2" });
  await expect(bookingArticle).toBeVisible();
  await bookingArticle.getByRole("button", { name: "View reservation" }).click();
  const earlyPass = page.getByRole("dialog", { name: /Reserved Boarding Pass/ });
  await expect(earlyPass.getByText("Boarding is closed at your stop")).toBeVisible();
  await expect(earlyPass.getByRole("img")).toHaveCount(0);
  await earlyPass.getByRole("button", { name: "Close dialog" }).click();

  const admin = await browser.newPage();
  await login(admin, "admin1@admin.tarc.edu.my", "admin1");
  await admin.getByRole("button", { name: "Live Operations", exact: true }).click();
  const monitor = admin.getByLabel(/Select Active Trip to Monitor/);
  const boardingService = monitor.locator("option").filter({ hasText: "TAR UMT → Wangsa Maju Section 2" });
  await expect(boardingService).toHaveCount(0);

  const driver = await browser.newPage();
  await login(driver, "driver1@tarumt.edu.my");
  await expect(driver.getByText("Current assignment", { exact: true })).toBeVisible();
  await expect(driver.getByText("TAR UMT → Wangsa Maju Section 2", { exact: true }).first()).toBeVisible();
  await expect(driver.getByRole("heading", { name: "Trip not started" })).toBeVisible();
  await driver.getByRole("button", { name: "Start boarding" }).click();
  await expect(driver.getByRole("heading", { name: /Current stop: TAR UMT Gate 7 \/ East Campus/ })).toBeVisible();
  await expect(boardingService).toHaveCount(1, { timeout: 18_000 });
  await monitor.selectOption(await boardingService.getAttribute("value"));

  // A departure seeded five minutes ahead can be tomorrow in MYT.
  // Wait for actual boarding at the origin before requesting a standing pass.
  const standing = await browser.newPage();
  await login(standing, "student8@student.tarc.edu.my");
  await openJourney(standing, "TAR UMT → Wangsa Maju Section 2");
  const standingToken = standing.waitForResponse((response) => response.url().endsWith("/pass"));
  await standing.getByRole("button", { name: "Generate Walk-in Pass" }).click();
  const walkIn = await (await standingToken).json();

  const tokenResponse = page.waitForResponse((response) => response.url().endsWith("/qr-token"));
  await page.getByRole("button", { name: /Reserved Pass/ }).click();
  const { token } = await (await tokenResponse).json();
  await expect(page.getByRole("dialog", { name: /Reserved Boarding Pass/ })).toBeVisible();
  await expect(page.getByText("Reserved Boarding", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy demo token" })).toBeVisible();
  await expect.poll(() => page.getByRole("img", { name: "Reserved Boarding QR code" })
    .evaluate((image) => image.complete && image.naturalWidth > 0)).toBe(true);

  await driver.getByRole("button", { name: "Scan boarding pass" }).click();
  const scanner = driver.getByRole("dialog", { name: "Boarding Pass Scanner" });
  const submitToken = async (credential = token) => {
    await scanner.getByText("Development / Demo fallback: paste pass token").click();
    await scanner.getByLabel("Development token fallback").fill(credential);
    await scanner.getByRole("button", { name: "Validate fallback token" }).click();
  };
  await submitToken();
  await expect(scanner.getByText("Boarding recorded", { exact: true })).toBeVisible();
  await scanner.getByRole("button", { name: "Continue scanning" }).click();
  await submitToken();
  await expect(scanner.getByText("Already boarded", { exact: true })).toBeVisible();
  await expect(scanner.getByText("Boarding recorded", { exact: true })).toHaveCount(0);
  await expect(admin.getByRole("term").filter({ hasText: "Checked-in" }).locator("..").getByRole("definition")).toHaveText("1");
  await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 18_000 });
  await expect(page.getByText("Boarded via QR")).toBeVisible();
  await expect(page.getByText(/Your QR code appears when boarding opens/)).toHaveCount(0);
  await expect(page.getByText("Drop-off at Wangsa Maju Section 2")).toBeVisible();
  await page.getByRole("button", { name: "Exit Pass" }).click();
  const exit = page.getByRole("dialog", { name: "Exit / Alighting Pass" });
  await expect(exit.getByText(/exit scan at your destination/)).toBeVisible();
  await expect(exit.getByText("Seat 2")).toBeVisible();
  await expect(exit.getByText("Standing request")).toHaveCount(0);
  await scanner.getByRole("button", { name: "Continue scanning" }).click();
  await submitToken(walkIn.token);
  await expect(scanner.getByText("Boarding recorded", { exact: true })).toBeVisible();
  await expect(standing.getByText("Standing · On board")).toBeVisible({ timeout: 18_000 });
  await expect(standing.getByText(/Boarding not guaranteed/)).toHaveCount(0);
  await scanner.getByRole("button", { name: "Close dialog" }).click();
  for (const portal of [driver, admin]) {
    await portal.getByRole("button", { name: "Timetable", exact: true }).click();
    const trip = portal.getByRole("article").filter({ hasText: "TAR UMT → Wangsa Maju Section 2" }).first();
    await expect(trip).toContainText("Boarded 2");
  }
  await standing.close();
  await admin.close();
  await driver.close();
  await page.close();
});

test("student joins a deterministic full-journey waitlist through the UI", async ({ page }) => {
  await login(page, "student7@student.tarc.edu.my");
  await openJourney(page, "TAR UMT → PV10/PV12/PV13 corridor");
  await expect(page.getByText("No single seat is free across this complete journey.")).toBeVisible();
  await page.getByRole("button", { name: "Join Waitlist" }).click();
  await expect(page.getByText("Waitlist · In the queue")).toBeVisible();
  await expect(page.getByRole("article").filter({ hasText: "TAR UMT → PV10/PV12/PV13 corridor" })).toBeVisible();
  await expect(page.getByText(/Queue position: #\d+ for this trip/)).toBeVisible();
});

test("student creates a non-guaranteed Walk-in Pass through the UI", async ({ page }) => {
  await login(page, "student8@student.tarc.edu.my");
  const response = await page.request.get("/api/trips");
  expect(response.ok()).toBeTruthy();
  const { trips } = await response.json();
  const activeTrip = trips.find((trip) => trip.status === "DEPARTED" && trip.routeName === "Wangsa Maju Section 2 → TAR UMT");
  expect(activeTrip).toBeDefined();
  // The first intermediate stop of the active fixture is still serviceable across MYT midnight.
  await openJourney(page, activeTrip.routeName, activeTrip.tripStops[1]);
  await page.getByRole("button", { name: "Generate Walk-in Pass" }).click();
  await expect(page.getByRole("dialog", { name: /Walk-in Boarding Pass/ })).toBeVisible();
  await expect(
    page.getByText(/Boarding not guaranteed/),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy demo token" })).toBeVisible();
});

test("assigned driver starts boarding and performs a real manual boarding mutation", async ({ page }) => {
  await login(page, "driver1@tarumt.edu.my");
  await expect(page.getByText("Current assignment", { exact: true })).toBeVisible();
  await expect(page.getByText("TAR UMT → Wangsa Maju Section 2", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: /Manifest/ }).click();
  await page.getByText("All passengers", { exact: true }).click();
  await expect(page.getByRole("group").getByText("E2E Boarding Student", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Trip", exact: true }).click();
  const startBoarding = page.getByRole("button", { name: "Start boarding" });
  if (await startBoarding.isVisible()) await startBoarding.click();
  await expect(page.getByRole("heading", { name: /Current stop: TAR UMT Gate 7 \/ East Campus/ })).toBeVisible();
  await page.getByRole("button", { name: /Manifest/ }).click();
  const passenger = page.getByRole("article").filter({ hasText: "E2E Boarding Student" }).first();
  await passenger.getByRole("button", { name: "Manual board" }).click();
  const cardCheck = page.getByRole("dialog", { name: "Confirm identity card" });
  await expect(cardCheck.getByRole("button", { name: "Confirm manual boarding" })).toBeDisabled();
  await cardCheck.getByRole("checkbox", { name: "I visually checked the physical student card" }).check();
  await cardCheck.getByRole("button", { name: "Confirm manual boarding" }).click();
  await expect(page.getByRole("article").filter({ hasText: "E2E Boarding Student" }).filter({ visible: true }).getByText("On board", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Trip", exact: true }).click();
  await page.getByRole("button", { name: /Scan boarding pass/ }).click();
  await expect(page.locator("video")).toBeVisible();
  await expect(page.getByText("Development / Demo fallback")).toBeVisible();
});

test("student appeal submission and admin approval complete through visible workflows", async ({ browser }) => {
  const admin = await browser.newPage();
  await login(admin, "admin1@admin.tarc.edu.my", "admin1");
  await admin.getByRole("button", { name: /^Appeals\b/ }).click();
  const student = await browser.newPage();
  await login(student, "student9@student.tarc.edu.my");
  await student.getByRole("button", { name: /^Account$/ }).click();
  await expect(student.getByText(/^85\s*\/100$/)).toBeVisible();
  await student.getByRole("main").getByRole("button", { name: "Submit Appeal" }).click();
  const appealDialog = student.getByRole("dialog", { name: "Appeal penalty" });
  await appealDialog.getByLabel("Explanation / Medical Reason *").fill(
    "Phase 9.5 deterministic browser appeal for an operational exception.",
  );
  await appealDialog.getByRole("button", { name: "Submit Appeal" }).click();
  await expect(student.getByText("Appealed", { exact: true })).toBeVisible();
  await student.close();

  await admin.getByRole("button", { name: /E2E Appeal Student/ }).click({ timeout: 22_000 });
  await admin.getByLabel("Review comment").fill("Approved in deterministic E2E.");
  await admin.getByRole("button", { name: /Approve and restore credit/ }).click();
  await expect(admin.getByText("Appeal approved", { exact: true })).toBeVisible();
  await expect(admin.getByRole("button", { name: "Reject appeal" })).toHaveCount(0);
  await expect(admin.getByRole("button", { name: /Approve and restore credit/ })).toHaveCount(0);
  await admin.close();

  const result = await browser.newPage();
  await login(result, "student9@student.tarc.edu.my");
  await result.getByRole("button", { name: /^Account$/ }).click();
  await expect(result.getByText(/^100\s*\/100$/)).toBeVisible();
  await expect(result.getByText("Overturned", { exact: true })).toBeVisible();
  await expect(result.getByText("Approved in deterministic E2E.")).toBeVisible();
  await result.close();
});

test("admin schedules a valid Trip and sees its generated snapshot projection", async ({ page }) => {
  await login(page, "admin1@admin.tarc.edu.my", "admin1");
  await page.getByRole("button", { name: "Timetable" }).click();
  await page.getByRole("button", { name: "Schedule Trip" }).click();
  const form = page.getByRole("dialog", { name: "Schedule new Trip" });
  await selectOptionContaining(form.getByLabel("Service Line"), "PV_CORRIDOR");
  await selectOptionContaining(form.getByLabel("Direction / Route"), "PV10/PV12/PV13 corridor → TAR UMT");
  await selectOptionContaining(form.getByLabel("Bus", { exact: true }), "TAR-1002");
  await selectOptionContaining(form.getByLabel("Driver", { exact: true }), "Tan Boon Driver");
  const departure = new Date(Date.now() + 72 * 60 * 60 * 1_000);
  const malaysiaTimestamp = new Date(departure.getTime() + 8 * 60 * 60_000);
  const local = malaysiaTimestamp.toISOString().slice(0, 16);
  await form.getByLabel("Departure Time").fill(local);
  await form.getByRole("button", { name: "Schedule Trip" }).click();

  const scheduled = page.getByRole("article").filter({ hasText: "PV10/PV12/PV13 corridor → TAR UMT" }).last();
  await expect(scheduled.getByText(/TAR-1002 · Tan Boon Driver/)).toBeVisible();
  await expect(scheduled.getByText(/28 seated \+ 12 standing/)).toBeVisible();
});

test("persisted GPS remains explicitly simulated and never timetable-derived", async ({ page }) => {
  await login(page, "student1@student.tarc.edu.my");
  await page.getByRole("button", { name: "Track", exact: true }).click();
  const select = page.getByLabel("Choose a service");
  const trackTrip = select.locator("option").filter({ hasText: /Wangsa Maju Section 2 → TAR UMT.*· Live/ });
  const tripId = await trackTrip.getAttribute("value");
  expect(tripId).toBeTruthy();
  const subscription = page.waitForResponse((response) =>
    response.url().endsWith("/api/realtime/subscription") &&
    response.request().postDataJSON()?.tripId === tripId);
  await select.selectOption(tripId);
  await expect(page.getByText("Simulated GPS / Prototype", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Latest sample", { exact: true })).toBeVisible();
  const route = page.getByRole("region", { name: "Route progress" });
  await expect(route.locator('[aria-current="step"]')).toContainText("Hospital ATM Tuanku Mizan");
  await expect(route.getByText("Departed", { exact: true })).toBeVisible();
  await expect(route.getByText("Sched. arr.", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("region", { name: "Service status" })).not.toContainText("Delay report");
  expect((await subscription).status()).toBe(200);
});

test("only persistent Light and Dark appearance modes remain readable", async ({ page }) => {
  await login(page, "student1@student.tarc.edu.my");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  const lightColors = await page.locator("body").evaluate((body) => ({
    background: getComputedStyle(body).backgroundColor,
    foreground: getComputedStyle(body).color,
  }));
  expect(lightColors.background).not.toBe(lightColors.foreground);

  await expect(page.getByRole("region", { name: "Current or next journey arrival estimate" })
    .getByText("Schedule Estimate", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Switch to Dark Mode" }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const darkColors = await page.locator("body").evaluate((body) => ({
    background: getComputedStyle(body).backgroundColor,
    foreground: getComputedStyle(body).color,
  }));
  expect(darkColors.background).not.toBe(darkColors.foreground);
  expect(darkColors.background).not.toBe(lightColors.background);
  await expect(page.getByText(/System|Ocean|Forest|Sunset|Midnight/)).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Current or next journey arrival estimate" })
    .getByText("Schedule Estimate", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Switch to Light Mode" }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(page.getByRole("region", { name: "Current or next journey arrival estimate" })
    .getByText("Schedule Estimate", { exact: true }).first()).toBeVisible();
});

test("opening profile completion without a Google session shows a recovery link", async ({ page, baseURL }) => {
  const failedRequests = [];
  page.on("response", (response) => {
    if (response.status() >= 400 && new URL(response.url()).origin === baseURL) {
      failedRequests.push(response.url());
    }
  });

  await page.goto("/register/complete");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Student onboarding has expired");
  await expect(page.getByRole("link", { name: "Continue with Google" })).toHaveAttribute("href", "/register");
  expect(failedRequests).toEqual([]);
});

test("public email recovery yields the same response for known and unknown fixture accounts with mail disabled", async ({ request, baseURL }) => {
  const requestReset = (email) => request.post("/api/auth/forgot-password", {
    headers: { origin: baseURL },
    data: { email },
  });
  const known = await requestReset("driver1@tarumt.edu.my");
  const unknown = await requestReset("missing-staff@example.test");
  expect(known.status()).toBe(200);
  expect(unknown.status()).toBe(200);
  const publicBody = await known.json();
  expect(Object.keys(publicBody)).toEqual(["message"]);
  expect(await unknown.json()).toEqual(publicBody);
});
