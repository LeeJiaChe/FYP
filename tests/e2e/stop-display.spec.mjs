import { expect, test } from "@playwright/test";

test("public stop board lists anonymous departures and refreshes a selected stop", async ({ page }) => {
  await page.goto("/stop-display");
  const selector = page.getByLabel("Select a stop");
  await expect(selector).toBeVisible();
  const boardingStop = selector.locator("option").filter({ hasText: "TAR UMT Gate 7 / East Campus" }).first();
  const id = await boardingStop.getAttribute("value");
  expect(id).toBeTruthy();
  await selector.selectOption(id);
  await expect(page.getByRole("heading", { name: "TAR UMT Gate 7 / East Campus" })).toBeVisible();
  const response = await page.request.get(`/api/public/stop-board?stopId=${id}`);
  expect(response.ok()).toBeTruthy();
  const board = await response.json();
  expect(board.services.length).toBeGreaterThan(0);
  expect(board.services.every((service) => service.status !== "CANCELLED" && service.status !== "ARRIVED")).toBeTruthy();
  expect(JSON.stringify(board)).not.toMatch(/studentId|driverId|tripId|bookingId|plateNumber|latitude|longitude/i);
  const refreshed = page.waitForResponse((res) => res.ok() && res.url().includes("/api/public/stop-board"));
  await page.getByRole("button", { name: "Refresh departures" }).click();
  await refreshed;
  await page.setViewportSize({ width: 320, height: 720 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test("an independent public display refreshes after an authorized Driver reports delay", async ({ browser, baseURL }) => {
  const publicPage = await browser.newPage();
  const driver = await browser.newContext({ baseURL });
  const student = await browser.newPage({ baseURL });
  try {
    const login = await driver.request.post("/api/auth/login", {
      headers: { origin: baseURL }, data: { emailOrStudentId: "driver2@tarumt.edu.my", password: "password123" },
    });
    expect(login.ok()).toBeTruthy();
    const { trips } = await (await driver.request.get("/api/trips")).json();
    const active = trips.find(({ status }) => status === "DEPARTED");
    expect(active).toBeTruthy();
    const stop = active.tripStops.find(({ position, actualDeparture }) => position > 0 && position < active.tripStops.length - 1 && !actualDeparture);
    expect(stop).toBeTruthy();
    await publicPage.goto("/stop-display");
    await publicPage.getByLabel("Select a stop").selectOption(stop.stopId);
    const row = publicPage.getByRole("article").filter({ hasText: active.lineCode.replaceAll("_", " ") }).filter({ hasText: active.tripStops.at(-1).stopName });
    await expect(row.first()).toBeVisible();
    await expect(row.getByText("Delayed", { exact: true })).toHaveCount(0);
    const updated = await driver.request.post(`/api/trips/${active.id}/progress`, {
      headers: { origin: baseURL }, data: { action: "SET_DELAY", delayMinutes: 12, reason: "Traffic" },
    });
    expect(updated.status(), await updated.text()).toBe(200);
    await expect(row.getByText("Delayed", { exact: true }).first()).toBeVisible({ timeout: 20_000 });
    expect((await publicPage.request.get("/api/notifications/mine")).status()).toBe(401);
    const signedIn = await student.request.post("/api/auth/login", {
      headers: { origin: baseURL }, data: { emailOrStudentId: "student7@student.tarc.edu.my", password: "password123" },
    });
    expect(signedIn.ok()).toBeTruthy();
    await student.goto("/student?view=track");
    await student.getByLabel("Choose a service").selectOption(active.id);
    await expect(student.getByRole("region", { name: "Service status" })).toContainText("Delay report +12 min");
    await expect(student.getByRole("region", { name: "Route progress" }).locator("time").nth(stop.position))
      .toHaveAttribute("datetime", stop.plannedArrival);
  } finally {
    await Promise.all([publicPage.close(), driver.close(), student.close()]);
  }
});
