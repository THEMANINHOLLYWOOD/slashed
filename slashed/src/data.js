// Demo data for Wrapped.
//
// The shape follows the "Data to pull" list in the data spec: one
// closed calendar year per business. Everything is generated from a seed so the
// numbers are stable between reloads and add up (days → months → year,
// merchants → spend). A value that does not exist is `null`, and the slide (or
// the line) that reads it drops out — see `chapters.js`.
//
// To wire up real data, replace `build()` and keep the returned shape. Someone's own file is read into the same
// shape by own.js (`yearOf`), with `own: true` and nulls for what only the platform knows.
//
// A NEW COMPANY ON EVERY LOAD. The demo business (its name, owner, HQ, vertical) and its three years are dealt from a
// seed picked when the page opens (`SEED`, at the foot of this file), so each refresh is someone new, anywhere from a
// one-person shop moving a few hundred dollars to a fleet moving billions. The same seed always deals the same
// company. `?seed=<letters and digits>` keeps one (a party link carries its host's, so everyone in a party watches the
// same reel); `?scale=tiny|small|mid|big|huge` picks the size; `?seed=northlight` is the fixed company that came before.

export const YEARS = [2026, 2025, 2024];
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const DAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const NORTHLIGHT = {
  business: 'Northlight Commerce',
  owner: 'Mason Warner',
  first: 'Mason',
  vertical: 'e-commerce', people: 24,
  opened: { year: 2023, month: 5 },
  hq: { city: 'New York', country: 'United States', code: 'us', lat: 40.7128, lon: -74.006, tz: 'America/New_York', utc: -5 },
  // Who says thank you at the end. The chapter is a letter in a hand, written out line by line and
  // signed with `name`. Each string is one line and is never broken, so keep a line under ~27 letters;
  // each inner list is a paragraph.
  // THE WORDS BELOW ARE A DRAFT: they were written for the layout, not by the person whose name is
  // under them. He reads and approves (or rewrites) them before a customer sees this.
  // Later, set `video` to a clip (say 'assets/thanks.mp4') and it plays instead of the letter.
  contact: null,
};
const CONTACT = {
    name: 'Victor',
    video: null,
    letter: [
      ['Thank you for this year.'],
      ['Every number you just saw', 'is your work, not ours.'],
      ['We kept the lights on,', 'and got to watch.'],
      ['Here’s to the next one.'],
    ],
};
NORTHLIGHT.contact = CONTACT;

// The six business types. Each has a score built from the data; the highest
// score wins. A score of 1 means "meets the bar for this type".
export const TYPES = {
  globetrotter: { name: 'Globetrotter', rule: 'High cross-border volume' },
  admachine: { name: 'Ad Machine', rule: 'Ad spend dominant' },
  saas: { name: 'SaaS Collector', rule: 'Tons of unique software merchants' },
  nightshift: { name: 'Night Shift', rule: 'Most activity after 10pm' },
  rocket: { name: 'Rocket', rule: 'Steepest growth curve' },
  operator: { name: 'Operator', rule: 'High automation, low manual work' },
};
export const TYPE_IDS = Object.keys(TYPES);

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Split an integer total across weights so the parts sum exactly. */
export function allocate(total, weights) {
  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  const raw = weights.map((w) => (total * w) / sum);
  const out = raw.map(Math.floor);
  const rem = total - out.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => [r - Math.floor(r), i]).sort((a, b) => b[0] - a[0]);
  for (let k = 0; k < rem; k++) out[order[k % order.length][1]]++;
  return out;
}

// Merchant category code → category map, written down. Real data maps MCCs
// the same way; anything unmapped lands in "other".
export const CATEGORIES = [
  { id: 'ads', label: 'Ads', mcc: [7311, 7319] },
  { id: 'saas', label: 'SaaS', mcc: [5734, 5817, 5818, 7372, 7379] },
  { id: 'travel', label: 'Travel', mcc: [3000, 3058, 4111, 4121, 4511, 4722, 7011] },
  { id: 'inventory', label: 'Inventory', mcc: [4214, 4215, 5044, 5045, 5065, 5099, 5131, 5139, 5199] },
  { id: 'other', label: 'Other', mcc: [] },
];
const CAT_LABEL = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.label]));

// `logo`: the vendor's mark, by its Simple Icons slug (simpleicons.org, CC0; the SVG is in assets/logos/, see logos.js).
// Null where Simple Icons has none, and for Delta, whose icon there is its whole wordmark, too thin to read at the size
// of the type beside it: those vendors are shown with a monogram instead.
const MERCHANT = {
  meta: { name: 'Meta Ads', cat: 'ads', logo: 'meta' },
  google: { name: 'Google Ads', cat: 'ads', logo: 'googleads' },
  tiktok: { name: 'TikTok Ads', cat: 'ads', logo: 'tiktok' },
  aws: { name: 'Amazon Web Services', short: 'AWS', cat: 'saas', logo: 'amazonwebservices' },
  anthropic: { name: 'Anthropic', cat: 'saas', logo: 'anthropic' },
  shopify: { name: 'Shopify', cat: 'saas', logo: 'shopify' },
  klaviyo: { name: 'Klaviyo', cat: 'saas', logo: null },
  northbeam: { name: 'Northbeam', cat: 'saas', logo: null },
  figma: { name: 'Figma', cat: 'saas', logo: 'figma' },
  flexport: { name: 'Flexport', cat: 'inventory', logo: null },
  alibaba: { name: 'Alibaba', cat: 'inventory', logo: 'alibabadotcom' },
  delta: { name: 'Delta Air Lines', short: 'Delta', cat: 'travel', logo: null },
  // (the rest of the bench a dealt company draws from: monograms, no logos)
  linkedin: { name: 'LinkedIn Ads', cat: 'ads', logo: null },
  pinterest: { name: 'Pinterest Ads', cat: 'ads', logo: null },
  snap: { name: 'Snapchat Ads', short: 'Snap Ads', cat: 'ads', logo: null },
  openai: { name: 'OpenAI', cat: 'saas', logo: null },
  vercel: { name: 'Vercel', cat: 'saas', logo: null },
  slack: { name: 'Slack', cat: 'saas', logo: null },
  notion: { name: 'Notion', cat: 'saas', logo: null },
  hubspot: { name: 'HubSpot', cat: 'saas', logo: null },
  salesforce: { name: 'Salesforce', cat: 'saas', logo: null },
  gworkspace: { name: 'Google Workspace', short: 'Workspace', cat: 'saas', logo: null },
  datadog: { name: 'Datadog', cat: 'saas', logo: null },
  adobe: { name: 'Adobe Creative Cloud', short: 'Adobe', cat: 'saas', logo: null },
  united: { name: 'United Airlines', short: 'United', cat: 'travel', logo: null },
  marriott: { name: 'Marriott Bonvoy', short: 'Marriott', cat: 'travel', logo: null },
  uber: { name: 'Uber for Business', short: 'Uber', cat: 'travel', logo: null },
  airbnb: { name: 'Airbnb', cat: 'travel', logo: null },
  fedex: { name: 'FedEx', cat: 'inventory', logo: null },
  ups: { name: 'UPS', cat: 'inventory', logo: null },
  uline: { name: 'Uline', cat: 'inventory', logo: null },
  maersk: { name: 'Maersk', cat: 'inventory', logo: null },
  costco: { name: 'Costco Business Center', short: 'Costco', cat: 'other', logo: null },
  homedepot: { name: 'The Home Depot Pro', short: 'Home Depot', cat: 'other', logo: null },
  wework: { name: 'WeWork', cat: 'other', logo: null },
  gusto: { name: 'Gusto', cat: 'other', logo: null },
};

// Share of card spend by merchant rank; the remainder is the long tail.
const SHARES = [0.284, 0.176, 0.112, 0.083, 0.061, 0.048, 0.039, 0.031, 0.026, 0.021, 0.017, 0.012];
const TAIL_SPLIT = { travel: 0.22, inventory: 0.22, other: 0.56 };
const SEASON = [0.072, 0.066, 0.074, 0.076, 0.08, 0.078, 0.074, 0.082, 0.086, 0.094, 0.124, 0.094];
const BLACK_FRIDAY = { 2024: 29, 2025: 28, 2026: 27 };

