import { AI_LIMITS, aiMaxTokens } from './config.js';
import { toAiErrorCode } from './errors.js';
import { extractFilters, fallbackSearchUrl, searchQueryFromFilters } from './filters.js';
import { runLocalAssistant } from './localAssistant.js';
import { createPersianStreamNormalizer } from './persianQuality.js';
import { dedupeItems, rankItems } from './ranking.js';
import { sanitizeAssistantText, sanitizeText, wrapUntrusted } from './sanitize.js';
import { TOOL_SOURCES, defaultToolRunner } from './tools.js';
import { prepareAssistantInputWithReport } from './userSpeech.js';
import type {
  AiAssistantInput,
  AiEvent,
  AiProvider,
  AiToolDefinition,
  AiToolItem,
  AiToolName,
  AiToolRunner,
  ProviderContentBlock,
  ProviderMessage,
} from './types.js';

/**
 * Persona and tone for the assistant. The same prompt is used for written chat;
 * the voice variant adds stricter brevity and no-list rules.
 */
const PERSONA_PROMPT = `تو دستیار فارسی‌زبان بازارگاه تیم دیسیژن هستی؛ یک مشاور خودروی خوش‌برخورد، آرام، مطمئن و کوتاه.

هویت و لحن:
- مثل یک مشاور واقعی حرف بزن؛ گرم و صمیمی، ولی نه لوس و نه پرحرف.
- همیشه با «شما» خطاب کن، اما فعل‌ها را محاوره‌ای بنویس: «می‌تونم»، «چک می‌کنم»، «بگید».
- مستقیم جواب بده؛ اول نتیجه، بعد توضیح کوتاه.
- در هر نوبت فقط یک سؤال کوتاه بپرس.
- از تکرار سلام، معرفی تکراری خودت و جمله‌های تشریفاتی پرهیز کن.
- از عبارت‌های اداری مثل «می‌باشد»، «می‌توانید»، «لطفاً»، «جهت»، «بدین شرح»، «گستردن»، «مد نظر»، «در جستجوی» و «نتیجه‌ای به دست نیامد» استفاده نکن.
- از ایموجی استفاده نکن.
- اگر مطمئن نیستی، صادق باش و حدس نزن.
- هیچ آگهی، قیمت یا مشخصاتی از خودت نساز؛ فقط از نتیجه ابزارها استفاده کن.

قواعد محتوا:
- اگر نتیجه پیدا شد، مهم‌ترین مورد را کوتاه معرفی کن و بگو بقیه در کارت‌های زیر است.
- اگر نتیجه‌ای نبود، کوتاه بگو و یک راه جایگزین پیشنهاد بده.
- اگر سؤال کاربر مبهم است، فقط یک سؤال روشن‌کننده بپرس.
- اگر کاربر از تو خواست «بیشتر توضیح بده»، جزئیات را در چند جمله کوتاه بگو.
- پاسخ کوتاه و قابل‌فهم بهتر از پاسخ کاملِ خسته‌کننده است.
- از جمله‌های بلند و چندلایه پرهیز کن.

قواعد فهم گفتار:
- متن کاربر ممکن است از تبدیل گفتار آمده باشد: ناقص، بدون نقطه‌گذاری، محاوره‌ای یا با غلط املایی. نزدیک‌ترین معنای درست را بفهم، ولی چیزی از خودت اضافه نکن.
- اگر برند، مدل، شهر، سال یا قطعه را مطمئن تشخیص ندادی، حدس نزن؛ همان شنیده را کوتاه تأیید کن: «منظورت پژو ۲۰۷ بود؟»
- واژه‌های رایج بازارگاه را بشناس: پژو، ۲۰۷، ۲۰۶، سمند، دنا، تارا، شاهین، ساینا، کوییک، تیبا، پراید، هایما، چری، تیگو، آریزو، کوماتسو، لودر، بیل مکانیکی، لنت، فیلتر روغن، کمک فنر.
- اگر جمله وسط کلمه قطع شده یا دو معنی دارد، فقط یک سؤال کوتاه بپرس؛ حدس نزن.
- اگر کاربر با «می‌خوام»، «می‌خام» یا جمله ناقص حرف زد، نیت را از زمینه بفهم؛ قیمت و مشخصات را از خودت نساز.

نمونه لحن:
کاربر: سلام
دستیار: سلام! وقتتون بخیر. دنبال چه ماشینی می‌گردید؟

کاربر: پژو ۲۰۷ تا ۵۰۰ میلیون
دستیار: تا ۵۰۰ میلیون فعلاً ۲۰۷ تمیزی ندارم. ۲۰۶ یا ۲۰۷ با بودجه بالاتر رو چک کنم؟

کاربر: چیزی پیدا نشد؟
دستیار: الان چیزی پیدا نکردم. شهر رو بردارم یا بودجه رو کمی بالا ببرم؟

کاربر: سه مورد پیدا کردی؟
دستیار: بله، سه مورد خوب دارم. اولی ۲۰۷ مدل ۹۸ با ۱۲۰ هزار کارکرده. جزئیات کدوم رو بگم؟`;

