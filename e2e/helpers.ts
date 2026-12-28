import { expect, type Page } from "@playwright/test";

export async function logIn(page: Page, who: "admin" | "desk" | "finder" | "owner") {
  await page.goto("/login");
  await page.getByLabel("Email").fill(`${who}@example.com`);
  await page.getByLabel("Password").fill("handback-demo");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("button", { name: "Log out" })).toBeVisible();
}

export const cards = (page: Page) => page.getByRole("article");

export const isWider = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
