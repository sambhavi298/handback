import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { cards, logIn } from "./helpers.ts";

test("one item goes from post to return", async ({ browser }) => {
  const title = `Red scarf ${Date.now()}`;
  const open = async () => (await browser.newContext()).newPage();
  const [finder, owner, desk] = [await open(), await open(), await open()];

  await logIn(finder, "finder");
  await finder.goto("/post");
  await finder.getByLabel("What did you find?").fill(title);
  await finder.getByLabel("Category").selectOption("Clothing");
  await finder.getByLabel("Where was it?").selectOption("Library");
  const photo = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: "#a33" } }).jpeg().toBuffer();
  await finder.getByLabel("Add photo").setInputFiles({ name: "scarf.jpg", mimeType: "image/jpeg", buffer: photo });
  await expect(finder.getByAltText("Your photo 1")).toBeVisible();
  await finder.getByLabel("Hidden detail").fill("A name tag that says Mira");
  await finder.getByRole("button", { name: "Post item" }).click();
  await expect(finder.getByRole("heading", { name: title })).toBeVisible();
  await expect(finder.getByAltText(`${title}, photo 1 of 1`)).toBeVisible();
  const address = finder.url();

  // The owner makes a new account on the way to claiming it.
  await owner.goto(address);
  await owner.getByRole("link", { name: "Log in to claim" }).click();
  await owner.getByRole("link", { name: "Create an account" }).click();
  await owner.getByLabel("Name").fill("Mira");
  await owner.getByLabel("Email").fill(`mira${Date.now()}@example.com`);
  await owner.getByLabel("Password").fill("a long enough password");
  await owner.getByRole("button", { name: "Create account" }).click();
  await expect(owner).toHaveURL(address);
  await expect(owner.getByText("name tag")).toHaveCount(0);
  await owner.getByRole("button", { name: "Claim this item" }).click();
  await owner.getByLabel("How can you prove it is yours?").fill("There is a tag with my name, Mira");
  await owner.getByRole("button", { name: "Send claim" }).click();
  await expect(owner.getByText("Your claim is with the desk")).toBeVisible();

  await logIn(desk, "desk");
  await desk.goto("/desk");
  const row = desk.getByRole("listitem").filter({ hasText: title });
  await expect(row).toContainText("There is a tag with my name, Mira");
  await expect(row).toContainText("A name tag that says Mira");
  await row.getByRole("button", { name: "Approve" }).click();
  await desk.getByRole("dialog").getByRole("button", { name: "Approve" }).click();
  await expect(desk.getByText("Claim approved.")).toBeVisible();

  await owner.goto("/activity");
  await expect(owner.getByText("Collect from the desk by")).toBeVisible();

  await desk.getByRole("link", { name: "Ready for pickup" }).click();
  await desk.getByRole("listitem").filter({ hasText: title }).getByRole("button", { name: "Mark as returned" }).click();
  await desk.getByRole("dialog").getByRole("button", { name: "Mark as returned" }).click();
  await expect(desk.getByText("Item returned.")).toBeVisible();
  await owner.reload();
  await expect(owner.getByText("Returned to you")).toBeVisible();
});

test("a search with no result can be cleared", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Search").fill("purple elephant");
  await expect(page.getByText("No items match “purple elephant”.")).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(cards(page)).toHaveCount(24);
});

test("a save that fails is undone, and Retry works", async ({ page }) => {
  await logIn(page, "finder");
  await page.route("**/api/items/*/save", (route) => route.fulfill({ status: 500, json: { error: "Broken on purpose" } }), { times: 1 });
  await page.goto("/");
  const save = cards(page).filter({ hasText: "No. 0033" }).getByRole("button");
  await save.click();
  await expect(page.getByText("We could not save that item.")).toBeVisible();
  await expect(save).toHaveAttribute("aria-pressed", "false");
  const stored = page.waitForResponse((response) => response.url().endsWith("/save") && response.status() === 204);
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(save).toHaveAttribute("aria-pressed", "true");
  await stored;
  await page.reload();
  await expect(save).toHaveAttribute("aria-pressed", "true");
});

test("saving shows at once, before the server answers", async ({ page }) => {
  await logIn(page, "owner");
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/api/items/*/save", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("/");
  const save = cards(page).filter({ hasText: "No. 0030" }).getByRole("button");
  await save.click();
  await expect(save).toHaveAttribute("aria-pressed", "true", { timeout: 1000 });
  answer();
});

test("a finder can edit an open post", async ({ page }) => {
  await logIn(page, "finder");
  await page.goto("/activity/posts");
  await page.getByRole("link", { name: "Edit post" }).last().click();
  await page.getByLabel("Description (optional)").fill("Now with a better description");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Now with a better description")).toBeVisible();
});
