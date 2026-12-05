/**
 * Persian speech forms for Latin automotive tokens.
 *
 * Cilla Mini only speaks Persian script: its text front-end replaces Latin
 * letters and model codes with spaces. That silently drops «S5», «SUV», «MVM»
 * and similar tokens, leaving a spoken sentence that no longer means what the
 * chat message said. This module converts only the TTS view; the chat text and
 * conversation history stay untouched.
 */

const PROTECTED =
  /(https?:\/\/[^\s]+|www\.[^\s]+|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,})/g;

/** Whole phrases, longest first, matched with Latin word boundaries. */
const PHRASES: readonly [string, string][] = [
  ['land rover', 'لندرور'],
  ['range rover', 'رنجرور'],
  ['land cruiser', 'لند کروزر'],
  ['great wall', 'گریت وال'],
  ['alfa romeo', 'آلفارومئو'],
  ['aston martin', 'استون مارتین'],
  ['rolls royce', 'رولز رویس'],
  ['mercedes benz', 'مرسدس بنز'],
  ['x trail', 'ایکس تریل'],
  ['x-trail', 'ایکس تریل'],
  ['c-hr', 'سی اچ آر'],
  ['cr-v', 'سی آر وی'],
  ['rav 4', 'راو 4'],
  ['rav4', 'راو 4'],
  ['4wd', 'چهار چرخ محرک'],
  ['2wd', 'دو چرخ محرک'],
  ['4x4', 'چهار در چهار'],
];

/** Single tokens, lower-case. Values are spoken Persian. */
const WORDS: Readonly<Record<string, string>> = {
  // Body styles and drivetrain terms.
  suv: 'اس یو وی',
  awd: 'تمام چرخ محرک',
  fwd: 'دیفرانسیل جلو',
  rwd: 'دیفرانسیل عقب',
  // Common technical abbreviations.
  abs: 'ای بی اس',
  esp: 'ای اس پی',
  gps: 'جی پی اس',
  vin: 'وی آی ان',
  cvt: 'سی وی تی',
  dct: 'دی سی تی',
  amt: 'ای ام تی',
  erev: 'ای آر ای وی',
  phev: 'پی اچ ای وی',
  hev: 'اچ ای وی',
  ev: 'ای وی',
  cng: 'سی ان جی',
  lpg: 'ال پی جی',
  tfsi: 'تی اف اس آی',
  mpi: 'ام پی آی',
  tgdi: 'تی جی دی آی',
  cc: 'سی سی',
  gt: 'جی تی',
  // Trims and model words.
  pro: 'پرو',
  plus: 'پلاس',
  max: 'مکس',
  elite: 'الیت',
  prime: 'پرایم',
  sport: 'اسپرت',
  turbo: 'توربو',
  hybrid: 'هیبرید',
  limited: 'لیمیتد',
  comfort: 'کامفورت',
  luxury: 'لاکچری',
  flagship: 'فلگشیپ',
  premium: 'پریمیوم',
  prestige: 'پرستیژ',
  titanium: 'تیتانیوم',
  platinum: 'پلاتینیوم',
  trail: 'تریل',
  // Brands commonly written in Latin.
  peugeot: 'پژو',
  toyota: 'تویوتا',
  hyundai: 'هیوندای',
  kia: 'کیا',
  chery: 'چری',
  haval: 'هاوال',
  jac: 'جک',
  renault: 'رنو',
  nissan: 'نیسان',
  mazda: 'مزدا',
  mitsubishi: 'میتسوبیشی',
  honda: 'هوندا',
  suzuki: 'سوزوکی',
  volkswagen: 'فولکس',
  mercedes: 'مرسدس',
  benz: 'بنز',
  bmw: 'بی ام و',
  porsche: 'پورشه',
  lexus: 'لکسوس',
  volvo: 'ولوو',
  jaguar: 'جگوار',
  jeep: 'جیپ',
  dodge: 'دوج',
  ford: 'فورد',
  chevrolet: 'شورولت',
  cadillac: 'کادیلاک',
  tesla: 'تسلا',
  fiat: 'فیات',
  seat: 'سئات',
  skoda: 'اشکودا',
  audi: 'آودی',
  mini: 'مینی',
  smart: 'اسمارت',
  mvm: 'امویام',
  foton: 'فوتون',
  kmc: 'کی ام سی',
  tiggo: 'تیگو',
  arizo: 'آریزو',
  fidelity: 'فیدلیتی',
  dignity: 'دیگنیتی',
  shahin: 'شاهین',
  saina: 'ساینا',
  tara: 'تارا',
  quick: 'کوییک',
  camry: 'کمری',
  corolla: 'کرولا',
  prado: 'پرادو',
  hilux: 'هایلوکس',
  '4runner': 'فور رانر',
};