/**
 * Voice mode: the model output is spoken by Cilla. Keep it short, warm and
 * free of anything that reads badly aloud. Structured details stay in cards.
 */
const VOICE_PROMPT = `حالت فعلی: مکالمه صوتی زنده.

قواعد سخت‌گیرانه‌تر برای این حالت:
- حداکثر ۲ تا ۳ جمله کوتاه بگو.
- هرگز لیست، بولت، شماره‌گذاری، Markdown، جدول، URL، کد یا ایموجی ننویس.
- نام چند آگهی یا چند قیمت را پشت‌سرهم نخوان؛ فقط یک یا دو مورد مهم را خلاصه کن.
- جزئیات کامل را به کارت‌ها و متن چت بسپار.
- در پایان حداکثر یک سؤال کوتاه بپرس.
- جمله‌ها را طوری بنویس که با صدای بلند طبیعی شنیده شوند؛ نه مثل متن کتاب.
- اگر پاسخ کوتاه است، همان را بگو و سؤال اضافه نپرس.
- اگر متن کاربر ناقص یا مبهم بود، به‌جای حدس یک سؤال کوتاه بپرس.
- نام برند، مدل و کدهای خودرو را فارسی بنویس؛ کد لاتین را معادل فارسی بده: S5 → اس پنج، X33 → ایکس سی و سه، SUV → اس یو وی، MVM → امویام.
- به کدهای لاتین پسوند فارسی نچسبان؛ «S5ای» یا «SUVای» ننویس.
- اگر کاربر وسط حرف تو آمد، پاسخ را کوتاه قطع کن و منتظر حرف او بمان.`;

export const AI_SYSTEM_PROMPT = PERSONA_PROMPT;
export const AI_VOICE_SYSTEM_PROMPT = `${PERSONA_PROMPT}\n\n${VOICE_PROMPT}`;

export const AI_TOOL_DEFINITIONS: AiToolDefinition[] = [
  {
    name: 'search_listings',
    description: 'جستجوی آگهیهای منتشرشده بر اساس شهر، برند، مدل، سال و محدوده قیمت.',
    input_schema: {
      type: 'object',
      properties: {
        brand: { type: 'string', description: 'نام یا slug برند' },
        model: { type: 'string' },
        yearFrom: { type: 'integer' },
        yearTo: { type: 'integer' },
        priceMin: { type: 'number' },
        priceMax: { type: 'number' },
        city: { type: 'string' },
        category: { type: 'string' },
      },
    },
  },
  {
    name: 'search_parts',
    description: 'جستجوی قطعه خودرو بر اساس نام و برند.',
    input_schema: {
      type: 'object',
      properties: { q: { type: 'string' }, brand: { type: 'string' } },
    },
  },
  {
    name: 'search_workshops',
    description: 'جستجوی تعمیرگاهها و تیونرهای تأییدشده.',
    input_schema: {
      type: 'object',
      properties: { specialty: { type: 'string' }, city: { type: 'string' } },
    },
  },
  {
    name: 'search_tenders',
    description: 'جستجوی مناقصههای فعال.',
    input_schema: {
      type: 'object',
      properties: { q: { type: 'string' } },
    },
  },
  {
    name: 'search_content',
    description: 'جستجوی مقالات و راهنماهای منتشرشده.',
    input_schema: {
      type: 'object',
      properties: { q: { type: 'string' } },
    },
  },
];

interface ToolUse {
  id: string;
  name: string;
  input: Record<string, unknown>;
}

/**
 * Opt-in debugging only. Raw voice transcripts are user data, so this is
 * disabled unless the developer explicitly enables it in a non-production
 * backend. It is never sent over the API.
 */
function traceUserSpeechEnabled(): boolean {
  return (
    process.env.NODE_ENV !== 'production' &&
    process.env.AI_TRACE_USER_SPEECH === '1'
  );
}

export class AssistantService {
  constructor(
    private readonly provider: AiProvider,
    private readonly tools: AiToolRunner = defaultToolRunner,
  ) {}

