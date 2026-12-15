export const REGIONS = [
  { id: "us", label: "United States" },
  { id: "canada", label: "Canada" },
  { id: "uk", label: "UK & Ireland" },
  { id: "europe", label: "Europe" },
  { id: "apac", label: "Asia-Pacific" },
  { id: "mea", label: "Middle East & Africa" },
  { id: "latam", label: "Latin America" },
] as const;

export type RegionId = (typeof REGIONS)[number]["id"];

const US_STATES =
  "AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY";

const PATTERNS: [RegionId, RegExp][] = [
  [
    "us",
    new RegExp(
      `,\\s*(${US_STATES})\\b|\\b(united states|usa|u\\.s\\.|us|new york|nyc|san francisco|sf|bay area|seattle|austin|boston|chicago|denver|atlanta|washington|los angeles|miami|dallas|houston|raleigh|charlotte|palo alto|mountain view|menlo park|redwood city|san jose|san diego|philadelphia|pittsburgh|salt lake city|phoenix|portland|minneapolis|detroit|nashville|columbus|costa mesa|arlington|huntington beach|san mateo|sunnyvale)\\b`,
      "i",
    ),
  ],
  ["canada", /\b(canada|toronto|vancouver|montr[eé]al|ottawa|calgary|ontario|quebec|british columbia)\b/i],
  ["uk", /\b(united kingdom|uk|england|scotland|wales|london|manchester|edinburgh|bristol|ireland|dublin|belfast)\b/i],
  [
    "europe",
    /\b(europe|emea|eu|germany|berlin|munich|hamburg|france|paris|netherlands|amsterdam|spain|madrid|barcelona|sweden|stockholm|switzerland|z[uü]rich|geneva|italy|milan|rome|poland|warsaw|krak[oó]w|portugal|lisbon|denmark|copenhagen|norway|oslo|finland|helsinki|belgium|brussels|austria|vienna|czech|prague|bulgaria|sofia|romania|bucharest|greece|athens|estonia|tallinn|lithuania|latvia|hungary|budapest|serbia|belgrade|croatia|luxembourg)\b/i,
  ],
  [
    "apac",
    /\b(apac|apj|asia|japan|tokyo|osaka|singapore|korea|seoul|india|bangalore|bengaluru|hyderabad|mumbai|delhi|new delhi|gurugram|gurgaon|noida|pune|chennai|australia|sydney|melbourne|new zealand|auckland|hong kong|china|shanghai|beijing|taiwan|taipei|indonesia|jakarta|philippines|manila|vietnam|thailand|bangkok|malaysia|kuala lumpur)\b/i,
  ],
  [
    "mea",
    /\b(middle east|mea|uae|united arab emirates|dubai|abu dhabi|saudi|riyadh|israel|tel aviv|qatar|doha|kuwait|bahrain|oman|jordan|amman|egypt|cairo|africa|nigeria|lagos|kenya|nairobi|turkey|istanbul)\b/i,
  ],
  [
    "latam",
    /\b(latam|latin america|brazil|s[aã]o paulo|rio de janeiro|mexico|argentina|buenos aires|chile|santiago|colombia|bogot[aá]|medell[ií]n|peru|lima|uruguay|montevideo|costa rica)\b/i,
  ],
];

/** Regions a location string names. "Remote (US)" is in the US; "Remote" alone is in none. */
export function regionsOf(location: string): RegionId[] {
  return PATTERNS.filter(([, re]) => re.test(location)).map(([id]) => id);
}

export function isRemoteLocation(location: string): boolean {
  return /\b(remote|distributed|anywhere)\b/i.test(location);
}

const GLOBAL_PATTERNS = PATTERNS.map(([, re]) => new RegExp(re.source, "gi"));

/** The text with every recognised place name removed. */
export function removePlaceNames(text: string): string {
  return GLOBAL_PATTERNS.reduce((t, re) => t.replace(re, " "), text);
}

export function isRegionId(value: unknown): value is RegionId {
  return REGIONS.some((r) => r.id === value);
}
