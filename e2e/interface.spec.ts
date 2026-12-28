import { expect, test } from "@playwright/test";
import { cards, isWider, logIn } from "./helpers.ts";

const sizes = [
  { name: "phone", width: 360, height: 740, columns: 1 },
  { name: "tablet", width: 768, height: 1024, columns: 2 },
  { name: "laptop", width: 1280, height: 800, columns: 4 },
];

for (const { name, width, height, columns } of sizes) {
  test(`every page fits a ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await logIn(page, "admin");
    for (const path of ["/", "/items/40", "/post", "/activity", "/activity/posts", "/desk", "/admin", "/admin/lists", "/admin/audit"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      expect(await isWider(page), `${path} scrolls sideways`).toBe(false);
    }
    await page.goto("/");
    await expect(cards(page).first()).toBeVisible();
    const tops = await cards(page).evaluateAll((all) => all.map((card) => Math.round(card.getBoundingClientRect().top)));
    expect(tops.filter((top) => top === tops[0])).toHaveLength(columns);
  });
}

test("filters open from the bottom on phones", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/");
  await page.getByRole("button", { name: "Filters" }).click();
  const box = (await page.getByRole("dialog").boundingBox())!;
  expect(Math.round(box.y + box.height)).toBe(740);
  await page.getByRole("dialog").getByLabel("Category").selectOption("Keys");
  await page.getByRole("button", { name: "Show items" }).click();
  await expect(cards(page).first()).toContainText("keys");
});

test("typing quickly sends one search, not one per letter", async ({ page }) => {
  await page.goto("/");
  await expect(cards(page).first()).toBeVisible();
  const searches: string[] = [];
  page.on("request", (request) => request.url().includes("/api/items?") && searches.push(request.url()));
  await page.getByLabel("Search").pressSequentially("water bottle", { delay: 40 });
  await expect(page).toHaveURL(/q=water\+bottle/);
  await page.waitForLoadState("networkidle");
  expect(searches).toHaveLength(1);
});

test("photos far below the screen are not requested until scrolled near", async ({ page }) => {
  const asked = new Set<string>();
  page.on("request", (request) => request.url().includes("/photos/") && asked.add(new URL(request.url()).pathname));
  await page.setViewportSize({ width: 360, height: 640 });
  // Give each card its own photo address, because the demo items share drawings.
  await page.route("**/api/items", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    body.items.forEach((item: { photos: unknown[] }, i: number) => (item.photos = [{ card: `/photos/card-${i}`, full: "", width: 4, height: 3 }]));
    await route.fulfill({ json: body });
  });
  await page.goto("/");
  await expect(cards(page)).toHaveCount(24);
  await page.waitForTimeout(500);
  expect(asked).toContain("/photos/card-0");
  expect(asked).not.toContain("/photos/card-23");
  await cards(page).last().scrollIntoViewIfNeeded();
  await expect.poll(() => asked.has("/photos/card-23")).toBe(true);
});

test("skeletons show first, and nothing moves when the items arrive", async ({ page }) => {
  await page.addInitScript(() => {
    (window as never as { shift: number }).shift = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & { value: number })[]) (window as never as { shift: number }).shift += entry.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.route("**/api/**", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 600));
    await route.continue();
  });
  for (const path of ["/", "/items/40"]) {
    await page.goto(path);
    await expect(page.getByRole("status", { name: "Loading" })).toBeVisible();
    await expect(cards(page).first()).toBeVisible();
    await page.waitForLoadState("networkidle");
    const shift = await page.evaluate(() => (window as never as { shift: number }).shift);
    console.log(`layout shift on ${path}: ${shift.toFixed(4)}`);
    expect(shift).toBeLessThan(0.1);
  }
});

test("Load more adds the next items without repeats", async ({ page }) => {
  await page.goto("/");
  await expect(cards(page)).toHaveCount(24);
  await page.getByRole("button", { name: "Load more" }).click();
  await expect.poll(() => cards(page).count()).toBeGreaterThan(24);
  const numbers = await page.getByText(/^No\. \d+$/).allTextContents();
  expect(new Set(numbers).size).toBe(numbers.length);
});

test("every empty page says why, and what to do next", async ({ page }) => {
  await logIn(page, "admin");
  const nothing = { json: { items: [], nextCursor: null } };
  for (const address of ["**/api/items", "**/api/me/claims", "**/api/me/posts", "**/api/me/saves", "**/api/desk/claims*"]) {
    await page.route(address, (route) => route.fulfill(nothing));
  }
  const expected = [
    ["/", "Nothing has been handed in yet.", "Post a found item"],
    ["/activity/claims", "You have not claimed anything.", "Browse items"],
    ["/activity/posts", "You have not posted anything.", "Post a found item"],
    ["/activity/saved", "Save an item to find it here later.", "Browse items"],
    ["/desk", "Every claim has been decided.", ""],
  ];
  for (const [path, text, button] of expected) {
    await page.goto(path!);
    await expect(page.getByText(text!)).toBeVisible();
    if (button) await expect(page.locator("main").getByRole("link", { name: button })).toBeVisible();
  }
});

test("a failed load is shown as an error, with Try again", async ({ page }) => {
  await page.route("**/api/items", (route) => route.fulfill({ status: 500, json: { error: "Broken on purpose" } }));
  await page.goto("/");
  await expect(page.getByText("We could not load the items.")).toBeVisible();
  await page.unroute("**/api/items");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(cards(page)).toHaveCount(24);
});

test("the photo grows into the item page, unless motion is reduced", async ({ page }) => {
  await page.addInitScript(() => {
    const original = document.startViewTransition.bind(document);
    document.startViewTransition = ((update: never) => {
      const transition = original(update);
      void transition.ready.then(() => {
        const running = document.getAnimations().filter((a) => (a.effect as KeyframeEffect).pseudoElement?.includes("item-photo"));
        (window as never as { moving: number }).moving = running.length;
      });
      return transition;
    }) as never;
  });
  const moving = () => page.evaluate(() => (window as never as { moving?: number }).moving);
  await page.goto("/");
  await cards(page).first().getByRole("link").click();
  await expect(page).toHaveURL(/\/items\//);
  await expect.poll(moving).toBeGreaterThan(0);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await cards(page).first().getByRole("link").click();
  await expect(page).toHaveURL(/\/items\//);
  await expect.poll(moving).toBe(0);
});

test("pages are sent with Brotli, and the address bar cannot send people elsewhere", async ({ page }) => {
  const script = page.waitForResponse((response) => response.url().endsWith(".js"));
  await page.goto("/login?next=//example.org");
  expect((await script).headers()["content-encoding"]).toBe("br");
  await page.getByLabel("Email").fill("owner@example.com");
  await page.getByLabel("Password").fill("handback-demo");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL("http://localhost:3200/");
});
