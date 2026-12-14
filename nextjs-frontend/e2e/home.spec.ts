import { test, expect } from '@playwright/test';

test.describe('Home Page', () => {
  test('loads and shows the main heading', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('h1, h2').first()).toBeVisible();
  });

  test('navigates to login page and shows the identifier field', async ({ page }) => {
    await page.goto('/login');
    await expect(page).toHaveURL(/\/login/);
    await expect(page.locator('#login-email')).toBeVisible();
  });

  test('static help pages respond', async ({ page }) => {
    const faq = await page.goto('/faq');
    expect(faq?.status()).toBe(200);
    const contact = await page.goto('/contact');
    expect(contact?.status()).toBe(200);
  });
});
