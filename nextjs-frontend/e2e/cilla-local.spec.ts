import { expect, test } from '@playwright/test';

/**
 * Local-only browser verification of Cilla Mini inside the Voice Call.
 *
 * Run with the frontend on http://localhost:3010:
 *   npx playwright test e2e/cilla-local.spec.ts --project=chromium --reporter=line
 *
 * The assistant API is intercepted locally; no backend, HF API or cloud TTS is
 * contacted. The real 112 MB model is served from public/model on our origin.
 */

test.use({ permissions: ['microphone'] });

const BASE = process.env.CILLA_TEST_BASE ?? 'http://localhost:3010';
const ANSWER = 'سلام، قیمت این خودرو دویست و پنجاه هزار تومان است.';
const SECOND_ANSWER = 'بازار طلا امروز آرام است و هر گرم پانصد هزار تومان است.';
const INTERRUPTION = 'صبر کن، یک سوال تازه دارم';

declare global {
  interface Window {
    __cillaStarts?: { when: number; duration: number; rms: number }[];
    __cillaStops?: number[];
    __cillaContexts?: number;
    __manualSse?: boolean;
    __sseController?: {
      push(payload: string): void;
      close(): void;
    };
    __micLoud?: boolean;
    __recog?: {
      onresult: ((event: unknown) => void) | null;
      onspeechstart: (() => void) | null;
      onend: (() => void) | null;
      emitFinal(text: string): void;
    };
  }
}

async function setup(page: import('@playwright/test').Page) {
  test.setTimeout(300_000);
  await page.addInitScript(() => {
    window.__cillaStarts = [];
    window.__cillaStops = [];
    window.__cillaContexts = 0;
    window.__micLoud = false;
    window.__manualSse = false;

    // Optional gated SSE response for the incremental-speech test. Normal
    // tests keep the native fetch and their Playwright route interception.
    const nativeFetch = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (!window.__manualSse || !url.includes('/api/v1/ai/assistant')) {
        return nativeFetch(input, init);
      }
      const encoder = new TextEncoder();
      let controller!: ReadableStreamDefaultController<Uint8Array>;
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          controller = c;
        },
      });
      window.__sseController = {
        push: (payload: string) => controller.enqueue(encoder.encode(payload)),
        close: () => controller.close(),
      };
      return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
    };

    class StubRecognition {
      lang = '';
      continuous = false;
      interimResults = false;
      maxAlternatives = 1;
      onresult: ((event: unknown) => void) | null = null;
      onerror: ((event: { error: string }) => void) | null = null;
      onend: (() => void) | null = null;
      onspeechstart: (() => void) | null = null;

      constructor() {
        window.__recog = this as unknown as Window['__recog'];
      }
      start(): void {}
      stop(): void {}
      abort(): void {}
    }
    Object.defineProperty(window, 'SpeechRecognition', {
      value: StubRecognition,
      configurable: true,
    });
    Object.defineProperty(window, 'webkitSpeechRecognition', {
      value: StubRecognition,
      configurable: true,
    });
    // Expose a controllable final-result emitter for interruption testing.
    Object.defineProperty(StubRecognition.prototype, 'emitFinal', {
      value: function (this: StubRecognition, text: string) {
        this.onresult?.({
          resultIndex: 0,
          results: [{ isFinal: true, 0: { transcript: text } }],
        });
      },
      configurable: true,
    });

    // The headless fake microphone produces constant noise. Report silence
    // unless the test explicitly simulates user speech; real Web Audio stays.
    AnalyserNode.prototype.getByteTimeDomainData = function (array: Uint8Array<ArrayBuffer>) {
      array.fill(window.__micLoud ? 255 : 128);
    };

    const NativeContext = window.AudioContext;
    window.AudioContext = class extends NativeContext {
      constructor(...args: ConstructorParameters<typeof AudioContext>) {
        super(...args);
        window.__cillaContexts = (window.__cillaContexts ?? 0) + 1;
      }
    } as typeof AudioContext;

    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args: Parameters<typeof start>) {
      const buffer = this.buffer;
      if (buffer) {
        const data = buffer.getChannelData(0);
        let sum = 0;
        for (let i = 0; i < data.length; i += Math.max(1, Math.floor(data.length / 400))) {
          sum += data[i] * data[i];
        }
        window.__cillaStarts?.push({
          when: args[0] ?? 0,
          duration: buffer.duration,
          rms: Math.sqrt(sum / Math.ceil(data.length / Math.max(1, Math.floor(data.length / 400)))),
        });
      }
      return start.apply(this, args);
    };
    const stop = AudioBufferSourceNode.prototype.stop;
    AudioBufferSourceNode.prototype.stop = function (...args: Parameters<typeof stop>) {
      window.__cillaStops = (window.__cillaStops ?? []).concat(1);
      return stop.apply(this, args);
    };
  });
}

