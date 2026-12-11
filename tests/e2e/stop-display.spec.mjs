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
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
