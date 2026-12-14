import { test, expect, type Page } from '@playwright/test';

const user = {
  id: '11111111-1111-1111-1111-111111111111',
  email: 'test@example.com',
  name: 'کاربر تست',
  phone: '09120000000',
  avatar: null,
  city: 'تهران',
  role: 'user',
  phoneVerified: true,
  emailVerified: true,
  hasPassword: true,
  created_at: new Date().toISOString(),
};

const listing = {
  id: '1',
  title: 'پژو ۲۰۷ اتوماتیک',
  slug: 'test-car',
  price: 5000000000,
  price_type: 'fixed',
  status: 'published',
  is_featured: false,
  views: 10,
  primary_image: null,
  category_name: 'سواری',
  category_slug: 'sedan',
  category_id: 19,
  province_name: 'تهران',
  province_id: 70,
  city_id: 63,
  city_name: 'تهران',
  seller_id: user.id,
  seller_name: 'فروشنده تست',
  published_at: new Date().toISOString(),
  created_at: new Date().toISOString(),
  description: 'توضیحات تست',
  attributes: [],
  images: [],
};

const conversation = {
  id: 1,
  listing_id: 1,
  listing_title: 'پژو ۲۰۷ اتوماتیک',
  listing_slug: 'test-car',
  listing_image: null,
  buyer_id: user.id,
  buyer_name: user.name,
  buyer_avatar: null,
  seller_id: '22222222-2222-2222-2222-222222222222',
  seller_name: 'فروشنده تست',
  seller_avatar: null,
  last_message: 'سلام از فروشنده',
  last_message_at: new Date().toISOString(),
  created_at: new Date().toISOString(),
  messages: [
    {
      id: 1,
      conversation_id: 1,
      sender_id: '22222222-2222-2222-2222-222222222222',
      body: 'سلام از فروشنده',
      is_read: true,
      read_at: null,
      created_at: new Date().toISOString(),
    },
  ],
};

async function mockApi(page: Page) {
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const ok = (data: unknown, extra: Record<string, unknown> = {}) =>
      route.fulfill({ contentType: 'application/json', body: JSON.stringify({ success: true, data, ...extra }) });

    if (path.endsWith('/auth/login')) return ok({ token: 'test-token', user });
    if (path.endsWith('/auth/me') || path.endsWith('/me')) return ok(user);
    if (path.endsWith('/auth/refresh')) return ok({ token: 'test-token' });
    if (path.endsWith('/stats/public')) {
      return ok({ generatedAt: new Date().toISOString(), cacheFor: 60, counters: { activeListings: 1, totalUsers: 1, totalProvinces: 1, approvedDealers: 0, activeUsers: 1 }, latest: {} });
    }
    if (path.endsWith('/listings/test-car')) return ok(listing);
    if (path.endsWith('/listings') || path.endsWith('/search')) {
      return ok([listing], { meta: { current_page: 1, last_page: 1, per_page: 24, total: 1 } });
    }
    if (path.endsWith('/v2/contents')) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: [] }) });
    if (path.endsWith('/categories') || path.endsWith('/provinces')) return ok([]);
    if (path.endsWith('/conversations/unread-count')) return ok({ count: 0 });
    if (path.endsWith('/conversations/1')) return ok(conversation);
    if (path.endsWith('/conversations')) return ok([conversation]);
    if (path.endsWith('/payments/deposit')) return ok({ payment_url: '/payment/success', status: 'pending' });
    if (path.endsWith('/wallet/transactions')) return ok([]);
    if (path.endsWith('/notifications')) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ success: true, data: [], meta: { current_page: 1, last_page: 1, per_page: 20, total: 0 } }) });
    return ok(null);
  });
}

test.describe('Critical journeys (mocked API)', () => {
  test.beforeEach(async ({ page }) => {
    await mockApi(page);
  });

  test('login form submits and establishes a session', async ({ page }) => {
    await page.goto('/login');
    // Let the client bundle hydrate before submitting; otherwise the native
    // form GET is used and the test URL gets email/password query params.
    await page.waitForTimeout(1500);
    await page.fill('#login-email', 'test@example.com');
    await page.fill('#login-password', 'password123');
    await page.click('button[type="submit"]');
    await expect(page).toHaveURL(/\/$/, { timeout: 15000 });
  });

  test('session is restored after a full reload on a protected page', async ({ page }) => {
    await page.goto('/login');
    await page.waitForTimeout(1500);
    await page.fill('#login-email', 'test@example.com');
    await page.fill('#login-password', 'password123');
    await page.click('button[type="submit"]');
    await expect(page).toHaveURL(/\/$/, { timeout: 15000 });

    // A full reload drops the in-memory access token. The guard must exchange
    // the HttpOnly refresh cookie for a new one instead of hanging on the
    // "redirecting to login" loader.
    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { name: /خوش آمدید، کاربر تست/ })).toBeVisible({ timeout: 15000 });
  });

  test('search page renders API results', async ({ page }) => {
    await page.goto('/search?q=%D9%BE%DA%98%D9%88');
    await expect(page.getByText('پژو ۲۰۷ اتوماتیک').first()).toBeVisible({ timeout: 15000 });
  });

  test('listing detail renders the API listing', async ({ page }) => {
    await page.goto('/listings/test-car');
    await expect(page.getByText('پژو ۲۰۷ اتوماتیک').first()).toBeVisible({ timeout: 15000 });
  });

  test('chat list opens a conversation and shows messages', async ({ page }) => {
    await page.goto('/login');
    await page.waitForTimeout(1500);
    await page.fill('#login-email', 'test@example.com');
    await page.fill('#login-password', 'password123');
    await page.click('button[type="submit"]');
    await expect(page).toHaveURL(/\/$/, { timeout: 15000 });

    await page.goto('/dashboard/messages');
    const seller = page.getByText('فروشنده تست').first();
    await expect(seller).toBeVisible({ timeout: 15000 });
    await seller.click();
    await expect(page.getByText('سلام از فروشنده').first()).toBeVisible({ timeout: 15000 });
  });

  test('wallet deposit redirects to the payment gateway', async ({ page }) => {
    await page.goto('/login');
    await page.waitForTimeout(1500);
    await page.fill('#login-email', 'test@example.com');
    await page.fill('#login-password', 'password123');
    await page.click('button[type="submit"]');
    await expect(page).toHaveURL(/\/$/, { timeout: 15000 });

    await page.goto('/dashboard/wallet');
    await page.getByRole('button', { name: 'شارژ کیف پول' }).click();
    await page.locator('input[type="number"]').fill('10000');
    await page.getByRole('button', { name: 'پرداخت' }).click();
    await expect(page).toHaveURL(/\/payment\/success/, { timeout: 15000 });
  });
});