async function waitForModel(page: import('@playwright/test').Page) {
  await expect
    .poll(
      async () =>
        page.evaluate(async () =>
          Boolean(await caches.match('/model/model.safetensors', { cacheName: 'phonon-tts-v1' })),
        ),
      { timeout: 180_000, intervals: [1000, 2000, 5000] },
    )
    .toBe(true);
}

test('activates the local model and speaks only the finalized answer', async ({ page }) => {
  await setup(page);
  await page.route('**/api/v1/ai/assistant', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: [
        `data: ${JSON.stringify({ type: 'intent', filters: [] })}\n\n`,
        `data: ${JSON.stringify({ type: 'token', text: ANSWER.slice(0, 8) })}\n\n`,
        `data: ${JSON.stringify({ type: 'token', text: ANSWER.slice(8) })}\n\n`,
        'data: {"type":"done"}\n\n',
      ].join(''),
    });
  });

  await page.goto(`${BASE}/ai`);
  await page.getByRole('button', { name: 'شروع مکالمه زنده' }).click();
  await waitForModel(page);
  await page.getByRole('button', { name: 'نمایش چت' }).click();
  await page.getByRole('textbox', { name: 'پیام خود را برای دستیار بنویسید' }).fill('قیمت چقدر است؟');
  await page.keyboard.press('Enter');

  await expect(page.getByText(ANSWER, { exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await expect.poll(async () => page.evaluate(() => window.__cillaStarts?.length ?? 0), {
    timeout: 120_000,
  }).toBeGreaterThan(8);

  const started = await page.evaluate(() => window.__cillaStarts ?? []);
  expect(started.some((chunk) => chunk.rms > 0)).toBe(true);
  expect(started.reduce((sum, chunk) => sum + chunk.duration, 0)).toBeGreaterThan(0.5);
  for (let i = 1; i < started.length; i += 1) {
    expect(started[i].when).toBeGreaterThanOrEqual(
      started[i - 1].when + started[i - 1].duration - 0.02,
    );
  }

  await page.getByRole('button', { name: 'پایان مکالمه زنده' }).click();
  const afterStop = await page.evaluate(() => window.__cillaStarts?.length ?? 0);
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => window.__cillaStarts?.length ?? 0)).toBe(afterStop);
  expect(await page.evaluate(() => window.__cillaStops?.length ?? 0)).toBeGreaterThan(0);
});

test('the assistant’s own speaker output never cancels playback', async ({ page }) => {
  await setup(page);
  await page.route('**/api/v1/ai/assistant', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: [
        `data: ${JSON.stringify({ type: 'token', text: ANSWER })}\n\n`,
        'data: {"type":"done"}\n\n',
      ].join(''),
    });
  });

  await page.goto(`${BASE}/ai`);
  await page.getByRole('button', { name: 'شروع مکالمه زنده' }).click();
  await waitForModel(page);
  await page.getByRole('button', { name: 'نمایش چت' }).click();
  await page
    .getByRole('textbox', { name: 'پیام خود را برای دستیار بنویسید' })
    .fill('قیمت چقدر است؟');
  await page.keyboard.press('Enter');

  await expect.poll(() => page.evaluate(() => window.__cillaStarts?.length ?? 0), {
    timeout: 120_000,
  }).toBeGreaterThan(2);
  // Let the barge-in grace pass while the answer is still audible.
  await page.waitForTimeout(600);

  // The recogniser hears the speaker output and reports speech. This must not
  // be mistaken for a user interruption: the echo-cancelled analyser owns
  // barge-in on desktop.
  await page.evaluate(() => window.__recog?.onspeechstart?.());
  await page.waitForTimeout(800);

  const { stops, starts } = await page.evaluate(() => ({
    stops: window.__cillaStops?.length ?? 0,
    starts: window.__cillaStarts ?? [],
  }));
  expect(stops).toBe(0);
  expect(starts.reduce((sum, chunk) => sum + chunk.duration, 0)).toBeGreaterThan(0.5);

  await page.getByRole('button', { name: 'پایان مکالمه زنده' }).click();
});

