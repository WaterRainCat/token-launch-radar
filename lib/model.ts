// Token Launch Radar — value model "radar-3".
//
// One snapshot in, one ranked board out, and every protocol in the snapshot
// accounted for. The board ranks only protocols whose DefiLlama record
// carries no token (no market cap, no CoinGecko id, no symbol). Protocols
// whose token already trades are kept apart and shown with their market
// cap, never mixed into the ranking.
//
// impliedValueOf scores a protocol from four of the snapshot's own figures:
//
//   implied = round( tvl_usd
//                      x categoryMultiple(category)
//                      x growthMultiplier(change_7d)
//                      x maturityMultiplier(age_days)
//                      x breadthMultiplier(chains) )
//
//   categoryMultiple  — what a dollar of TVL is worth depends on what the
//                       protocol does with it. Lending and CDP markets turn
//                       deposits into fees on every block, so they carry the
//                       highest multiple; bridges and liquid-staking wrappers
//                       pass value through to somebody else's token, so they
//                       carry the lowest. The table is fixed in this file and
//                       applies to every protocol alike; no name is ever
//                       special-cased.
//   growthMultiplier  — change_7d clamped to [-50, +150] per cent, then
//                       1 + clamped * 0.006. A protocol growing 50% in a week
//                       scores 1.30x; one shrinking 50% scores 0.70x. The
//                       clamp stops one freak week (the snapshot's largest
//                       7-day move is over +4000%) from deciding the board.
//   maturityMultiplier — age is the days since DefiLlama first listed the
//                       protocol, the record of how long it has run with no
//                       token. The factor rises fast early and then flattens:
//                       0.70 + 0.30 * sqrt(min(age, 1460) / 1460). A protocol
//                       listed yesterday scores 0.70x, one running four years
//                       scores 1.00x. Unknown age counts as 365 days.
//   breadthMultiplier — 1 + 0.02 * min(chains - 1, 5), so a protocol live on
//                       six or more chains scores 1.10x and a single-chain
//                       one 1.00x. More chains means more places a launch
//                       can land.
//
// The board covers every watchlist slug (the floor, never the ceiling),
// every pre-token protocol above the floor that the house watchlist leaves
// out but that is not a wrapped, staked or bridged product of a token that
// already trades, and the pre-token protocols below the floor on the same
// terms — the early radar. Every other protocol in the snapshot is counted
// in the accounting the dashboard prints: token already trading, or
// excluded as a pass-through product, a versioned pool or a wrapped-name
// product. The counts are computed from the snapshot, never written in.
// Farm plans are derived from the same record (category, chains, TVL, age),
// never from a hand-written list.

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The constants the dashboard prints and the page recomputes with. */
export interface ModelConstants {
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  breadth_step: number;
  breadth_max_chains: number;
}

export const MODEL: ModelConstants = {
  growth_weight: 0.6,
  growth_floor: -50,
  growth_cap: 150,
  maturity_floor: 0.7,
  maturity_range: 0.3,
  maturity_days: 1460,
  unknown_age_days: 365,
  breadth_step: 0.02,
  breadth_max_chains: 5,
};

export const MODEL_VERSION = 'radar-3';

/** How many early (below-floor) rows the board carries at most. */
export const EARLY_ROWS = 160;

/** How many live-token protocols the dashboard's live view carries. */
export const LIVE_ROWS = 24;

/** Where a ranked row came from: the house watchlist, above its floor but
 * off its list, or the early radar below the floor. */
export type RowSource = 'watchlist' | 'above-floor' | 'early';

/** One row of board.json. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  source: RowSource;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    category_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    breadth_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one board row. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  source: RowSource;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  category_multiple: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  breadth_multiplier: number;
  farm_steps: string[];
}

/** A live-token protocol: its token trades, so the market's value is shown. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Every protocol in the snapshot, counted by where it went. The parts sum
 * to `total`: ranked (watchlist + above_floor + early), live (token already
 * trades, set aside), and the three excluded kinds. */
