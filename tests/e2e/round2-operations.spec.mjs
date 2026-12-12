import { expect, test } from "@playwright/test";

async function signIn(page, identity, password = "password123") {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(identity);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/(?:student|driver|admin)$/);
}

test("Admin corrects an isolated arrival and the server rejects stale and unauthorized correction requests", async ({ browser, baseURL }) => {
  const driver = await browser.newPage();
  const admin = await browser.newPage();
  try {
    await signIn(driver, "driver2@tarumt.edu.my");
    await signIn(admin, "admin1@admin.tarc.edu.my", "admin1");
    const { trips } = await (await driver.request.get("/api/trips")).json();
    const trip = trips.find(({ status }) => status === "DEPARTED");
    expect(trip).toBeTruthy();
    await driver.getByRole("button", { name: "Arrive next stop" }).click();
    const arrival = driver.getByRole("dialog");
    await arrival.getByRole("button", { name: /^Confirm/ }).click();
    const manifestPath = `/api/trips/${trip.id}/manifest`;
    await expect.poll(async () => (await (await driver.request.get(manifestPath)).json()).currentStop?.position).toBe(1);
    const { currentStop } = await (await driver.request.get(manifestPath)).json();
    const correction = {
      action: "CORRECT_ARRIVAL", stopId: currentStop.id, expectedArrival: currentStop.actualArrival,
      reason: "Operator selected arrival before reaching the stop.", confirmed: true,
    };
    const path = `/api/trips/${trip.id}/progress`;
    expect((await driver.request.post(path, { headers: { origin: baseURL }, data: correction })).status()).toBe(403);
    await admin.getByRole("button", { name: "Timetable", exact: true }).click();
    await admin.getByRole("article").filter({ hasText: trip.routeName }).getByRole("button", { name: "Correct arrival" }).click();
    const dialog = admin.getByRole("dialog", { name: "Correct recorded arrival" });
    await dialog.getByLabel("Reason").fill(correction.reason);
    await dialog.getByLabel("I confirm this was a mistaken arrival").check();
    await dialog.getByRole("button", { name: "Confirm arrival correction" }).click();
    await expect(admin.getByText(/original event was retained in the audit history/)).toBeVisible();
    await expect(driver.getByRole("button", { name: "Arrive next stop" })).toBeVisible({ timeout: 15_000 });
    expect((await admin.request.post(path, { headers: { origin: baseURL }, data: correction })).status()).toBe(409);
  } finally {
    await Promise.all([driver.close(), admin.close()]);
  }
});

test("Student directory is private and reasoned correction updates a second browser's personal inbox", async ({ browser }) => {
  const student = await browser.newPage();
  const admin = await browser.newPage();
  try {
    await signIn(student, "student2@student.tarc.edu.my");
    await signIn(admin, "admin1@admin.tarc.edu.my", "admin1");
    await student.goto("/student?view=account");
    expect((await student.request.get("/api/admin/students")).status()).toBe(403);
    await student.getByRole("button", { name: /^Notifications/ }).click();
    const reason = "The synthetic service operator reported a mistaken attendance outcome.";
    await admin.getByRole("button", { name: "Students", exact: true }).click();
    await admin.getByLabel("Name or Student ID").fill("student");
    await admin.getByRole("button", { name: "Search", exact: true }).click();
    const account = await (await student.request.get("/api/auth/me")).json();
    await admin.getByLabel("Name or Student ID").fill(account.user.name);
    await admin.getByRole("button", { name: "Search", exact: true }).click();
    await admin.getByRole("button", { name: new RegExp(account.user.name) }).click();
    await admin.getByRole("button", { name: "Correct penalty" }).click();
    const dialog = admin.getByRole("dialog", { name: "Correct a penalty" });
    await dialog.getByLabel("Reason").fill(reason);
    await dialog.getByRole("button", { name: "Confirm change" }).click();
    await expect(admin.getByText("Penalty corrected and credit reconciled.")).toBeVisible();
    await admin.getByText("Credit history", { exact: true }).click();
    await expect(admin.getByText(new RegExp("operator correction", "i"))).toBeVisible();
    await student.evaluate(() => window.dispatchEvent(new Event("online")));
    const inbox = student.getByRole("region", { name: "Notifications" });
    await expect(inbox.getByText(new RegExp(reason))).toBeVisible({ timeout: 18_000 });
    await inbox.getByRole("button", { name: /Mark all read/i }).click();
    await expect(student.getByRole("button", { name: "Notifications", exact: true })).toBeVisible();
    await admin.getByRole("button", { name: "Suspend account" }).click();
    const suspension = admin.getByRole("dialog", { name: "Suspend student" });
    await suspension.getByLabel("Reason").fill("Synthetic account status review.");
    await suspension.getByRole("button", { name: "Confirm change" }).click();
    await expect(admin.getByRole("button", { name: "Reactivate account" })).toBeVisible();
    expect((await student.request.get("/api/auth/me")).status()).toBe(401);
    await admin.getByRole("button", { name: "Reactivate account" }).click();
    const reactivation = admin.getByRole("dialog", { name: "Reactivate student" });
    await reactivation.getByLabel("Reason").fill("Synthetic student review completed.");
    await reactivation.getByRole("button", { name: "Confirm change" }).click();
    await expect(admin.getByRole("button", { name: "Suspend account" })).toBeVisible();
    await admin.getByText("Account status history", { exact: true }).click();
    await expect(admin.getByText(/Synthetic student review completed/)).toBeVisible();
  } finally {
    await Promise.all([student.close(), admin.close()]);
  }
});