test('schedules the complete multi-sentence sample and returns to listening', async ({ page }) => {
  await setup(page);
  const sample =
    'سلام، امروز می‌خوام درباره وضعیت بازار طلا صحبت کنیم. اول روند کلی رو بررسی می‌کنیم و بعد سناریوهای احتمالی رو توضیح می‌دم.';
  await page.route('**/api/v1/ai/assistant', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: [
        `data: ${JSON.stringify({ type: 'token', text: sample })}\n\n`,
        'data: {"type":"done"}\n\n',
      ].join(''),
    });
  });

  await page.goto(`${BASE}/ai`);
  await page.getByRole('button', { name: 'شروع مکالمه زنده' }).click();
  await waitForModel(page);
  await page.getByRole('button', { name: 'نمایش چت' }).click();
  await page
    .getByRole('textbox', { name: 'پیام خود را برای دستیار بنویسید' })
    .fill('درباره بازار طلا توضیح بده');
  await page.keyboard.press('Enter');

  await expect(page.getByText(sample, { exact: true }).first()).toBeVisible({ timeout: 30_000 });

  // Playback owns the call until the scheduled audio actually ends.
  await expect(page.getByRole('button', { name: 'توقف صحبت دستیار' })).toBeVisible({
    timeout: 30_000,
  });
  await expect.poll(() => page.evaluate(() => window.__cillaStarts?.length ?? 0), {
    timeout: 180_000,
  }).toBeGreaterThan(50);
  await expect(page.getByRole('button', { name: 'توقف صحبت دستیار' })).toHaveCount(0, {
    timeout: 60_000,
  });

  const { starts, stops } = await page.evaluate(() => ({
    starts: window.__cillaStarts ?? [],
    stops: window.__cillaStops?.length ?? 0,
  }));
  expect(starts.reduce((sum, chunk) => sum + chunk.duration, 0)).toBeGreaterThan(6);
  expect(stops).toBe(0);

  await page.getByRole('button', { name: 'پایان مکالمه زنده' }).click();
});