// Where a business paid. Distances are worked out from the coordinates.
const PLACES = {
  us: { name: 'United States', city: 'New York', lat: 40.71, lon: -74.01 },
  ca: { name: 'Canada', city: 'Toronto', lat: 43.65, lon: -79.38 },
  mx: { name: 'Mexico', city: 'Mexico City', lat: 19.43, lon: -99.13 },
  gb: { name: 'United Kingdom', city: 'London', lat: 51.51, lon: -0.13 },
  ie: { name: 'Ireland', city: 'Dublin', lat: 53.35, lon: -6.26 },
  nl: { name: 'Netherlands', city: 'Amsterdam', lat: 52.37, lon: 4.9 },
  de: { name: 'Germany', city: 'Berlin', lat: 52.52, lon: 13.4 },
  ae: { name: 'United Arab Emirates', short: 'UAE', city: 'Dubai', lat: 25.2, lon: 55.27 },
  in: { name: 'India', city: 'Bengaluru', lat: 12.97, lon: 77.59 },
  sg: { name: 'Singapore', city: 'Singapore', lat: 1.35, lon: 103.82 },
  jp: { name: 'Japan', city: 'Tokyo', lat: 35.68, lon: 139.69 },
  au: { name: 'Australia', city: 'Sydney', lat: -33.87, lon: 151.21 },
  br: { name: 'Brazil', city: 'São Paulo', lat: -23.55, lon: -46.63 },
  ar: { name: 'Argentina', city: 'Buenos Aires', lat: -34.6, lon: -58.38 },
  co: { name: 'Colombia', city: 'Bogotá', lat: 4.71, lon: -74.07 },
  cl: { name: 'Chile', city: 'Santiago', lat: -33.45, lon: -70.67 },
  pe: { name: 'Peru', city: 'Lima', lat: -12.05, lon: -77.04 },
  fr: { name: 'France', city: 'Paris', lat: 48.86, lon: 2.35 },
  es: { name: 'Spain', city: 'Barcelona', lat: 41.39, lon: 2.17 },
  it: { name: 'Italy', city: 'Milan', lat: 45.46, lon: 9.19 },
  pt: { name: 'Portugal', city: 'Lisbon', lat: 38.72, lon: -9.14 },
  ch: { name: 'Switzerland', city: 'Zurich', lat: 47.37, lon: 8.54 },
  se: { name: 'Sweden', city: 'Stockholm', lat: 59.33, lon: 18.07 },
  dk: { name: 'Denmark', city: 'Copenhagen', lat: 55.68, lon: 12.57 },
  no: { name: 'Norway', city: 'Oslo', lat: 59.91, lon: 10.75 },
  fi: { name: 'Finland', city: 'Helsinki', lat: 60.17, lon: 24.94 },
  pl: { name: 'Poland', city: 'Warsaw', lat: 52.23, lon: 21.01 },
  cz: { name: 'Czechia', city: 'Prague', lat: 50.08, lon: 14.44 },
  at: { name: 'Austria', city: 'Vienna', lat: 48.21, lon: 16.37 },
  gr: { name: 'Greece', city: 'Athens', lat: 37.98, lon: 23.73 },
  tr: { name: 'Türkiye', city: 'Istanbul', lat: 41.01, lon: 28.98 },
  il: { name: 'Israel', city: 'Tel Aviv', lat: 32.09, lon: 34.78 },
  sa: { name: 'Saudi Arabia', city: 'Riyadh', lat: 24.71, lon: 46.68 },
  eg: { name: 'Egypt', city: 'Cairo', lat: 30.04, lon: 31.24 },
  za: { name: 'South Africa', city: 'Cape Town', lat: -33.92, lon: 18.42 },
  ng: { name: 'Nigeria', city: 'Lagos', lat: 6.52, lon: 3.38 },
  ke: { name: 'Kenya', city: 'Nairobi', lat: -1.29, lon: 36.82 },
  ma: { name: 'Morocco', city: 'Marrakesh', lat: 31.63, lon: -7.99 },
  pk: { name: 'Pakistan', city: 'Lahore', lat: 31.55, lon: 74.34 },
  my: { name: 'Malaysia', city: 'Kuala Lumpur', lat: 3.14, lon: 101.69 },
  th: { name: 'Thailand', city: 'Bangkok', lat: 13.76, lon: 100.5 },
  vn: { name: 'Vietnam', city: 'Ho Chi Minh City', lat: 10.82, lon: 106.63 },
  id: { name: 'Indonesia', city: 'Jakarta', lat: -6.21, lon: 106.85 },
  ph: { name: 'Philippines', city: 'Manila', lat: 14.6, lon: 120.98 },
  cn: { name: 'China', city: 'Shenzhen', lat: 22.54, lon: 114.06 },
  hk: { name: 'Hong Kong', city: 'Hong Kong', lat: 22.32, lon: 114.17 },
  tw: { name: 'Taiwan', city: 'Taipei', lat: 25.03, lon: 121.57 },
  kr: { name: 'South Korea', city: 'Seoul', lat: 37.57, lon: 126.98 },
  nz: { name: 'New Zealand', city: 'Auckland', lat: -36.85, lon: 174.76 },
  is: { name: 'Iceland', city: 'Reykjavík', lat: 64.15, lon: -21.94 },
};