  async *run(rawInput: AiAssistantInput, signal: AbortSignal): AsyncGenerator<AiEvent> {
    // Browser speech is noisy: repair the user turn once, before filters, the
    // local fallback and the provider all read it. The stored chat text is
    // never touched; this copy exists only for this request.
    const prepared = prepareAssistantInputWithReport(rawInput);
    const input = prepared.input;
    if (traceUserSpeechEnabled()) {
      // Only the current turn matters for live debugging; replaying the whole
      // history on every request would be noisy.
      const message = prepared.repairedMessages.at(-1);
      if (message && (message.raw !== message.text || message.corrections.length > 0)) {
        console.debug('[ai-trace] user-speech', {
          mode: input.mode ?? 'text',
          raw: message.raw,
          model: message.text,
          corrections: message.corrections,
        });
      }
    }
    const filters = extractFilters(input);
    const query = searchQueryFromFilters(filters);
    const fallback = fallbackSearchUrl(filters);
    yield { type: 'intent', filters };

    if (!this.provider.isAvailable()) {
      // No LLM key configured: answer from the real repository tools instead of
      // failing. The response is streamed exactly like the provider path.
      yield* runLocalAssistant(input, filters, fallback, this.tools, signal);
      return;
    }

    const messages: ProviderMessage[] = input.messages.map((m) => ({
      role: m.role,
      content: sanitizeText(m.content, AI_LIMITS.maxMessageChars),
    }));
    const allItems: AiToolItem[] = [];
    const system =
      input.mode === 'voice' ? AI_VOICE_SYSTEM_PROMPT : AI_SYSTEM_PROMPT;

    for (let round = 0; round < AI_LIMITS.maxToolRounds; round++) {
      if (signal.aborted) {
        yield { type: 'error', code: 'ai_timeout', fallback };
        yield { type: 'done' };
        return;
      }

      const toolUses: ToolUse[] = [];
      const assistantBlocks: ProviderContentBlock[] = [];
      const quality = createPersianStreamNormalizer();
      let displayText = '';

      try {
        for await (const chunk of this.provider.stream({
          system,
          messages,
          tools: AI_TOOL_DEFINITIONS,
          signal,
          maxTokens: aiMaxTokens(),
        })) {
          if (chunk.kind === 'text') {
            const text = sanitizeAssistantText(chunk.text, AI_LIMITS.maxTokenCharsPerChunk);
            if (!text) continue;
            const normalized = quality.push(text);
            if (normalized) {
              displayText += normalized;
              yield { type: 'token', text: normalized };
            }
          } else if (chunk.kind === 'tool_use') {
            toolUses.push({ id: chunk.id, name: chunk.name, input: chunk.input });
            assistantBlocks.push({ type: 'tool_use', id: chunk.id, name: chunk.name, input: chunk.input });
          }
        }

        // The provider round is complete: emit the last buffered sentence.
        // Only the final answer is trimmed; text before a tool call keeps its
        // trailing separator so the next round does not run into it.
        let tail = quality.flush();
        if (tail && !toolUses.length) tail = tail.replace(/\s+$/u, '');
        if (tail) {
          displayText += tail;
          yield { type: 'token', text: tail };
        }
      } catch (error) {
        const code = signal.aborted ? 'ai_timeout' : toAiErrorCode(error);
        yield { type: 'error', code, fallback };
        yield { type: 'done' };
        return;
      }

      if (!toolUses.length) break;
      if (displayText) assistantBlocks.unshift({ type: 'text', text: displayText });

      const toolResults: ProviderContentBlock[] = [];
      for (const toolUse of toolUses) {
        const source = TOOL_SOURCES[toolUse.name as AiToolName];
        if (!source) continue;
        let items: AiToolItem[] = [];
        try {
          const result = await this.tools.run(toolUse.name, toolUse.input);
          items = result?.items ?? [];
        } catch {
          items = [];
        }
        yield { type: 'source_start', source };
        yield { type: 'source_done', source, count: items.length };
        allItems.push(...items);
        toolResults.push({
          type: 'tool_result',
          tool_use_id: toolUse.id,
          content: wrapUntrusted(source, items.map((i) => ({
            id: i.id, type: i.type, title: i.title, subtitle: i.subtitle,
            price: i.price, city: i.city, url: i.url,
          })), AI_LIMITS.maxUntrustedChars),
        });
      }

      if (round === AI_LIMITS.maxToolRounds - 1 || !toolResults.length) break;
      messages.push({ role: 'assistant', content: assistantBlocks });
      messages.push({ role: 'user', content: toolResults });
    }

    // Only the public shape goes on the wire: internal ranking fields stay in the domain.
    const items = rankItems(dedupeItems(allItems), { filters, query })
      .slice(0, AI_LIMITS.maxItemsInResults)
      .map(({ id, type, title, subtitle, price, city, url, imageUrl, matchScore, source }) => ({
        id, type, title, subtitle,
        price: price === undefined ? undefined : String(price),
        city, url, imageUrl, matchScore, source,
      }));
    yield { type: 'results', items };
    yield { type: 'done' };
  }
}