test('voice selection loads all voices, persists, and a new turn speaks its own answer', async ({
  page,
}) => {
  await setup(page);
  let apiCalls = 0;
  const bodies: unknown[] = [];
  await page.route('**/api/v1/ai/assistant', async (route) => {
    apiCalls += 1;
    bodies.push(route.request().postDataJSON());
    const answer =
      apiCalls === 1 ? ANSWER : apiCalls === 2 ? SECOND_ANSWER : 'پاسخ سوم برای بررسی صوت';
    await route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: `data: ${JSON.stringify({ type: 'token', text: answer })}\n\ndata: {"type":"done"}\n\n`,
    });
  });

  const voiceRequests = new Set<string>();
  page.on('request', (request) => {
    const url = request.url();
    if (url.includes('/model/voices/')) voiceRequests.add(new URL(url).pathname);
  });

  await page.goto(`${BASE}/ai`);
  await page.getByRole('button', { name: 'شروع مکالمه زنده' }).click();
  await waitForModel(page);
  await page.getByRole('button', { name: 'نمایش چت' }).click();

  const selector = page.getByRole('combobox', { name: 'صوت دستیار' });
  await expect(selector).toHaveValue('parisa');
  for (const [value, label] of [
    ['parisa', 'پریسا'],
    ['voice1', 'صدای ۲'],
    ['voice2', 'صدای ۳'],
  ]) {
    await expect(selector.locator(`option[value="${value}"]`)).toHaveText(label);
  }

  const textbox = page.getByRole('textbox', { name: 'پیام خود را برای دستیار بنویسید' });

  // Each voice embedding is fetched from this origin when it is selected.
  await textbox.fill('سلام');
  await page.keyboard.press('Enter');
  await expect(page.getByText(ANSWER, { exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await expect
    .poll(() => voiceRequests.has('/model/voices/parisa.safetensors'), { timeout: 60_000 })
    .toBe(true);

  await selector.selectOption('voice1');
  await expect
    .poll(() => page.evaluate(() => window.localStorage.getItem('td-ai-assistant:voice')))
    .toBe('voice1');
  await page.evaluate(() => {
    window.__cillaStarts = [];
  });
  await textbox.fill('امروز بازار طلا چطوره؟');
  await page.keyboard.press('Enter');
  await expect(page.getByText(SECOND_ANSWER, { exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await expect
    .poll(() => voiceRequests.has('/model/voices/voice1.safetensors'), { timeout: 60_000 })
    .toBe(true);
  await expect.poll(() => page.evaluate(() => window.__cillaStarts?.length ?? 0), {
    timeout: 120_000,
  }).toBeGreaterThan(8);

  await selector.selectOption('voice2');
  await page.evaluate(() => {
    window.__cillaStarts = [];
  });
  await textbox.fill('سومین پرسش');
  await page.keyboard.press('Enter');
  await expect
    .poll(() => voiceRequests.has('/model/voices/voice2.safetensors'), { timeout: 60_000 })
    .toBe(true);
  await expect.poll(() => page.evaluate(() => window.__cillaStarts?.length ?? 0), {
    timeout: 120_000,
  }).toBeGreaterThan(8);
  expect(apiCalls).toBe(3);
  expect(voiceRequests.size).toBe(3);

  // Preference survives a page reload.
  await page.reload();
  await page.getByRole('button', { name: 'شروع مکالمه زنده' }).click();
  await page.getByRole('button', { name: 'نمایش چت' }).click();
  await expect(page.getByRole('combobox', { name: 'صوت دستیار' })).toHaveValue('voice2');
});

test('interruption stops playback, keeps recognition alive and submits a new turn', async ({
  page,
}) => {
  await setup(page);
  let apiCalls = 0;
  const bodies: { messages?: { role: string; content: string }[] }[] = [];
  await page.route('**/api/v1/ai/assistant', async (route) => {
    apiCalls += 1;
    bodies.push(route.request().postDataJSON() as { messages?: { role: string; content: string }[] });
    const answer = apiCalls === 1 ? ANSWER : SECOND_ANSWER;
    await route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: `data: ${JSON.stringify({ type: 'token', text: answer })}\n\ndata: {"type":"done"}\n\n`,
    });
  });

  await page.goto(`${BASE}/ai`);
  await page.getByRole('button', { name: 'شروع مکالمه زنده' }).click();
  await waitForModel(page);
  await page.getByRole('button', { name: 'نمایش چت' }).click();
  await page
    .getByRole('textbox', { name: 'پیام خود را برای دستیار بنویسید' })
    .fill('قیمت چقدر است؟');
  await page.keyboard.press('Enter');
  await expect(page.getByText(ANSWER, { exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => page.evaluate(() => window.__cillaStarts?.length ?? 0), {
    timeout: 120_000,
  }).toBeGreaterThan(2);
  // Let the short post-playback barge-in cooldown pass while audio continues.
  await page.waitForTimeout(400);

  // Simulate a real user interruption: recognition detects speech and the mic
  // becomes loud while the assistant is still speaking.
  await page.evaluate(() => {
    window.__recog?.onspeechstart?.();
    window.__micLoud = true;
  });
  await expect
    .poll(() => page.evaluate(() => window.__cillaStops?.length ?? 0), { timeout: 15_000 })
    .toBeGreaterThan(0);
  await page.evaluate(() => {
    window.__micLoud = false;
    window.__cillaStarts = [];
  });
  expect(
    await page.evaluate(() => Boolean(window.__recog && window.__recog.onresult)),
  ).toBe(true);

  await page.evaluate((text) => {
    window.__recog?.emitFinal(text);
    // A real recogniser also ends the utterance after its final result.
    window.__recog?.onend?.();
  }, INTERRUPTION);
  await expect(page.getByText(INTERRUPTION, { exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => apiCalls, { timeout: 30_000 }).toBe(2);
  expect(bodies[1].messages?.at(-1)).toEqual({ role: 'user', content: INTERRUPTION });

  await expect(page.getByText(SECOND_ANSWER, { exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => page.evaluate(() => window.__cillaStarts?.length ?? 0), {
    timeout: 120_000,
  }).toBeGreaterThan(8);

  await page.getByRole('button', { name: 'پایان مکالمه زنده' }).click();
  const afterStop = await page.evaluate(() => window.__cillaStarts?.length ?? 0);
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => window.__cillaStarts?.length ?? 0)).toBe(afterStop);
});

test('speaks the first sentence before the SSE response finishes', async ({ page }) => {
  await setup(page);
  await page.goto(`${BASE}/ai`);
  await page.getByRole('button', { name: 'شروع مکالمه زنده' }).click();
  await waitForModel(page);
  await page.getByRole('button', { name: 'نمایش چت' }).click();
  await page.evaluate(() => {
    window.__manualSse = true;
  });

  await page
    .getByRole('textbox', { name: 'پیام خود را برای دستیار بنویسید' })
    .fill('سوالی بپرسیم');
  await page.keyboard.press('Enter');

  // First stable sentence plus the start of the next one — no `done` frame yet.
  await page.evaluate((text) => {
    window.__sseController?.push(`data: ${JSON.stringify({ type: 'token', text })}\n\n`);
  }, 'سلام، چطور میتونم کمکت کنم؟ این');

  await expect.poll(() => page.evaluate(() => window.__cillaStarts?.length ?? 0), {
    timeout: 120_000,
  }).toBeGreaterThan(2);
  await expect(page.getByText('سلام، چطور میتونم کمکت کنم؟', { exact: false }).first()).toBeVisible();

  // Finish the answer after speech has already started.
  await page.evaluate(() => {
    window.__sseController?.push(
      `data: ${JSON.stringify({ type: 'token', text: ' قسمت بعدی است.' })}\n\n`,
    );
    window.__sseController?.push('data: {"type":"done"}\n\n');
    window.__sseController?.close();
  });

  await expect.poll(() => page.evaluate(() => window.__cillaStarts?.length ?? 0), {
    timeout: 120_000,
  }).toBeGreaterThan(6);

  await page.getByRole('button', { name: 'پایان مکالمه زنده' }).click();
});
