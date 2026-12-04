// BTC Ledger entry: slow trend following with drawdown control.
//
// Score = final BTC x (1 - worst drawdown), so this bot trades rarely and small:
//   - Entry (per asset): fast EMA (12) above slow EMA (96) by a margin, close above the slow EMA,
//     4-step momentum positive, close at a 24-step breakout high, and a 32-step efficiency ratio
//     (net move / path length) of at least 0.2 so choppy, directionless tape is skipped.
//   - Size: 20% of total holdings per entry, at most 2 assets held at once, at most 3 entries
//     per asset over the window, 24-step cooldown after an exit, no new entries after step 268.
//   - Exit: sell 100% when the close falls 1.2% below the fill price (hard stop) or 3.5% below
//     the highest close since entry (trailing stop). Positions still open at the end are closed
//     by the harness liquidation, which charges the same fee as a sell fill.
//   - Eligibility fallback: if no trade has filled by step 240, buy 20% of the asset with the
//     best trailing 32-step return, so the entry always has at least one filled trade.
//
// Position tracking mirrors the harness: an order decided on an asset's line fills at the open of
// that asset's next candle only when that candle closes exactly one 15-minute step later; otherwise
// it was rejected and nothing changed. Prices arrive as integer strings in pBTC; they are read as
// numbers (well below 2^53) for the EMA arithmetic. The bot is fully deterministic: no randomness,
// no clock, no I/O beyond stdin/stdout.

const STEP_MS = 15 * 60_000;
const FAST = 12;
const SLOW = 96;
const MOM = 4;
const TRAIL = 0.035;
const STOP = 0.012;
const COOL = 24;
const MAX_POS = 2;
const PCT = 20;
const STRENGTH = 0.0015;
const BREAKOUT = 24;
const ER_MIN = 0.2;
const ER_N = 32;
const MAX_ENTRIES = 3;
const ENTRY_END = 268;
const FALLBACK_STEP = 240;
const HOLD = '{"action":"hold"}';

interface AssetState {
  closes: number[];
  ef: number | null;
  es: number | null;
  held: boolean;
  pend: { side: 'buy' | 'sell'; t: number } | null;
  entry: number | null;
  peak: number | null;
  coolUntil: number;
  entries: number;
}

const states = new Map<string, AssetState>();
let t0: number | null = null;
let anyTrade = false;

function stateFor(asset: string): AssetState {
  let s = states.get(asset);
  if (s === undefined) {
    s = { closes: [], ef: null, es: null, held: false, pend: null, entry: null, peak: null, coolUntil: -1, entries: 0 };
    states.set(asset, s);
  }
  return s;
}

function decide(line: string): string {
  let c: { asset?: unknown; t?: unknown; open?: unknown; close?: unknown };
  try {
    c = JSON.parse(line);
  } catch {
    return HOLD;
  }
  if (c === null || typeof c !== 'object') return HOLD;
  const { asset, t, open, close } = c;
  if (typeof asset !== 'string' || !Number.isSafeInteger(t) || typeof open !== 'string' || typeof close !== 'string') {
    return HOLD;
  }
  if (!/^[0-9]{1,20}$/.test(open) || !/^[0-9]{1,20}$/.test(close)) return HOLD;
  const o = Number(open);
  const cl = Number(close);
  if (!(o > 0) || !(cl > 0)) return HOLD;

  if (t0 === null) t0 = t as number;
  const step = Math.round(((t as number) - t0) / STEP_MS);
  const s = stateFor(asset);

  // Resolve the order decided on this asset's previous line: it filled at this candle's open only
  // when this candle is the very next step.
  if (s.pend !== null) {
    if ((t as number) === s.pend.t + STEP_MS) {
      if (s.pend.side === 'buy') {
        s.held = true;
        s.entry = o;
        s.peak = o;
        anyTrade = true;
      } else {
        s.held = false;
        s.entry = null;
        s.peak = null;
        s.coolUntil = step + COOL;
      }
    }
    s.pend = null;
  }

  s.closes.push(cl);
  const kf = 2 / (FAST + 1);
  const ks = 2 / (SLOW + 1);
  s.ef = s.ef === null ? cl : s.ef + kf * (cl - s.ef);
  s.es = s.es === null ? cl : s.es + ks * (cl - s.es);

  if (s.held) {
    if (s.peak === null || cl > s.peak) s.peak = cl;
    const stopped = s.entry !== null && cl <= s.entry * (1 - STOP);
    const trailed = s.peak !== null && cl <= s.peak * (1 - TRAIL);
    if (stopped || trailed) {
      s.pend = { side: 'sell', t: t as number };
      return '{"action":"sell","pct":100}';
    }
    return HOLD;
  }

  if (step >= ENTRY_END || step < s.coolUntil || s.entries >= MAX_ENTRIES) return HOLD;
  let openCount = 0;
  for (const x of states.values()) {
    if (x.held || (x.pend !== null && x.pend.side === 'buy')) openCount++;
  }
  if (openCount >= MAX_POS) return HOLD;

  // Eligibility fallback: guarantee at least one filled trade.
  if (step === FALLBACK_STEP && !anyTrade) {
    let anyPend = false;
    for (const x of states.values()) if (x.pend !== null) anyPend = true;
    if (!anyPend) {
      let best: string | null = null;
      let bestRet = -Infinity;
      for (const [name, x] of states) {
        if (x.closes.length > 32) {
          const r = x.closes[x.closes.length - 1]! / x.closes[x.closes.length - 33]! - 1;
          if (r > bestRet) {
            bestRet = r;
            best = name;
          }
        }
      }
      if (best === asset) {
        s.pend = { side: 'buy', t: t as number };
        s.entries++;
        return `{"action":"buy","pct":${PCT}}`;
      }
      return HOLD;
    }
  }

  if (s.closes.length < SLOW) return HOLD;
  if (s.ef === null || s.es === null) return HOLD;
  if (s.ef <= s.es * (1 + STRENGTH)) return HOLD;
  if (cl <= s.es) return HOLD;
  if (s.closes.length > MOM && cl <= s.closes[s.closes.length - 1 - MOM]!) return HOLD;
  if (s.closes.length > BREAKOUT) {
    let hi = -Infinity;
    for (let i = s.closes.length - 1 - BREAKOUT; i < s.closes.length - 1; i++) {
      if (s.closes[i]! > hi) hi = s.closes[i]!;
    }
    if (cl < hi) return HOLD;
  }
  if (s.closes.length > ER_N) {
    const start = s.closes.length - 1 - ER_N;
    let path = 0;
    for (let i = start + 1; i < s.closes.length; i++) path += Math.abs(s.closes[i]! - s.closes[i - 1]!);
    const net = Math.abs(cl - s.closes[start]!);
    if (path > 0 && net / path < ER_MIN) return HOLD;
  }

  s.pend = { side: 'buy', t: t as number };
  s.entries++;
  return `{"action":"buy","pct":${PCT}}`;
}

async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString('utf8');
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString('utf8');
}

for await (const line of stdinLines()) {
  if (!process.stdout.write(`${decide(line)}\n`)) {
    await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
  }
}