// What each place means in the books. `cur`/`sym`: the money paid there; `rate`: units of it to the dollar (a fixed
// demo rate); `utc`: its clock in December, against UTC (a place's `tz` is that against HQ's); `cat`: what a business
// mostly buys there; `w`: how much of the money abroad goes there, before the year's own jitter.
const BOOKS = {
  us: { cur: 'USD', sym: '$', rate: 1, utc: -5, cat: 'saas', w: 2.2 },
  ca: { cur: 'CAD', sym: 'CA$', rate: 1.37, utc: -5, cat: 'inventory', w: 1.5 },
  mx: { cur: 'MXN', sym: 'MX$', rate: 18.6, utc: -6, cat: 'inventory', w: 1.3 },
  gb: { cur: 'GBP', sym: '£', rate: 0.79, utc: 0, cat: 'saas', w: 2 },
  ie: { cur: 'EUR', sym: '€', rate: 0.92, utc: 0, cat: 'ads', w: 1.7 },
  nl: { cur: 'EUR', sym: '€', rate: 0.92, utc: 1, cat: 'inventory', w: 1 },
  de: { cur: 'EUR', sym: '€', rate: 0.92, utc: 1, cat: 'saas', w: 0.9 },
  ae: { cur: 'AED', sym: 'AED ', rate: 3.67, utc: 4, cat: 'travel', w: 0.45 },
  in: { cur: 'INR', sym: '₹', rate: 84.2, utc: 5.5, cat: 'saas', w: 0.8 },
  sg: { cur: 'SGD', sym: 'S$', rate: 1.34, utc: 8, cat: 'inventory', w: 0.6 },
  jp: { cur: 'JPY', sym: '¥', rate: 152, utc: 9, cat: 'inventory', w: 0.7 },
  au: { cur: 'AUD', sym: 'A$', rate: 1.52, utc: 11, cat: 'ads', w: 0.4 },
  br: { cur: 'BRL', sym: 'R$', rate: 5.4, utc: -3, cat: 'ads', w: 0.6 },
  ar: { cur: 'ARS', sym: 'ARS$', rate: 980, utc: -3, cat: 'saas', w: 0.3 },
  co: { cur: 'COP', sym: 'COL$', rate: 4100, utc: -5, cat: 'saas', w: 0.35 },
  cl: { cur: 'CLP', sym: 'CLP$', rate: 940, utc: -3, cat: 'inventory', w: 0.25 },
  pe: { cur: 'PEN', sym: 'S/', rate: 3.75, utc: -5, cat: 'inventory', w: 0.2 },
  fr: { cur: 'EUR', sym: '€', rate: 0.92, utc: 1, cat: 'travel', w: 0.9 },
  es: { cur: 'EUR', sym: '€', rate: 0.92, utc: 1, cat: 'travel', w: 0.6 },
  it: { cur: 'EUR', sym: '€', rate: 0.92, utc: 1, cat: 'inventory', w: 0.6 },
  pt: { cur: 'EUR', sym: '€', rate: 0.92, utc: 0, cat: 'saas', w: 0.5 },
  ch: { cur: 'CHF', sym: 'CHF ', rate: 0.88, utc: 1, cat: 'saas', w: 0.5 },
  se: { cur: 'SEK', sym: 'kr ', rate: 10.6, utc: 1, cat: 'saas', w: 0.4 },
  dk: { cur: 'DKK', sym: 'kr ', rate: 6.9, utc: 1, cat: 'saas', w: 0.35 },
  no: { cur: 'NOK', sym: 'kr ', rate: 10.9, utc: 1, cat: 'travel', w: 0.25 },
  fi: { cur: 'EUR', sym: '€', rate: 0.92, utc: 2, cat: 'saas', w: 0.2 },
  pl: { cur: 'PLN', sym: 'zł ', rate: 4, utc: 1, cat: 'saas', w: 0.45 },
  cz: { cur: 'CZK', sym: 'Kč ', rate: 23.3, utc: 1, cat: 'saas', w: 0.25 },
  at: { cur: 'EUR', sym: '€', rate: 0.92, utc: 1, cat: 'travel', w: 0.2 },
  gr: { cur: 'EUR', sym: '€', rate: 0.92, utc: 2, cat: 'travel', w: 0.2 },
  tr: { cur: 'TRY', sym: '₺', rate: 34, utc: 3, cat: 'inventory', w: 0.35 },
  il: { cur: 'ILS', sym: '₪', rate: 3.7, utc: 2, cat: 'saas', w: 0.4 },
  sa: { cur: 'SAR', sym: 'SAR ', rate: 3.75, utc: 3, cat: 'travel', w: 0.2 },
  eg: { cur: 'EGP', sym: 'E£', rate: 48, utc: 2, cat: 'inventory', w: 0.15 },
  za: { cur: 'ZAR', sym: 'R ', rate: 18.2, utc: 2, cat: 'travel', w: 0.2 },
  ng: { cur: 'NGN', sym: '₦', rate: 1550, utc: 1, cat: 'saas', w: 0.2 },
  ke: { cur: 'KES', sym: 'KSh ', rate: 129, utc: 3, cat: 'travel', w: 0.12 },
  ma: { cur: 'MAD', sym: 'MAD ', rate: 9.9, utc: 1, cat: 'travel', w: 0.12 },
  pk: { cur: 'PKR', sym: 'Rs ', rate: 278, utc: 5, cat: 'saas', w: 0.2 },
  my: { cur: 'MYR', sym: 'RM ', rate: 4.5, utc: 8, cat: 'inventory', w: 0.25 },
  th: { cur: 'THB', sym: '฿', rate: 34.5, utc: 7, cat: 'travel', w: 0.3 },
  vn: { cur: 'VND', sym: '₫', rate: 25400, utc: 7, cat: 'inventory', w: 0.4 },
  id: { cur: 'IDR', sym: 'Rp ', rate: 15800, utc: 7, cat: 'inventory', w: 0.3 },
  ph: { cur: 'PHP', sym: '₱', rate: 58, utc: 8, cat: 'saas', w: 0.3 },
  cn: { cur: 'CNY', sym: 'CN¥', rate: 7.25, utc: 8, cat: 'inventory', w: 1 },
  hk: { cur: 'HKD', sym: 'HK$', rate: 7.8, utc: 8, cat: 'inventory', w: 0.4 },
  tw: { cur: 'TWD', sym: 'NT$', rate: 32.5, utc: 8, cat: 'inventory', w: 0.35 },
  kr: { cur: 'KRW', sym: '₩', rate: 1390, utc: 9, cat: 'inventory', w: 0.4 },
  nz: { cur: 'NZD', sym: 'NZ$', rate: 1.68, utc: 13, cat: 'travel', w: 0.2 },
  is: { cur: 'ISK', sym: 'kr ', rate: 138, utc: 0, cat: 'travel', w: 0.1 },
};
const EARTH = 24901;   // miles round the equator

const CLASSIC = {
  2026: {
    spend: 4821930, cards: 1284, firstCard: 0, ticket: 118,
    wires: { in: 812400, out: 214750 }, charge: 47218,
    order: ['meta', 'google', 'tiktok', 'aws', 'anthropic', 'shopify', 'flexport', 'klaviyo', 'delta', 'alibaba', 'northbeam', 'figma'],
    paid: [11, 11, 9, 12, 10, 12, 7, 12, 8, 5, 11, 12], uniqueMerchants: 83, software: 19,
    peakHour: 23, night: 0.72, streak: 287,
    places: ['ca', 'mx', 'gb', 'ie', 'nl', 'de', 'ae', 'in', 'sg', 'jp', 'au'], crossBorder: 0.27,
    agents: { api: 900, mcp: 304 }, automation: 0.35,
    rank: { overall: 412, pct: 4.2, vPct: 4, vSize: 1940 },
    ranks: { volume: [6, 4], spike: [9, 8], issued: [0.8, 1], map: [3, 2], agents: [2, 1], hours: [11, 13], streak: [3, 3], returned: [5, 6] },
    cashback: 31400, yield: 16800,
    hours: 312, longest: 6.5,
  },
  2025: {
    spend: 3236900, cards: 212, firstCard: 0, ticket: 131,
    wires: { in: 540000, out: 162300 }, charge: 38640,
    order: ['meta', 'google', 'tiktok', 'aws', 'shopify', 'klaviyo', 'flexport', 'anthropic', 'delta', 'alibaba', 'figma', 'northbeam'],
    paid: [12, 12, 10, 12, 12, 11, 6, 7, 6, 4, 12, 5], uniqueMerchants: 61, software: 14,
    peakHour: 14, night: 0.16, streak: 203,
    places: ['ca', 'mx', 'gb', 'nl', 'de', 'in'], crossBorder: 0.1,
    agents: { api: 36, mcp: 0 }, automation: 0.08,
    rank: { overall: 1180, pct: 14, vPct: 9, vSize: 1420 },
    ranks: { volume: [15, 11], spike: [24, 21], issued: [9, 7], map: [12, 10], agents: [41, 30], hours: [19, 22], streak: [8, 9], returned: [14, 12] },
    cashback: 21050, yield: 9450,
    shift: { ads: 0.07, saas: -0.07 },
    hours: 208, longest: 4.5,
  },
  2024: {
    spend: 1912400, cards: 38, firstCard: 1, ticket: 146,
    wires: null, charge: 21900,
    order: ['google', 'meta', 'shopify', 'aws', 'flexport', 'klaviyo', 'tiktok', 'delta', 'alibaba', 'figma', 'anthropic', 'northbeam'],
    paid: [5, 5, 5, 4, 3, 4, 3, 2, 2, 5, 1, 1], uniqueMerchants: 34, software: 9,
    peakHour: 1, night: 1.5, streak: 11,
    places: ['ca', 'gb'], crossBorder: 0.04,
    agents: { api: 0, mcp: 0 }, automation: 0,
    rank: { overall: 4310, pct: 38, vPct: 31, vSize: 1105 },
    ranks: { volume: [39, 33], spike: [41, 36], issued: [44, 40], map: [60, 58], hours: [48, 45], streak: [70, 66], returned: [37, 30] },
    cashback: 12430, yield: 0,
    hours: 96, longest: 3,
  },
};

const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();
const rad = (d) => (d * Math.PI) / 180;

/** Great-circle distance in miles. */
export function miles(a, b) {
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(h));
}

