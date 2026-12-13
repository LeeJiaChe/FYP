import { test, expect } from "@playwright/test";

test.describe("mobile sign-in before hydration", () => {
  test.use({ javaScriptEnabled: false });

  test("the server-rendered layout fits 320 px with browser scrollbars", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
    expect(await page.evaluate(() => {
      const { clientWidth, scrollWidth } = document.documentElement;
      return { clientWidth, scrollWidth };
    })).toEqual({ clientWidth: 320, scrollWidth: 320 });
  });
});

test("student core flow fits 320 px and keeps reservation confirmation keyboard operable", async ({ page }) => {
  const hydrationErrors = [];
  page.on("console", (entry) => {
    if (entry.type() === "error" && /hydrated|hydration/i.test(entry.text())) hydrationErrors.push(entry.text());
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("student1@student.tarc.edu.my");
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("navigation", { name: "Student mobile navigation" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => {
    const { clientWidth, scrollWidth } = document.documentElement;
    if (scrollWidth <= clientWidth) return null;
    const elements = [...document.body.querySelectorAll("*")]
      .filter((element) => element.getBoundingClientRect().right > clientWidth + .5)
      .slice(0, 12)
      .map((element) => element.getAttribute("class") || element.tagName);
    return { clientWidth, scrollWidth, elements };
  })).toBeNull();
  const notifications = page.getByRole("button", { name: /^Notifications/ });
  await notifications.click();
  const inbox = page.getByRole("region", { name: "Notifications" });
  await expect(inbox).toBeVisible();
  const inboxBounds = await inbox.boundingBox();
  expect(inboxBounds.x).toBeGreaterThanOrEqual(0);
  expect(inboxBounds.x + inboxBounds.width).toBeLessThanOrEqual(320);
  const sheet = page.getByRole("dialog", { name: "Notifications" });
  await expect(sheet.getByRole("button", { name: "Close dialog" })).toBeFocused();
  await sheet.getByRole("button", { name: "Close dialog" }).click();
  await expect(inbox).toBeHidden();
  await expect(notifications).toBeFocused();
  await page.getByRole("button", { name: "Book", exact: true }).click();
  const search = page.getByRole("searchbox", { name: "Search stops" });
  await search.fill("missing-stop");
  await page.getByRole("button", { name: "Show all stops" }).click();
  await expect(search).toHaveValue("");
  await search.fill("gate 7");
  await expect(page.getByRole("button", {name: "TAR UMT Gate 7 / East Campus", exact:true})).toBeVisible();
  await search.clear();
  const response = await page.request.get("/api/routes");
  const { routes } = await response.json();
  const route = routes[0];
  const stops = route.stops ?? route.routeStops.map((item) => item.stop.name);
  await page.getByLabel("From").selectOption({ label: stops[0] });
  await page.getByRole("combobox", { name: /Where are you going/ }).selectOption({ label: stops.at(-1) });
  await page.getByLabel("Date").selectOption({ index: 1 });
  const checkSeats = page.getByRole("button", { name: "Review journey" }).first();
  await checkSeats.click();
  const dialog = page.getByRole("dialog", { name: "Review your journey" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Close dialog" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(dialog.locator(":focus")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(checkSeats).toBeFocused();
  expect(hydrationErrors).toEqual([]);
});

test("student mobile chrome is invariant and tab changes reset the internal scroll viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("student1@student.tarc.edu.my");
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Sign in" }).click();

  const scrollViewport = page.locator(".student-content");
  const chromeGeometry = () => page.evaluate(() => {
    const header = document.querySelector(".student-shell > header");
    const navigation = document.querySelector(".student-mobile-nav");
    const labels = Array.from(navigation?.querySelectorAll("button > span:last-child") ?? []);
    const navigationButtons = Array.from(navigation?.querySelectorAll("button") ?? []);
    const navigationIcons = Array.from(navigation?.querySelectorAll("button svg") ?? []);
    const brandMark = header?.querySelector(".nav-brand-mark");
    return {
      headerHeight: header?.getBoundingClientRect().height,
      brandMark: brandMark ? { width: brandMark.getBoundingClientRect().width, height: brandMark.getBoundingClientRect().height } : null,
      navigationHeight: navigation?.getBoundingClientRect().height,
      navigationButtonHeights: navigationButtons.map((button) => button.getBoundingClientRect().height),
      navigationIconSizes: navigationIcons.map((icon) => ({ width: icon.getBoundingClientRect().width, height: icon.getBoundingClientRect().height })),
      labels: labels.map((label) => ({ text: label.textContent, height: label.getBoundingClientRect().height })),
      windowScrollY: window.scrollY,
    };
  });
  await expect(page.getByRole("navigation", { name: "Student mobile navigation" })).toBeVisible();
  const initialChrome = await chromeGeometry();

  await page.getByRole("button", { name: "Book", exact: true }).click();
  const response = await page.request.get("/api/routes");
  const { routes } = await response.json();
  const route = routes[0];
  const stops = route.stops ?? route.routeStops.map((item) => item.stop.name);
  await page.getByLabel("From").selectOption({ label: stops[0] });
  await page.getByRole("combobox", { name: /Where are you going/ }).selectOption({ label: stops.at(-1) });
  await page.getByLabel("Date").selectOption({ index: 1 });
  await expect(page.locator(".route-results .departure").first()).toBeInViewport();
  // A single departure can fit in full. Exercise scroll reset with the complete stop list.
  await page.getByLabel("From", { exact: true }).selectOption({ index: 0 });
  await scrollViewport.evaluate((element) => element.scrollTo({ top: element.scrollHeight }));
  await expect.poll(() => scrollViewport.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  expect(await chromeGeometry()).toEqual(initialChrome);

  await page.getByRole("navigation", { name: "Student mobile navigation" })
    .getByRole("button", { name: /Journeys/ }).click();
  await expect.poll(() => scrollViewport.evaluate((element) => element.scrollTop)).toBe(0);
  await scrollViewport.evaluate((element) => element.scrollTo({ top: element.scrollHeight, behavior: "auto" }));
  await page.getByRole("navigation", { name: "Student mobile navigation" })
    .getByRole("button", { name: "Track", exact: true }).click();
  await expect.poll(() => scrollViewport.evaluate((element) => element.scrollTop)).toBe(0);
  await page.getByRole("navigation", { name: "Student mobile navigation" })
    .getByRole("button", { name: "Account", exact: true }).click();
  await expect.poll(() => scrollViewport.evaluate((element) => element.scrollTop)).toBe(0);
  const accountRange = await scrollViewport.evaluate((element) => element.scrollHeight - element.clientHeight);
  expect(accountRange).toBe(0);
  expect(await chromeGeometry()).toEqual(initialChrome);

  for (const width of [320, 375, 430]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await chromeGeometry()).toEqual(initialChrome);
    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(hasHorizontalOverflow).toBe(false);
  }
});

for (const role of ["admin", "driver"]) {
  test(`${role} navigation and layout fit mobile, tablet and desktop widths`, async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email", { exact: true }).fill(role === "admin" ? "admin1@admin.tarc.edu.my" : "driver1@tarumt.edu.my");
    await page.getByLabel("Password").fill(role === "admin" ? "admin1" : "password123");
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL(new RegExp(`/${role}$`));
    expect((await page.request.get("/api/health")).ok()).toBeTruthy();

    for (const width of [320, 375, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 864 });
      if (role === "admin") {
        const menu = page.getByRole("button", { name: "Administration menu", exact: true });
        if (await menu.isVisible()) {
          await menu.click();
          const nav = page.getByRole("navigation", { name: "Administration sections" });
          await expect(nav).toBeVisible();
          await page.keyboard.press("Escape");
          await expect(menu).toBeFocused();
        } else {
          await expect(page.getByRole("navigation", { name: "Administration sections" })).toBeVisible();
        }
      } else {
        const nav = page.getByRole("navigation", { name: "Driver workspace" });
        await expect(nav).toBeVisible();
        const timetable = nav.getByRole("button", { name: "Timetable" });
        await timetable.focus();
        await page.keyboard.press("Enter");
        await expect(timetable).toHaveAttribute("aria-current", "page");
      }
      if (role === "driver") await expect(page.getByRole("heading", { name: "Timetable", exact: true })).toBeVisible();
      await expect.poll(() => page.evaluate(() => {
        const root = document.documentElement;
        if (root.scrollWidth <= root.clientWidth) return [];
        return [...document.querySelectorAll("main *")]
          .filter((node) => node.getBoundingClientRect().right > root.clientWidth + 1)
          .slice(0, 8).map((node) => node.getAttribute("class") ?? node.tagName);
      }), { message: `Elements overflowing at ${width}px` }).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${width}px`).toBe(true);
    }
  });
}

test("Home departure shortcuts prefill the real journey and support changing direction", async ({ page, baseURL }) => {
  const response = await page.request.post("/api/auth/login", {
    headers: { origin: baseURL },
    data: { emailOrStudentId: "student6@student.tarc.edu.my", password: "password123" },
  });
  expect(response.ok()).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/student");
  await page.getByRole("button", { name: "From campus", exact: true }).click();
  const first = page.locator(".service-list button").first();
  await expect(first).toBeVisible();
  const destination = await first.locator("strong").innerText();
  const time = await first.locator("time").getAttribute("datetime");
  await first.click();
  await expect(page.getByLabel("From", { exact: true })).toHaveValue("TAR UMT Gate 7 / East Campus");
  await expect(page.getByLabel("Where are you going?")).toHaveValue(destination);
  await expect(page.locator('article time[datetime="' + new Date(time).toISOString() + '"]')).toBeVisible();
  await page.getByRole("button", { name: "Swap stops" }).click();
  await expect(page.getByLabel("From", { exact: true })).toHaveValue(destination);
  await expect(page.getByLabel("Where are you going?")).toHaveValue("TAR UMT Gate 7 / East Campus");
});

test("a successful empty catalogue is distinct from a failed refresh", async ({page,baseURL}) => {
  // Student 6 can still be on board from the QR scenario. Student 9 has only a historical no-show.
  const login = await page.request.post("/api/auth/login", {
    headers: { origin: baseURL },
    data: { emailOrStudentId: "student9@student.tarc.edu.my", password: "password123" },
  });
  expect(login.ok()).toBe(true);
  const reservations = await page.request.get("/api/bookings/mine");
  expect(reservations.ok()).toBe(true);
  expect((await reservations.json()).bookings.map((row) => row.status)).toEqual(["NO_SHOW"]);
  let failed = false;
  await page.route(/\/api\/trips\??$/, route => route.fulfill(failed
    ? {status:503,json:{error:"Offline"}}
    : {json:{trips:[]}}));
  await page.goto("/student");
  await expect(page.getByText("No upcoming departures")).toBeVisible();
  await expect(page.getByRole("button",{name:"Where to?"})).toBeVisible();
  failed = true;
  await page.getByRole("button",{name:"Refresh departures"}).click();
  await expect(page.getByText("Departures unavailable. Refresh to try again.")).toBeVisible();
  await expect(page.getByText("No upcoming departures")).toHaveCount(0);
});