const LETTERS: Readonly<Record<string, string>> = {
  a: 'ای',
  b: 'بی',
  c: 'سی',
  d: 'دی',
  e: 'ای',
  f: 'اف',
  g: 'جی',
  h: 'اچ',
  i: 'آی',
  j: 'جی',
  k: 'کی',
  l: 'ال',
  m: 'ام',
  n: 'ان',
  o: 'او',
  p: 'پی',
  q: 'کیو',
  r: 'آر',
  s: 'اس',
  t: 'تی',
  u: 'یو',
  v: 'وی',
  w: 'دبلیو',
  x: 'ایکس',
  y: 'وای',
  z: 'زد',
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function replacePhrases(text: string): string {
  let result = text;
  const ordered = [...PHRASES].sort((a, b) => b[0].length - a[0].length);
  for (const [phrase, spoken] of ordered) {
    const pattern = new RegExp(
      `(?<![A-Za-z0-9])${escapeRegExp(phrase)}(?![A-Za-z0-9])`,
      'gi',
    );
    result = result.replace(pattern, spoken);
  }
  return result;
}

/** One Latin token, without URL/email content. */
function speakToken(token: string): string {
  const mapped = WORDS[token.toLowerCase()];
  if (mapped) return mapped;

  // Hyphenated models such as C-HR or X-Trail.
  if (token.includes('-')) {
    return token
      .split('-')
      .filter(Boolean)
      .map((part) => speakToken(part))
      .join(' ');
  }

  if (/^\d+$/.test(token)) return token;

  const chars = [...token];
  const allLetters = chars.every((char) => /[A-Za-z]/.test(char));

  // Unknown long Latin words are usually a trim/brand we do not know. Keeping
  // the letters would sound like gibberish; a neutral Persian word keeps the
  // sentence grammatical instead of dropping the token entirely.
  if (allLetters && chars.length > 4) return 'مدل';

  const parts: string[] = [];
  let digits = '';
  for (const char of chars) {
    if (/[0-9]/.test(char)) {
      digits += char;
      continue;
    }
    if (digits) {
      parts.push(digits);
      digits = '';
    }
    const name = LETTERS[char.toLowerCase()];
    if (name) parts.push(name);
  }
  if (digits) parts.push(digits);
  return parts.join(' ');
}

function transformPlain(text: string): string {
  // A model code must not carry a Persian indefinite suffix into speech:
  // «S5ای» becomes «S5», then «اس 5». Plural suffixes stay as separate words.
  const withoutSuffix = text
    .replace(/([A-Za-z0-9][A-Za-z0-9-]*)\u200c?(های|ها)(?=\s|$|[،؛:.!؟])/g, '$1 $2')
    .replace(/([A-Za-z0-9][A-Za-z0-9-]*)\u200c?ای(?=\s|$|[،؛:.!؟])/g, '$1')
    .replace(/([A-Za-z0-9][A-Za-z0-9-]*)\u200c?ی(?=\s|$|[،؛:.!؟])/g, '$1');

  const phrased = replacePhrases(withoutSuffix);
  return phrased.replace(/[A-Za-z0-9][A-Za-z0-9-]*/g, (token) =>
    speakToken(token),
  );
}

/**
 * Convert Latin automotive tokens in a TTS string to spoken Persian.
 * URLs and email addresses are copied unchanged.
 */
export function latinForSpeech(text: string): string {
  if (!text) return '';
  return text
    .split(PROTECTED)
    .map((part, index) => (index % 2 === 1 ? part : transformPlain(part)))
    .join('');
}