/** Share of transactions in each hour of the day, in the HQ time zone. */
function buildHours(rnd, peakHour, night) {
  const g = (h, m, s) => { const d = Math.min(Math.abs(h - m), 24 - Math.abs(h - m)); return Math.exp(-(d * d) / (2 * s * s)); };
  const day = peakHour >= 8 && peakHour <= 19 ? peakHour : 14;
  const late = peakHour >= 8 && peakHour <= 19 ? 23 : peakHour;
  const raw = [];
  for (let h = 0; h < 24; h++) {
    raw.push((0.06 + g(h, day, 3.1) + 0.35 * g(h, 10, 1.6) + night * 1.75 * g(h, late, 1.25)) * (0.93 + 0.14 * rnd()));
  }
  const sum = raw.reduce((a, b) => a + b, 0);
  return raw.map((v) => v / sum);
}

function buildMonth(Y, m) {
  const rnd = seeded(Y.year * 100 + m + 1);
  const dim = daysIn(Y.year, m);
  const first = new Date(Y.year, m, 1).getDay();
  const wd = [0.55, 1, 1.12, 1.06, 1, 0.92, 0.6];
  const dw = Array.from({ length: dim }, (_, d) => wd[(first + d) % 7] * (0.7 + 0.6 * rnd()));
  const bf = BLACK_FRIDAY[Y.year] - 1;
  if (m === 10) {
    dw[bf] *= 9;
    dw[bf - 1] *= 1.3;
    if (dw[bf + 3] !== undefined) dw[bf + 3] *= 1.7;
  }
  const spend = Y.spendM[m];
  const daily = allocate(spend, dw);
  let bi = 0;
  daily.forEach((v, i) => { if (v > daily[bi]) bi = i; });

  const jitter = Y.merchants.map((x) => x.share * (0.7 + 0.6 * rnd()));
  const jsum = jitter.reduce((a, b) => a + b, 0);
  const tail = 1 - Y.merchants.reduce((a, x) => a + x.share, 0);   // (the year's long tail: build)
  const merchants = Y.merchants
    .map((x, i) => ({ ...x, amount: Math.round((spend * (1 - tail) * jitter[i]) / jsum) }))
    .sort((a, b) => b.amount - a.amount)
    .map((x, i) => ({ ...x, rank: i + 1, share: x.amount / spend }));

  let prev = m > 0 ? Y.spendM[m - 1] : null;
  if (prev === null && PROFILE[Y.year - 1]) prev = getYear(Y.year - 1).spendM[11];

  return {
    index: m, name: MONTHS_LONG[m], short: MONTHS[m], days: dim,
    spend, cards: Y.cardsM[m], daily,
    biggestDay: { day: bi + 1, amount: daily[bi], label: `${MONTHS_LONG[m]} ${bi + 1}` },
    merchants,
    delta: prev ? (spend - prev) / prev : null,
    isPeak: m === Y.peakMonth,
  };
}

/**
 * The places a year paid, each with its own books: what went there (it adds up to the year's money abroad), in how
 * many payments, in which months, its biggest and its first payment, its money and its clock against HQ's.
 */
function placesOf(year, P, prior) {
  const rnd = seeded(year * 131 + 7);
  const total = Math.round(P.spend * P.crossBorder);
  const was = prior ? new Set(prior.places) : null;
  const amounts = allocate(total, P.places.map((id) => BOOKS[id].w * (0.75 + 0.5 * rnd())));
  const out = P.places.map((id, i) => {
    const B = BOOKS[id], at = PLACES[id], amount = amounts[i];
    const mi = Math.round(miles(account.hq, at));
    const isNew = !!was && !was.has(id);
    // Places that are old friends are paid from January; a new one starts later in the year.
    const from = isNew ? 2 + Math.floor(rnd() * 7) : rnd() < 0.7 ? 0 : 1 + Math.floor(rnd() * 2);
    const monthly = allocate(amount, SEASON.map((s, m) => (m < from || (m > from && rnd() < 0.1) ? 0 : s * (0.4 + 1.2 * rnd()))));
    const months = monthly.filter((v) => v > 0).length;
    // (an average payment stays well under the year's biggest single charge, however far away or big the business)
    const ticket = Math.min(P.charge ? P.charge / 2 : Infinity, P.ticket * (1.2 + 2.6 * rnd()) * (1 + mi / 9000));
    const payments = Math.max(months, Math.round(amount / ticket));
    let bm = 0;
    monthly.forEach((v, m) => { if (v > monthly[bm]) bm = m; });
    const fm = monthly.findIndex((v) => v > 0);
    // (never above the year's biggest single charge: with payments sized to the business, a country's biggest could pass it)
    const big = Math.min(monthly[bm], P.charge || Infinity, Math.round((amount / payments) * (3 + 5 * rnd()) / 10) * 10);
    const bd = 1 + Math.floor(rnd() * daysIn(year, bm)), fd = 1 + Math.floor(rnd() * Math.min(12, daysIn(year, fm)));
    // Their working day (9 to 5 there) against HQ's night (10 pm to 6 am): the share of it that lands while New York sleeps.
    let asleep = 0;
    const tz = B.utc - (account.hq.utc ?? -5);
    for (let h = 9; h < 17; h++) { const at0 = (((h - Math.round(tz)) % 24) + 24) % 24; if (at0 >= 22 || at0 < 6) asleep++; }
    return {
      id, ...at, miles: mi, amount, payments, monthly, months,
      ticket: Math.round(amount / payments),
      biggest: { amount: big, month: bm, label: `${MONTHS_LONG[bm]} ${bd}` },
      first: { month: fm, label: `${MONTHS_LONG[fm]} ${fd}` },
      cur: B.cur, sym: B.sym, rate: B.rate, local: Math.round(amount * B.rate),
      tz, asleep: asleep / 8,
      flight: Math.round(mi / 500 + 0.7),
      cat: B.cat, catLabel: CAT_LABEL[B.cat],
      vendors: Math.max(1, Math.round((1 + 11 * (amount / Math.max(...amounts))) * (0.7 + 0.6 * rnd()))),
      isNew,
    };
  });
  [...out].sort((a, b) => b.amount - a.amount).forEach((c, k) => { c.rank = k + 1; c.share = c.amount / Math.max(1, total); });
  return out.sort((a, b) => b.miles - a.miles);
}