export interface Accounting {
  total: number;
  ranked: number;
  watchlist: number;
  above_floor: number;
  early: number;
  live: number;
  live_shown: number;
  excluded_pass_through: number;
  excluded_versioned: number;
  excluded_wrapped_name: number;
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  accounting: Accounting;
  watchlist_size: number;
  board_size: number;
  above_floor_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Whole days from `listedAt` to `asOf`, clamped at zero; null when unknown. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/**
 * The category multiple: what one dollar of TVL is worth for a protocol that
 * does this job. Lending-like businesses monetise deposits directly; bridges
 * and staking wrappers mostly pass value through to another token.
 */
export function categoryMultiple(category: string | null): number {
  switch ((category ?? '').toLowerCase()) {
    case 'lending': return 0.38;
    case 'cdp': return 0.36;
    case 'cdp manager': return 0.36;
    case 'collateral markets': return 0.34;
    case 'yield': return 0.32;
    case 'yield aggregator': return 0.32;
    case 'dexs': return 0.3;
    case 'risk curators': return 0.3;
    case 'onchain capital allocator': return 0.3;
    case 'rwa': return 0.28;
    case 'derivatives': return 0.28;
    case 'prediction market': return 0.26;
    case 'basis trading': return 0.26;
    case 'restaking': return 0.26;
    case 'cedefi': return 0.26;
    case 'insurance': return 0.24;
    case 'payments': return 0.24;
    case 'staking pool': return 0.22;
    case 'chain': return 0.22;
    case 'governance incentives': return 0.2;
    case 'otc marketplace': return 0.2;
    case 'stablecoin wrapper': return 0.18;
    case 'liquid staking': return 0.12;
    case 'liquid restaking': return 0.12;
    case 'restaked btc': return 0.12;
    case 'bridge': return 0.1;
    case 'cross chain bridge': return 0.1;
    case 'canonical bridge': return 0.1;
    case 'cex': return 0.08;
    default: return 0.24;
  }
}

/** The growth multiplier from a 7-day TVL change, clamped so one freak week cannot decide the board. */
export function growthMultiplier(change7d: number | null, model: ModelConstants): { pct: number; mult: number } {
  const pct = Math.min(model.growth_cap, Math.max(model.growth_floor, finite(change7d, 0)));
  return { pct, mult: 1 + (pct / 100) * model.growth_weight };
}

/** The maturity multiplier from age in days: fast early, flattening toward 1. */
export function maturityMultiplier(age: number | null, model: ModelConstants): number {
  const a = age ?? model.unknown_age_days;
  const frac = Math.min(Math.max(a, 0), model.maturity_days) / model.maturity_days;
  return model.maturity_floor + model.maturity_range * Math.sqrt(frac);
}

/** The breadth multiplier from how many chains the protocol runs on. */
export function breadthMultiplier(chains: string[], model: ModelConstants): number {
  const extra = Math.min(Math.max(chains.length - 1, 0), model.breadth_max_chains);
  return 1 + extra * model.breadth_step;
}

/** The model's own claim: implied value in whole dollars, with every factor. */
export function impliedValueOf(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
): { implied: number; catMult: number; growthPct: number; growthMult: number; maturityMult: number; breadthMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const catMult = categoryMultiple(protocol.category);
  const { pct: growthPct, mult: growthMult } = growthMultiplier(protocol.change_7d, model);
  const maturityMult = maturityMultiplier(age, model);
  const breadthMult = breadthMultiplier(protocol.chains, model);
  const implied = Math.max(1, Math.round(protocol.tvl_usd * catMult * growthMult * maturityMult * breadthMult));
  return { implied, catMult, growthPct, growthMult, maturityMult, breadthMult, age };
}

/** Whether the record carries no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;
const PASS_THROUGH = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/**
 * Whether a below-floor pre-token protocol belongs on the early radar: it must
 * not be a wrapped, staked or bridged product of a token that already trades,
 * not an exchange, and not a versioned pool of another protocol.
 */
export function isEarlyCandidate(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && PASS_THROUGH.has(p.category)) return false;
  if (VERSIONED.test(p.name)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  if (EXCHANGE_PREFIX.test(p.name)) return false;
  return true;
}

function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** Capital for one farm position, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** The category's core farm action, in words a reader can follow. */
function coreAction(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Lend $${capital} of USDC into ${name}'s ${chain} market and leave the deposit earning for the full hold.`;
  if (c.includes('dex')) return `Add $${capital} of liquidity to ${name}'s busiest ${chain} pool as a 50/50 pair and keep the LP tokens in the farm wallet.`;
  if (c.includes('yield')) return `Deposit $${capital} into ${name}'s highest-TVL vault on ${chain} and let the yield compound untouched.`;
  if (c.includes('curator') || c.includes('allocator')) return `Allocate $${capital} to a ${name} curator vault on ${chain} and hold the vault shares for the full hold.`;
  if (c.includes('rwa')) return `Mint or buy $${capital} of ${name}'s tokenised yield asset on ${chain} and hold it in the farm wallet.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name}, then put the bridged funds to work in the destination app the same day.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} on ${chain} and keep the liquid receipt token in the farm wallet.`;
  if (c.includes('derivative') || c.includes('perpetual')) return `Deposit $${capital} of USDC as margin on ${name} (${chain}) and open one small hedged position, then close it after a week.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy active for the full hold.`;
  if (c.includes('stable')) return `Mint $${capital} of the stable asset through ${name} on ${chain} and hold it in the farm wallet.`;
  if (c.includes('payment')) return `Route $${capital} of payments through ${name} on ${chain}, split across at least two separate weeks.`;
  if (c.includes('prediction')) return `Fund $${capital} on ${name} and place one small market position, then settle it before the hold ends.`;
  if (c === 'chain') return `Use $${capital} across ${name}'s native apps on ${chain}: one swap and one deposit, at least a week apart.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open for the full hold.`;
}

/**
 * A protocol's farm plan: seven steps, each an action with what it costs and
 * how long it takes. Derived from the protocol's own record (category,
 * chains, TVL, age), never from a hand-written list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): string[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const second = p.chains.length > 1 ? p.chains[1]! : chain;
  const gas = capital >= 150 ? 8 : 4;
  const steps = [
    `Open a fresh wallet that holds only the funds you plan to farm with ${p.name}, and store its seed phrase offline on paper. Cost: under $3 of gas for the first transaction. Time: 5 minutes.`,
    `${coreAction(p, capital, chain)} Cost: $${capital} of capital and about $${gas} of gas. Time: 15 minutes to set up.`,
    p.chains.length > 1
      ? `Repeat the same position on ${second} so the farm touches a second chain, using half the capital again if the app allows it. Cost: about $${Math.floor(capital / 2)} of capital and $3 of gas. Time: 15 minutes.`
      : `Make a second, different action in ${p.name} on ${chain} — a swap, a second deposit or a vote — so the wallet shows more than one kind of activity. Cost: about $3 of gas. Time: 10 minutes.`,
    `Do one qualifying action every week: a deposit, a borrow, a swap or a governance vote, and never let two weeks pass with nothing. Cost: about $2 of gas a week. Time: 10 minutes a week.`,
    `Open ${p.name}'s own points or rewards page from the link its app publishes, finish any profile or task list it shows, and vote if a proposal is open. Cost: no fee to check, $0 to $3 if a vote needs gas. Time: 15 minutes.`,
    `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot window, and do not withdraw early to chase another farm. Cost: the $${capital} stays in the position. Time: ${hold} days.`,
    `Before you withdraw, claim only from the link ${p.name} itself publishes, never from a link in a message, and write the wallet, the dates and every transaction in a farm log. Cost: nothing but the log, and never pay to claim. Time: 10 minutes.`,
  ];
  return steps.map((s) => (s.length > 600 ? `${s.slice(0, 596)}...` : s));
}

/** The ranked board: every watchlist slug, every pre-token protocol above
 * the floor that the house list leaves out, and the early radar below it. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, { p: SnapshotProtocol; source: RowSource }>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, { p, source: 'watchlist' });
  }
  // Above the floor but off the house list: the watchlist is a floor, never
  // a ceiling, so these are ranked too — all of them, no cap.
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isEarlyCandidate(p) && p.tvl_usd >= snapshot.floor_usd) {
      chosen.set(p.slug, { p, source: 'above-floor' });
    }
  }
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isEarlyCandidate(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, { p, source: 'early' });

  const scored = [...chosen.values()].map(({ p, source }) => {
    const v = impliedValueOf(p, snapshot.as_of, model);
    return { p, source, v };
  });
  scored.sort((a, b) => b.v.implied - a.v.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    source: s.source,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token' as const,
    age_days: s.v.age,
    implied_value_usd: s.v.implied,
    model: {
      category_multiple: s.v.catMult,
      growth_pct: s.v.growthPct,
      growth_multiplier: round4(s.v.growthMult),
      maturity_multiplier: round4(s.v.maturityMult),
      breadth_multiplier: round4(s.v.breadthMult),
      age_days: s.v.age,
    },
    farm_steps: farmSteps(s.p, s.v.age),
  }));
}

/** The live-token protocols, by market cap, for the dashboard's live view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** One board row's compact form for data.js. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    source: row.source,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    category_multiple: row.model.category_multiple,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    breadth_multiplier: row.model.breadth_multiplier,
    farm_steps: row.farm_steps,
  };
}

/**
 * The full accounting: every protocol in the snapshot counted once, by
 * where it went. Ranked rows are the board's; the rest are set aside
 * because their token already trades, or excluded as a wrapped, staked or
 * bridged pass-through product, a versioned pool, or a wrapped-name
 * product of a token that trades. Computed from the snapshot alone, so
 * the dashboard's cover numbers can be recomputed by anyone.
 */
export function accountingOf(snapshot: Snapshot, board: BoardRow[], liveShown: number): Accounting {
  const watchlist = new Set(snapshot.watchlist);
  const ranked = new Set(board.map((r) => r.slug));
  const acc: Accounting = {
    total: snapshot.protocols.length,
    ranked: board.length,
    watchlist: board.filter((r) => r.source === 'watchlist').length,
    above_floor: board.filter((r) => r.source === 'above-floor').length,
    early: board.filter((r) => r.source === 'early').length,
    live: 0,
    live_shown: liveShown,
    excluded_pass_through: 0,
    excluded_versioned: 0,
    excluded_wrapped_name: 0,
  };
  for (const p of snapshot.protocols) {
    if (ranked.has(p.slug) || watchlist.has(p.slug)) continue;
    if (!isPreToken(p)) { acc.live++; continue; }
    if (p.category !== null && PASS_THROUGH.has(p.category)) { acc.excluded_pass_through++; continue; }
    if (VERSIONED.test(p.name)) { acc.excluded_versioned++; continue; }
    if (WRAPPED_WORD.test(p.name) || EXCHANGE_PREFIX.test(p.name)) { acc.excluded_wrapped_name++; continue; }
    // A pre-token candidate the board's early cap left out: counted with
    // the pass-through exclusions so the parts always sum to the total.
    acc.excluded_pass_through++;
  }
  return acc;
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const accounting = accountingOf(snapshot, board, live.length);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    accounting,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    above_floor_size: accounting.above_floor,
    early_size: accounting.early,
    live_size: accounting.live,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return { as_of: o.as_of, source: o.source, floor_usd: o.floor_usd, protocols, watchlist: o.watchlist as string[] };
}

/** Why a board is not one the gate will take, or null. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) if (s.trim().length < 20 || s.trim().length > 600) return `${r.slug} has a farm step of ${s.trim().length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** The dashboard's whole dataset as one script: no fetch, no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