function build(year) {
  const P = PROFILE[year];
  const rnd = seeded(year * 7919 + 13);
  const prior = PROFILE[year - 1] || null;          // a full prior year, or nothing
  const days = daysIn(year, 1) === 29 ? 366 : 365;

  // ---- volume
  const w = SEASON.map((s) => s * (0.93 + 0.14 * rnd()));
  const spendM = allocate(P.spend, w);
  let peakMonth = 0;
  spendM.forEach((v, i) => { if (v > spendM[peakMonth]) peakMonth = i; });
  const active = spendM.filter((v) => v > 0).length;

  // ---- issued
  const cw = w.map((x, m) => (m < P.firstCard ? 0 : x * (0.8 + 0.4 * rnd())));
  const cardsM = allocate(P.cards, cw);
  const openedBefore = account.opened.year < year;
  const tier = P.cards <= 5 ? 1 : P.cards <= 20 ? 2 : P.cards <= 50 ? 3 : P.cards <= 100 ? 4 : 5;

  // ---- vendors
  const merchants = P.order.map((id, i) => ({
    id, ...MERCHANT[id], rank: i + 1, share: SHARES[i],
    amount: Math.round(P.spend * SHARES[i]),
    months: P.paid[i],
  }));
  const top5 = merchants.slice(0, 5);
  // Most loyal = paid in the most distinct months; ties go to the bigger spender.
  const loyal = merchants.reduce((a, b) => (b.months > a.months ? b : a));

  // ---- mix
  const share = { ads: 0, saas: 0, travel: 0, inventory: 0, other: 0 };
  for (const m of merchants) share[m.cat] += m.share;
  // (The long tail is whatever the named vendors leave: a shop with two names on its books has a long tail of 54%,
  // not the 14% left after twelve, or the mix would add up to half the year. Twelve names: the same tail as always.)
  const tail = 1 - merchants.reduce((a, m) => a + m.share, 0);
  for (const k of Object.keys(TAIL_SPLIT)) share[k] += tail * TAIL_SPLIT[k];
  for (const k of Object.keys(P.shift || {})) share[k] += P.shift[k];   // unnamed long-tail merchants
  const mix = CATEGORIES.map((c) => ({ id: c.id, label: c.label, share: share[c.id], amount: Math.round(P.spend * share[c.id]) }));
  const topCat = mix.reduce((a, b) => (b.share > a.share ? b : a));

  // ---- clock
  const hours = buildHours(rnd, P.peakHour, P.night);
  let peakHour = 0;
  hours.forEach((v, h) => { if (v > hours[peakHour]) peakHour = h; });
  let lateShare = 0;
  hours.forEach((v, h) => { if (h >= 22 || h < 5) lateShare += v; });
  const quarters = [0, 1, 2, 3].map((q) => spendM[q * 3] + spendM[q * 3 + 1] + spendM[q * 3 + 2]);
  const hardestQuarter = quarters.indexOf(Math.max(...quarters)) + 1;

  // ---- map: every place paid, with its own year (money, payments, clock), farthest first
  const countries = placesOf(year, P, prior);
  const abroad = {
    amount: countries.reduce((a, c) => a + c.amount, 0),
    payments: countries.reduce((a, c) => a + c.payments, 0),
    // Every payment abroad as a trip from HQ: how far they went between them.
    paymentMiles: countries.reduce((a, c) => a + c.payments * c.miles, 0),
    zones: new Set([0, ...countries.map((c) => c.tz)]).size,
    top: countries.reduce((a, c) => (!a || c.amount > a.amount ? c : a), null),
    newest: countries.filter((c) => c.isNew).sort((a, b) => b.first.month - a.first.month)[0] || null,
  };
  abroad.laps = abroad.paymentMiles / EARTH;

  // ---- time signed in: hours signed in, by week
  const wk = Array.from({ length: 52 }, (_, i) => (0.55 + 0.9 * rnd()) * (0.8 + 2.4 * SEASON[Math.min(11, Math.floor(i / 4.34))] * 4));
  const wsum = wk.reduce((a, b) => a + b, 0);
  const weeks = wk.map((v) => Math.round(((v / wsum) * P.hours) * 10) / 10);
  let peakWeek = 0;
  weeks.forEach((v, i) => { if (v > weeks[peakWeek]) peakWeek = i; });
  const weekOf = (i) => { const d = new Date(year, 0, 1 + i * 7); return `${MONTHS_LONG[d.getMonth()]} ${d.getDate()}`; };

  // ---- agents, returned
  const agents = { ...P.agents, total: P.agents.api + P.agents.mcp };
  const returned = P.cashback + P.yield;

  const Y = {
    year, days,
    // volume
    spend: P.spend, spendM, peakMonth,
    avgMonth: Math.round(P.spend / Math.max(1, active)),
    yoy: prior ? (P.spend - prior.spend) / prior.spend : null,
    wires: P.wires,
    // spike (filled in below, once the days exist)
    daily: null, spike: null, charge: P.charge,
    // issued
    cards: P.cards, cardsM, tier,
    firstCardMonth: MONTHS_LONG[cardsM.findIndex((v) => v > 0)],
    since: openedBefore ? account.opened.year : null,
    // vendors
    merchants, top5, loyal, uniqueMerchants: P.uniqueMerchants, software: P.software,
    // mix
    mix, topCat, fastest: null,
    // clock
    hours, peakHour, peakShare: hours[peakHour], lateShare,
    hardestQuarter, streak: P.streak,
    // map
    hq: account.hq, countries, crossBorder: P.crossBorder, abroad,
    // agents
    agents, automation: P.automation,
    // standing
    // `ranks` holds one pair per figure: where it falls across everyone, and
    // inside the business's own vertical (both as "top N percent").
    rank: P.rank, ranks: P.ranks || {}, vertical: account.vertical,
    // returned
    cashback: P.cashback, yield: P.yield, returned,
    // time signed in
    // (a session is never longer than the busiest week it sits in: a light year's 1.3-hour week has no 5-hour sitting)
    hoursIn: P.hours, weeks, peakWeek, weekLabels: weeks.map((_, i) => weekOf(i)),
    longestSession: Math.min(P.longest, weeks[peakWeek] >= 0.5 ? Math.floor(weeks[peakWeek] * 2) / 2 : weeks[peakWeek]),
    // the business most like this one (anonymous: a place and a size, never a name); found below
    twin: null,
    contact: account.contact, first: account.first,
  };

  // Fastest-growing category against the prior year (only when that year is full).
  if (prior) {
    const before = getYear(year - 1);
    let best = null;
    for (const c of mix) {
      const was = before.mix.find((x) => x.id === c.id).amount;
      if (was < before.spend * 0.02) continue;        // too small to call it growth
      const growth = c.amount / was - 1;
      if (!best || growth > best.growth) best = { id: c.id, label: c.label, growth };
    }
    // (A year where every kind of spend fell has no fastest-growing one: nothing to call "+-33%".)
    Y.fastest = best && best.growth > 0 ? best : null;
  }

  const monthCache = new Map();
  Y.month = (m) => {
    if (m < 0 || m > 11) return null;
    if (!monthCache.has(m)) monthCache.set(m, buildMonth(Y, m));
    return monthCache.get(m);
  };

  // Every day of the year, and the one that stands above the rest.
  const daily = [];
  const monthStart = [];
  for (let m = 0; m < 12; m++) { monthStart.push(daily.length); daily.push(...Y.month(m).daily); }
  let doy = 0;
  daily.forEach((v, i) => { if (v > daily[doy]) doy = i; });
  let sm = 11;
  while (monthStart[sm] > doy) sm--;
  Y.daily = daily;
  Y.monthStart = monthStart;
  Y.spike = { doy, month: sm, day: doy - monthStart[sm] + 1, label: `${MONTHS_LONG[sm]} ${doy - monthStart[sm] + 1}`, amount: daily[doy] };

  // ---- standing: score every type, keep the best
  const scores = typeScores({
    countries: countries.length, crossBorder: P.crossBorder, ads: share.ads, software: P.software,
    lateShare, yoy: Y.yoy, agents: agents.total, automation: P.automation,
  });
  Y.scores = scores;
  Y.type = bestType(scores);

  // ---- twin
  Y.twin = twinOf(Y);

  return Y;
}

/** How strongly a business is each type. A score of 1 means "meets the bar for this type". */
export function typeScores(f) {
  return {
    globetrotter: (f.countries / 8 + f.crossBorder / 0.2) / 2,
    admachine: f.ads / 0.55,
    saas: f.software / 25,
    nightshift: f.lateShare / 0.3,
    rocket: f.yoy == null ? 0 : f.yoy / 1.0,
    operator: (f.agents / 1500 + f.automation / 0.6) / 2,
  };
}
export const bestType = (s) => TYPE_IDS.reduce((a, b) => (s[b] > s[a] ? b : a));

// ---------------------------------------------------------------- twins
//
// The twin is the business here whose year moved most like this one: found
// by comparing how the money moved, never by name, and shown only as a place,
// a vertical and a headcount. In the product the crowd below is every other
// account's same year; here it is a seeded crowd of made-up ones, so the twin
// (and everything said about it) comes out of the comparison rather than
// being written down.

const CITIES = [
  ['Austin', 'Texas'], ['Denver', 'Colorado'], ['Portland', 'Oregon'], ['Nashville', 'Tennessee'], ['Miami', 'Florida'],
  ['Chicago', 'Illinois'], ['Los Angeles', 'California'], ['San Diego', 'California'], ['Boulder', 'Colorado'],
  ['Salt Lake City', 'Utah'], ['Atlanta', 'Georgia'], ['Seattle', 'Washington'], ['Minneapolis', 'Minnesota'],
  ['Raleigh', 'North Carolina'], ['Phoenix', 'Arizona'], ['Charleston', 'South Carolina'], ['Toronto', 'Canada'],
  ['Vancouver', 'Canada'], ['Montreal', 'Canada'], ['Mexico City', 'Mexico'], ['London', 'United Kingdom'],
  ['Manchester', 'United Kingdom'], ['Dublin', 'Ireland'], ['Lisbon', 'Portugal'], ['Amsterdam', 'Netherlands'],
  ['Berlin', 'Germany'], ['Copenhagen', 'Denmark'], ['Stockholm', 'Sweden'], ['Barcelona', 'Spain'],
  ['Tel Aviv', 'Israel'], ['Dubai', 'UAE'], ['Singapore', 'Singapore'], ['Sydney', 'Australia'],
  ['Melbourne', 'Australia'], ['Auckland', 'New Zealand'], ['Tokyo', 'Japan'], ['Seoul', 'South Korea'],
  ['São Paulo', 'Brazil'], ['Cape Town', 'South Africa'],
];
// Each vertical's usual split of spend [ads, saas, travel, inventory, other], and how much of the crowd it is.
const VERTICALS = [
  ['e-commerce', [0.46, 0.2, 0.05, 0.19, 0.1], 0.34],
  ['agency', [0.55, 0.22, 0.08, 0.02, 0.13], 0.16],
  ['software', [0.24, 0.5, 0.08, 0.03, 0.15], 0.2],
  ['retail', [0.22, 0.12, 0.04, 0.48, 0.14], 0.12],
  ['logistics', [0.08, 0.16, 0.3, 0.3, 0.16], 0.08],
  ['travel', [0.14, 0.14, 0.52, 0.05, 0.15], 0.1],
];
const CROWD = 4000;
const MATCH_MIN = 85;                 // below this the closest business is not a twin, and the chapter drops out

/** Everyone else here that year, as the matcher sees them. */
function crowd(Y) {
  const year = Y.year;
  const rnd = seeded(year * 104729 + 77);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  const between = (a, b) => Math.exp(Math.log(a) + (Math.log(b) - Math.log(a)) * rnd());   // spread evenly on a log scale
  const cities = CITIES.filter(([c]) => c !== account.hq.city);
  const around = CLASSIC_ON ? null : { people: account.people || 10, reach: Math.max(1, Y.countries.length / 12) };
  const out = [];
  for (let i = 0; i < CROWD; i++) {
    let r = rnd(), v = 0;
    while (r > VERTICALS[v][2] && v < VERTICALS.length - 1) { r -= VERTICALS[v][2]; v++; }
    const [vertical, base] = VERTICALS[v];
    const raw = base.map((b) => b * Math.exp(0.45 * gauss()));
    const sum = raw.reduce((a, b) => a + b, 0);
    const mix = Object.fromEntries(CATEGORIES.map((c, k) => [c.id, raw[k] / sum]));
    const night = rnd() < 0.3;
    const peakHour = night ? (20 + Math.floor(rnd() * 7)) % 24 : Math.round(Math.min(18, Math.max(8, 13 + 2.5 * gauss())));
    const lateShare = night ? 0.2 + 0.3 * rnd() : 0.03 + 0.16 * rnd();
    // (Around this business's own size: a one-person shop is matched among small ones, a fleet among fleets.)
    const people = Math.round(around ? between(Math.max(1, around.people / 6), Math.max(3, around.people * 6)) : between(2, 60));
    const countries = Math.max(0, Math.floor(between(1, (vertical === 'travel' || vertical === 'logistics' ? 22 : 16) * (around ? around.reach : 1))) - 1);
    const since = Math.min(year, 2020 + Math.floor(rnd() * (year - 2019)));
    const seasonal = vertical === 'e-commerce' || vertical === 'retail';
    const agents = Math.floor(between(1, 2400)) - 1;
    out.push({
      city: cities[Math.floor(rnd() * cities.length)][0], vertical, people, since, mix, peakHour, lateShare, countries,
      cards: Math.round(people * between(1.5, 90)),
      spend: Math.round(around ? between(Y.spend / 8, Y.spend * 8) : between(3e5, 1.5e7)),
      peakMonth: seasonal && rnd() < 0.75 ? 10 : Math.floor(rnd() * 12),
      type: bestType(typeScores({
        countries, crossBorder: countries * 0.022 * (0.5 + rnd()), ads: mix.ads, software: Math.round(4 + mix.saas * 60 * (0.6 + 0.8 * rnd())),
        lateShare, yoy: since === year ? null : 0.3 + 0.4 * gauss(), agents, automation: (agents / 4000) * (0.5 + rnd()),
      })),
    });
    out[i].region = CITIES.find(([c]) => c === out[i].city)[1];
  }
  return out;
}

/**
 * How far apart two years are, one figure at a time, in units of "a noticeable
 * difference": three points of share, an hour and a half on the clock, six
 * points of late-night swipes, about half as many cards again, a quarter more
 * or fewer dollars, a country and a half.
 */
function gapsBetween(Y, p) {
  const dh = Math.abs(Y.peakHour - p.peakHour);
  return [
    ...Y.mix.map((c) => ({ key: c.id, gap: (Math.abs(c.share - p.mix[c.id]) * 100) / 3 })),
    { key: 'hour', gap: Math.min(dh, 24 - dh) / 1.5 },
    { key: 'late', gap: Math.abs(Y.lateShare - p.lateShare) / 0.06 },
    { key: 'cards', gap: Math.abs(Math.log(p.cards / Math.max(1, Y.cards))) / 0.45 },
    { key: 'spend', gap: Math.abs(Math.log(p.spend / Y.spend)) / 0.25 },
    { key: 'countries', gap: Math.abs(p.countries - Y.countries.length) / 1.5 },
  ];
}

/**
 * The twin: the business of the same type whose year is closest to this one
 * on everything but its single biggest difference (volume excepted). Leaving that one out is
 * what makes it a twin rather than an average: two businesses that match on
 * nearly everything and part on one thing are more alike, and more
 * interesting, than two that are a little off everywhere. The difference it
 * was forgiven is kept, and said out loud.
 */
function twinOf(Y) {
  let best = null;
  for (const p of crowd(Y)) {
    if (p.type !== Y.type) continue;
    const gaps = gapsBetween(Y, p);
    // (Volume is never the one forgiven: a twin moves about as much money, or it is a different kind of business.)
    const top = Math.max(...gaps.filter((g) => g.key !== 'spend').map((g) => g.gap));
    const kept = gaps.reduce((a, g) => a + g.gap, 0) - top;
    const d = kept / (gaps.length - 1) + (p.vertical === account.vertical ? 0 : 0.35);
    if (!best || d < best.d) best = { p, d, gaps };
  }
  if (!best) return null;
  const match = Math.round(Math.min(99, 100 - 9 * best.d));
  if (match < MATCH_MIN) return null;
  const { p } = best;
  return {
    city: p.city, region: p.region, vertical: p.vertical, people: p.people, since: p.since, type: p.type,
    mix: p.mix, peakHour: p.peakHour, lateShare: p.lateShare, cards: p.cards, countries: p.countries, peakMonth: p.peakMonth,
    spendRatio: p.spend / Y.spend, match,
    gaps: best.gaps.sort((a, b) => a.gap - b.gap),               // closest first; the last is where they part
  };
}

/**
 * Other businesses to play Wrapped Party against. In the product these are
 * real accounts that accepted an invite; here they are made up, with numbers
 * scaled off this business so every round is a contest.
 */
export function friends(Y) {
  const far = Y.countries.length ? Y.countries[0].miles : 0;
  return [
    { id: 'kestrel', name: 'Kestrel Supply', type: 'rocket', spend: Math.round(Y.spend * 1.34), cards: Math.round(Y.cards * 0.42), miles: Math.round(far * 0.62), hours: Math.round(Y.hoursIn * 0.7), returned: Math.round(Y.returned * 1.18) },
    { id: 'ottoline', name: 'Ottoline Studio', type: 'saas', spend: Math.round(Y.spend * 0.58), cards: Math.round(Y.cards * 1.6 + 9), miles: Math.round(far * 0.35 + 420), hours: Math.round(Y.hoursIn * 1.45), returned: Math.round(Y.returned * 0.52) },
  ];
}

// ---------------------------------------------------------------- the company, dealt
//
// Who the demo business is, and its three years, from one seed. Everything below the numbers here (months, days,
// merchants' months, places' books, the clock, the twin's crowd) is worked out from them as before, with the seed
// mixed into every generator, so a company and everything said about it come out the same for the same seed.

const SEED_OK = /^[a-z0-9]{1,16}$/;
export const SCALES = ['tiny', 'small', 'mid', 'big', 'huge'];
const CLASSIC_SEED = 'northlight';
const params = (() => { try { return new URLSearchParams(location.search); } catch (_) { return null; } })();

/** The seed for this page: `?seed=`, else one handed over for this load (a party joined in the page), else new. */
function pickSeed() {
  const asked = params && (params.get('seed') || '').toLowerCase();
  if (asked && SEED_OK.test(asked)) return asked;
  try {
    const next = sessionStorage.getItem('slashed.seed.next');
    if (next) { sessionStorage.removeItem('slashed.seed.next'); if (SEED_OK.test(next)) return next; }
  } catch (_) { /* storage off */ }
  let r = '';
  try { r = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => (b % 36).toString(36)).join(''); } catch (_) { r = Math.random().toString(36).slice(2, 10); }
  return r || 'a';
}
export const SEED = pickSeed();
export const CLASSIC_ON = SEED === CLASSIC_SEED;
const H = CLASSIC_ON ? 0 : hashSeed(SEED);
/** A generator for one part of the year, from the company's seed (the classic company: exactly as it always was). */
function seeded(n) { return mulberry32((n ^ H) | 0); }
function hashSeed(str) { let h = 2166136261; for (const c of String(str)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

const FIRSTS = ['Mason', 'Ava', 'Theo', 'Nora', 'Kai', 'Priya', 'Mateo', 'Zoe', 'Omar', 'Lena', 'Diego', 'Yuki', 'Sam', 'Ines',
  'Malik', 'Freya', 'Arjun', 'Chloe', 'Bo', 'Esperanza', 'Jo', 'Bartholomew', 'Anastasia', 'Leo', 'Maximiliana', 'Wren', 'Kofi', 'Ali'];
const LASTS = ['Warner', 'Okafor', 'Lindqvist', 'Nakamura', 'Reyes', 'Patel', 'Kim', 'Moreau', 'Fischer', 'Hale', 'Ng', 'Silva',
  'Abernathy-Whitfield', 'Ito', 'Byrne', 'Castellanos', 'Li', 'Osei', 'Van der Berg', 'Romanova-Hughes', 'Fox', 'Oyelaran'];
const NAME_A = ['Northlight', 'Kestrel', 'Juniper', 'Atlas', 'Copperline', 'Fern & Field', 'Halcyon', 'Ostrander', 'Bluebird',
  'Monarch', 'Quarry', 'Saltbox', 'Tidewater', 'Hollingsworth-Abernathy', 'Ivy', 'Ember', 'Pioneer', 'Larkspur', 'Velvet Hammer',
  'Second Breakfast', 'Lumen', 'Granite & Gold', 'Mosaic', 'Orbit', 'Paper Crane', 'Riverbend', 'Zed'];
const NAME_B = {
  'e-commerce': ['Commerce', 'Goods', 'Supply Co.', 'Shop', 'Outfitters', 'Brands', 'Direct'],
  agency: ['Studio', 'Creative', 'Media', 'Agency', 'Partners', 'Collective'],
  software: ['Labs', 'Software', 'Systems', 'AI', 'Cloud', 'Technologies'],
  retail: ['Market', 'Mercantile', 'General Store', 'Trading Co.', 'Retail Group'],
  logistics: ['Logistics', 'Freight', 'Shipping', 'Logistics International', 'Haulage'],
  travel: ['Travel', 'Journeys', 'Expeditions', 'Getaways', 'Voyages'],
};
// Where a dealt company keeps its HQ: [city, country, place code (its own country, never paid "abroad"), lat, lon, utc].
const HQS = [
  ['New York', 'United States', 'us', 40.7128, -74.006, -5], ['San Francisco', 'United States', 'us', 37.77, -122.42, -8],
  ['Los Angeles', 'United States', 'us', 34.05, -118.24, -8], ['Austin', 'United States', 'us', 30.27, -97.74, -6],
  ['Chicago', 'United States', 'us', 41.88, -87.63, -6], ['Miami', 'United States', 'us', 25.76, -80.19, -5],
  ['Denver', 'United States', 'us', 39.74, -104.99, -7], ['Seattle', 'United States', 'us', 47.61, -122.33, -8],
  ['Boston', 'United States', 'us', 42.36, -71.06, -5], ['Nashville', 'United States', 'us', 36.16, -86.78, -6],
  ['Toronto', 'Canada', 'ca', 43.65, -79.38, -5], ['London', 'United Kingdom', 'gb', 51.51, -0.13, 0],
  ['Berlin', 'Germany', 'de', 52.52, 13.4, 1], ['Sydney', 'Australia', 'au', -33.87, 151.21, 11],
  ['Singapore', 'Singapore', 'sg', 1.35, 103.82, 8], ['Mexico City', 'Mexico', 'mx', 19.43, -99.13, -6],
];
// Spend in the dealt year, by size (dollars, spread evenly on a log scale between the two).
const SIZE = { tiny: [300, 40000], small: [40000, 600000], mid: [6e5, 1.5e7], big: [1.5e7, 3e8], huge: [3e8, 9e9] };
// (a plain refresh's mid starts at $2M a year, so even the smallest dealt company fills every animation)
const DEALT_FLOOR = { mid: [2e6, 1.5e7] };
// Which vendors a vertical leans on: a weight for each spend category.
const LEAN = {
  'e-commerce': { ads: 3, saas: 2, travel: 0.5, inventory: 2.2, other: 0.4 },
  agency: { ads: 3.4, saas: 2.2, travel: 0.9, inventory: 0.2, other: 0.6 },
  software: { ads: 1.4, saas: 3.6, travel: 0.8, inventory: 0.2, other: 0.6 },
  retail: { ads: 1.4, saas: 1, travel: 0.4, inventory: 3.4, other: 1.2 },
  logistics: { ads: 0.5, saas: 1.2, travel: 2.2, inventory: 3, other: 0.8 },
  travel: { ads: 1.4, saas: 1, travel: 3.6, inventory: 0.3, other: 0.6 },
};

/** A company and its three years, from a generator `r`. `size`: one of SCALES, or chosen at random. */
function deal(r, size) {
  const between = (a, b) => a + (b - a) * r();
  const logb = (a, b) => Math.exp(Math.log(a) + (Math.log(b) - Math.log(a)) * r());
  const int = (a, b) => Math.floor(a + (b - a + 1) * r());
  const one = (xs) => xs[Math.floor(r() * xs.length)];
  const gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
  const shuffle = (xs) => { const a = xs.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  // Most people here are power users, so a plain refresh deals a sizable business (mid, big or huge); tiny and small
  // come only when asked for with ?scale=, to test the small end.
  if (!SCALES.includes(size)) { const x = r(); size = x < 0.3 ? 'mid' : x < 0.75 ? 'big' : 'huge'; }
  const tier = SCALES.indexOf(size);                       // 0 tiny … 4 huge
  const vertical = one(['e-commerce', 'e-commerce', 'agency', 'software', 'software', 'retail', 'logistics', 'travel']);
  const hq = one(HQS);
  const first = one(FIRSTS);
  const spend26 = Math.round(logb(...(ASKED ? SIZE[size] : DEALT_FLOOR[size] || SIZE[size])));
  const people = Math.round(clampN(spend26 / logb(50000, 350000), 1, 90000));
  const opened = { year: int(2012, 2024), month: int(1, 12) };

  // The money, back from this year: a year's growth is usually healthy, now and then a rocket, now and then a dip.
  const growth = () => (r() < 0.12 ? between(2.2, 8) : Math.exp(0.32 + 0.38 * gauss()));
  const spend = { 2026: spend26 };
  spend[2025] = Math.max(60, Math.round(spend[2026] / growth()));
  spend[2024] = Math.max(40, Math.round(spend[2025] / growth()));

  // The vendors on the books, by how much this vertical leans on each kind.
  const lean = LEAN[vertical];
  const bench = Object.keys(MERCHANT).map((id) => ({ id, w: lean[MERCHANT[id].cat] * (0.3 + r()) }));
  const nNamed = tier === 0 ? int(1, 5) : tier === 1 ? int(4, 9) : 12;
  const named = bench.sort((a, b) => b.w - a.w).slice(0, Math.min(nNamed, SHARES.length)).map((x) => x.id);
  // (Further back, the order moves a little: a vendor or two climbs or falls.)
  const reorder = (xs) => { const a = xs.slice(); for (let k = 0; k < 2; k++) { const i = int(0, a.length - 1), j = clampN(i + int(-2, 2), 0, a.length - 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const order = { 2026: named };
  order[2025] = reorder(named);
  order[2024] = reorder(order[2025]);

  // Where it paid: none for most small shops, a few for most, the whole map for the biggest.
  const abroad = shuffle(Object.keys(PLACES).filter((id) => id !== hq[2]));
  const reach = [int(0, 2), int(0, 6), int(0, 14), int(3, 32), int(12, abroad.length)][tier];
  const places = { 2026: abroad.slice(0, reach) };
  places[2025] = places[2026].slice(0, Math.max(0, reach - int(0, Math.ceil(reach / 3))));
  places[2024] = places[2025].slice(0, Math.max(0, places[2025].length - int(0, Math.ceil(places[2025].length / 2))));

  const nightOwl = r() < 0.3;
  const years = {};
  for (const y of [2026, 2025, 2024]) {
    const S = spend[y], k = S / spend26;                       // this year against the latest
    const ppl = Math.max(1, Math.round(people * Math.pow(k, 0.7)));
    const cards = tier === 0 ? int(1, 3) : Math.max(1, Math.round(ppl * logb(0.5, 6)));
    const n = order[y].length;
    // (a floor by size too: a fleet moving billions pays hundreds of vendors, never sixteen)
    const uniq = n + (tier === 0 ? int(0, 6) : Math.round(logb([4, 4, 20, 120, 600][tier], [12, 60, 300, 1800, 9000][tier]) * Math.pow(k, 0.4)));
    const saasNamed = order[y].filter((id) => MERCHANT[id].cat === 'saas').length;
    // (SaaS reaches the mix only through named SaaS vendors (the tail goes to travel, inventory and other), so a year
    // with none of them has no subscriptions either: never "2 subscriptions" beside "SaaS $0". The draw is kept.)
    const swDraw = Math.round(uniq * between(0.08, 0.4));
    const software = saasNamed ? clampN(swDraw, saasNamed, uniq) : 0;
    const pl = places[y];
    const api = r() < 0.35 ? 0 : Math.round(logb(1, [40, 600, 5000, 60000, 900000][tier]) * Math.pow(k, 0.8));
    const mcp = api === 0 || r() < 0.3 ? 0 : Math.round(api * between(0.05, 0.6));
    const overall = Math.max(1, Math.round(logb(1, 20000) * Math.pow(10, 1.5 - tier * 0.7)));
    const pctOf = (x) => Math.round(clampN(x, 0.1, 95) * 10) / 10;
    // (Volume, the biggest day and the hours rank by size, so a shop moving $3K is never "Top 1%" on volume; the
    // rest are looser. Either way two draws, so a seed deals the same company as before.)
    const rk = (bySize = false) => { const all = pctOf(bySize ? [90, 55, 20, 6, 0.8][tier] * logb(0.5, 2) : logb(0.3, 80) * Math.pow(2, 1.5 - tier)); return [all, pctOf(all * between(0.6, 1.3))]; };
    // (…and a year with next to none of a thing ranks low on it: one country abroad is never "Top 1%" on countries.)
    const rkAtLeast = (lo) => { const [all, mine] = rk(); return all >= lo ? [all, mine] : [pctOf(lo), pctOf((lo * mine) / all)]; };
    years[y] = {
      spend: S, cards,
      firstCard: y === opened.year ? Math.max(0, opened.month - 1) : y === 2024 && r() < 0.3 ? int(1, 4) : 0,
      ticket: Math.round(clampN(logb(...[[9, 300], [30, 900], [80, 2500], [200, 8000], [500, 25000]][tier]) * (vertical === 'travel' || vertical === 'logistics' ? 1.8 : 1), 2, Math.max(2, S / 4))),
      wires: tier === 0 || r() < 0.3 ? null : { in: Math.round(S * between(0.02, 0.4)), out: Math.round(S * between(0.01, 0.2)) },
      // (the biggest single charge stays under the biggest day, about 3% of a year: Northlight's is 1%)
      charge: Math.max(1, Math.round(S * between(0.002, 0.012))),
      order: order[y],
      paid: order[y].map((_, i) => int(tier === 0 ? 1 : Math.max(1, 9 - i), 12)),
      uniqueMerchants: uniq, software,
      peakHour: nightOwl ? (22 + int(0, 4)) % 24 : int(8, 19),
      night: nightOwl ? between(0.6, 1.6) : between(0, 0.3),
      streak: tier === 0 ? int(1, 21) : int(4, 365),
      places: pl, crossBorder: pl.length ? Math.round(clampN(between(0.01, 0.1) + pl.length * between(0.004, 0.014), 0.01, 0.8) * 100) / 100 : 0,
      agents: { api, mcp }, automation: Math.round(between(0, api >= 50 ? 0.85 : 0.1) * 100) / 100,
      rank: { overall, pct: pctOf((overall / 12000) * 100), vPct: pctOf((overall / 12000) * 100 * between(0.5, 1.6)), vSize: int(30, 3000) },
      ranks: { volume: rk(true), spike: rk(true), issued: rk(), map: rkAtLeast([90, 70, 45][pl.length] || 0), agents: rkAtLeast(api === 0 ? 90 : api < 50 ? 50 : 0), hours: rk(true), streak: rk(), returned: rk(true) },
      cashback: Math.round(S * between(0.002, 0.012)),
      yield: r() < 0.35 ? 0 : Math.round(S * between(0.0008, 0.006)),
      // (a fleet signs in for longer than a one-person shop: a floor by size, so a huge year is never 7 hours)
      hours: Math.round(clampN(logb([1, 8, 40, 150, 500][tier], [60, 300, 900, 2400, 6000][tier]) * Math.pow(k, 0.5), 1, 8000)),
      longest: Math.round(between(0.5, 14) * 2) / 2,
    };
  }
  const business = `${one(NAME_A)} ${one(NAME_B[vertical])}`;
  const owner = `${first} ${one(LASTS)}`;
  return {
    size,
    account: {
      business, owner, first, vertical, people, opened,
      hq: { city: hq[0], country: hq[1], code: hq[2], lat: hq[3], lon: hq[4], utc: hq[5] },
      contact: CONTACT,
    },
    years,
  };
}

const ASKED = params && SCALES.includes((params.get('scale') || '').toLowerCase()) ? params.get('scale').toLowerCase() : null;
const DEALT = CLASSIC_ON ? { size: 'classic', account: NORTHLIGHT, years: CLASSIC } : deal(mulberry32(hashSeed(`deal:${SEED}:${ASKED || ''}`)), ASKED);
/** The demo business: name, owner, vertical, where it is. */
export const account = DEALT.account;
/** The size this company was dealt at ('classic' for the fixed one). */
export const DEMO_SIZE = DEALT.size;
const PROFILE = DEALT.years;

const cache = new Map();
export function getYear(year) {
  if (!PROFILE[year]) return null;
  if (!cache.has(year)) cache.set(year, build(year));
  return cache.get(year);
}
