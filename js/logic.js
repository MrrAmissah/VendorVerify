// VendorVerify core logic. Pure functions only: no DOM, no storage.
// The browser app (js/app.js) and the Node test suite both import this file.

export const CHECKLIST = [
  {
    id: "identitySeen",
    label: "Identity seen",
    weight: 15,
    hint: "You have seen a Ghana Card or other photo ID that matches the seller.",
    yesReason: "Identity document seen and matches the seller.",
    noReason: "No identity document has been seen.",
  },
  {
    id: "momoMatch",
    label: "MoMo name matches seller",
    weight: 18,
    hint: "The name on the mobile money account matches the person or business you are paying.",
    yesReason: "MoMo registered name matches the seller.",
    noReason: "MoMo registered name does not match the seller. This is a common fraud sign.",
  },
  {
    id: "businessRegistered",
    label: "Business registered",
    weight: 10,
    hint: "Business name or company registration details have been shared and look consistent.",
    yesReason: "Business registration details shared.",
    noReason: "No business registration details shared.",
  },
  {
    id: "tradingHistory",
    label: "Trading history",
    weight: 14,
    hint: "The selling account is established, with a visible history of posts, listings or reviews over time.",
    yesReason: "Established trading history is visible.",
    noReason: "Little or no visible trading history.",
  },
  {
    id: "referencesChecked",
    label: "References checked",
    weight: 12,
    hint: "At least one past buyer or trade reference has been contacted directly, not just shown as a screenshot.",
    yesReason: "A past buyer reference was checked directly.",
    noReason: "No buyer reference has been checked directly.",
  },
  {
    id: "locationKnown",
    label: "Physical location known",
    weight: 9,
    hint: "A shop, stall or pickup location is known and could be visited.",
    yesReason: "A physical location is known.",
    noReason: "No physical location is known.",
  },
  {
    id: "escrowWilling",
    label: "Escrow or pay on delivery",
    weight: 12,
    hint: "The seller accepts escrow, pay on delivery, or a small first order before full payment.",
    yesReason: "Accepts escrow, pay on delivery, or a small first order.",
    noReason: "Insists on full payment before delivery, with no safer option.",
  },
  {
    id: "noPriorDisputes",
    label: "No prior disputes found",
    weight: 10,
    hint: "Searching the phone number and handle shows no scam reports or unresolved disputes.",
    yesReason: "No prior disputes found for this number or handle.",
    noReason: "Prior disputes or scam reports were found.",
  },
];

export const CHECK_STATES = ["yes", "unknown", "no"];
// An unchecked item earns a quarter of its weight: absence of evidence is
// not evidence of safety, but it is not proof of fraud either.
export const UNKNOWN_CREDIT = 0.25;

export const TRADE_OUTCOMES = {
  delivered: { label: "Delivered as agreed", points: 2, cap: 8 },
  delayed: { label: "Delayed", points: -3, cap: -9 },
  dispute: { label: "Dispute", points: -8, cap: -16 },
  scam: { label: "Scam reported", points: -25, cap: -50 },
};

export const CATEGORIES = [
  "Phones and electronics",
  "Fashion and fabrics",
  "Beauty and hair",
  "Home and appliances",
  "Cars and parts",
  "Food and groceries",
  "Services",
  "Other",
];

export const NETWORKS = ["MTN", "Telecel", "AT", "Other"];

export function emptyChecklist() {
  return Object.fromEntries(CHECKLIST.map((item) => [item.id, "unknown"]));
}

/** Strip spaces, dashes and brackets from a phone number. */
export function normalizePhone(raw) {
  if (typeof raw !== "string") return "";
  let value = raw.replace(/[\s\-()]/g, "");
  if (value.startsWith("00233")) value = "+233" + value.slice(5);
  return value;
}

/**
 * Ghana numbers: +233 followed by 9 digits, or 0 followed by 9 digits.
 * The subscriber part starts with 2, 3 or 5 for current mobile and
 * landline ranges. This checks shape only, never whether a line is live.
 */
export function isValidGhanaPhone(raw) {
  const value = normalizePhone(raw);
  return /^(\+233|0)[235]\d{8}$/.test(value);
}

/** Display form: 024 123 4567. Returns the input unchanged if unrecognised. */
export function formatPhone(raw) {
  const value = normalizePhone(raw);
  const local = value.startsWith("+233") ? "0" + value.slice(4) : value;
  if (!/^0\d{9}$/.test(local)) return raw ?? "";
  return `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`;
}

const NETWORK_PREFIXES = {
  MTN: ["024", "025", "053", "054", "055", "059"],
  Telecel: ["020", "050"],
  AT: ["026", "027", "056", "057"],
};

/**
 * Best guess at the network from the prefix. Numbers can be ported between
 * networks in Ghana, so treat this as a hint to confirm, not a fact.
 */
export function networkFromPhone(raw) {
  const formatted = formatPhone(raw);
  const prefix = formatted.slice(0, 3);
  for (const [network, prefixes] of Object.entries(NETWORK_PREFIXES)) {
    if (prefixes.includes(prefix)) return network;
  }
  return null;
}

/** Loose name comparison for seller name vs MoMo registered name. */
export function namesMatch(a, b) {
  const clean = (s) =>
    String(s ?? "")
      .toLowerCase()
      .replace(/[^a-z\s]/g, " ")
      .split(/\s+/)
      .filter(Boolean);
  const left = clean(a);
  const right = clean(b);
  if (!left.length || !right.length) return null;
  // A word matches when it appears on both sides, or when one side gives
  // only an initial ("Y. Darko") that fits the other side's name.
  const matches = (word, pool) =>
    pool.some((other) => other === word || (word.length === 1 && other.startsWith(word)) || (other.length === 1 && word.startsWith(other)));
  const shared = left.filter((word) => word.length > 1 && matches(word, right));
  const initialFits = left.some((word) => word.length === 1 && matches(word, right)) ||
    right.some((word) => word.length === 1 && matches(word, left));
  if (shared.length >= 2) return true;
  if (shared.length === 1 && initialFits) return true;
  if (shared.length === 1 && Math.min(left.length, right.length) === 1) return true;
  return false;
}

export function verdictForScore(score) {
  if (score >= 80) return { id: "trusted", label: "Trusted", tone: "positive" };
  if (score >= 60) return { id: "caution", label: "Proceed with caution", tone: "warning" };
  if (score >= 40) return { id: "high-risk", label: "High risk", tone: "danger-soft" };
  return { id: "avoid", label: "Avoid", tone: "danger" };
}

export const VERDICTS = ["trusted", "caution", "high-risk", "avoid"];

/**
 * Score one vendor from its checklist answers and trade log.
 * Returns the score, verdict, confidence, and plain-language reasons.
 */
export function scoreVendor(vendor, trades = []) {
  const checks = vendor?.checks ?? {};
  let checklistScore = 0;
  let knownWeight = 0;
  const positives = [];
  const negatives = [];
  const unknowns = [];

  for (const item of CHECKLIST) {
    const state = CHECK_STATES.includes(checks[item.id]) ? checks[item.id] : "unknown";
    if (state === "yes") {
      checklistScore += item.weight;
      knownWeight += item.weight;
      positives.push(item.yesReason);
    } else if (state === "no") {
      knownWeight += item.weight;
      negatives.push(item.noReason);
    } else {
      checklistScore += item.weight * UNKNOWN_CREDIT;
      unknowns.push(item.label);
    }
  }

  const ownTrades = trades.filter((trade) => trade.vendorId === vendor?.id);
  let tradeAdjustment = 0;
  const counts = { delivered: 0, delayed: 0, dispute: 0, scam: 0 };
  for (const trade of ownTrades) {
    if (trade.outcome in counts) counts[trade.outcome] += 1;
  }
  for (const [outcome, rule] of Object.entries(TRADE_OUTCOMES)) {
    const raw = counts[outcome] * rule.points;
    tradeAdjustment += rule.points > 0 ? Math.min(raw, rule.cap) : Math.max(raw, rule.cap);
  }

  if (counts.delivered) {
    positives.push(
      `${counts.delivered} trade${counts.delivered === 1 ? "" : "s"} delivered as agreed.`
    );
  }
  if (counts.delayed) negatives.push(`${counts.delayed} delayed deliver${counts.delayed === 1 ? "y" : "ies"} on record.`);
  if (counts.dispute) negatives.push(`${counts.dispute} dispute${counts.dispute === 1 ? "" : "s"} on record.`);
  if (counts.scam) {
    negatives.push(
      `${counts.scam} scam report${counts.scam === 1 ? "" : "s"} on record. Do not send money to this seller.`
    );
  }

  let score = Math.round(checklistScore + tradeAdjustment);
  // A scam report overrides a good-looking checklist. Screenshots and
  // borrowed identities can fake the checklist; a lost payment cannot.
  if (counts.scam > 0) score = Math.min(score, 29);
  score = Math.max(0, Math.min(100, score));

  const coverage = knownWeight / 100;
  const confidence = coverage >= 0.75 ? "High" : coverage >= 0.45 ? "Medium" : "Low";

  return {
    score,
    checklistScore: Math.round(checklistScore),
    tradeAdjustment,
    verdict: verdictForScore(score),
    confidence,
    coverage,
    positives,
    negatives,
    unknowns,
    tradeCounts: counts,
    tradeTotal: ownTrades.reduce((sum, trade) => sum + (Number(trade.amount) || 0), 0),
  };
}

export function withScores(vendors, trades) {
  return vendors.map((vendor) => ({ vendor, result: scoreVendor(vendor, trades) }));
}

export function dashboardStats(vendors, trades) {
  const scored = withScores(vendors, trades);
  const byVerdict = Object.fromEntries(VERDICTS.map((id) => [id, 0]));
  for (const { result } of scored) byVerdict[result.verdict.id] += 1;
  const flagged = scored
    .filter(({ result }) => result.verdict.id === "avoid" || result.verdict.id === "high-risk")
    .sort((a, b) => a.result.score - b.result.score);
  const recentChecks = [...scored]
    .sort((a, b) => String(b.vendor.checkedAt ?? "").localeCompare(String(a.vendor.checkedAt ?? "")))
    .slice(0, 5);
  const recentTrades = [...trades]
    .sort((a, b) => String(b.date ?? "").localeCompare(String(a.date ?? "")))
    .slice(0, 5);
  return {
    total: vendors.length,
    byVerdict,
    flagged,
    recentChecks,
    recentTrades,
    tradesLogged: trades.length,
    moneyAtRisk: flagged.reduce((sum, { result }) => sum + result.tradeTotal, 0),
  };
}

export function searchVendors(vendors, trades, { query = "", verdict = "all", category = "all", sort = "recent" } = {}) {
  const needle = query.trim().toLowerCase();
  const needleDigits = needle.replace(/\D/g, "");
  let rows = withScores(vendors, trades).filter(({ vendor, result }) => {
    if (verdict !== "all" && result.verdict.id !== verdict) return false;
    if (category !== "all" && vendor.category !== category) return false;
    if (!needle) return true;
    const haystack = [
      vendor.name,
      vendor.businessName,
      vendor.location,
      vendor.category,
      vendor.momoName,
      vendor.socials,
      vendor.notes,
    ]
      .join(" ")
      .toLowerCase();
    const phoneDigits = `${vendor.phone ?? ""} ${vendor.momoNumber ?? ""}`.replace(/\D/g, "");
    return haystack.includes(needle) || (needleDigits.length >= 4 && phoneDigits.includes(needleDigits));
  });

  const byName = (a, b) => String(a.vendor.businessName || a.vendor.name).localeCompare(String(b.vendor.businessName || b.vendor.name));
  if (sort === "score-desc") rows.sort((a, b) => b.result.score - a.result.score || byName(a, b));
  else if (sort === "score-asc") rows.sort((a, b) => a.result.score - b.result.score || byName(a, b));
  else if (sort === "name") rows.sort(byName);
  else rows.sort((a, b) => String(b.vendor.checkedAt ?? "").localeCompare(String(a.vendor.checkedAt ?? "")) || byName(a, b));
  return rows;
}

/** Returns { valid, errors } where errors maps field name to a message. */
export function validateVendor(input) {
  const errors = {};
  if (!String(input.name ?? "").trim()) errors.name = "Enter the seller's name.";
  if (!String(input.phone ?? "").trim()) errors.phone = "Enter the seller's phone number.";
  else if (!isValidGhanaPhone(input.phone))
    errors.phone = "Enter a Ghana number like 024 123 4567 or +233 24 123 4567.";
  if (String(input.momoNumber ?? "").trim() && !isValidGhanaPhone(input.momoNumber))
    errors.momoNumber = "Enter a Ghana MoMo number like 024 123 4567, or leave it blank.";
  if (input.category && !CATEGORIES.includes(input.category)) errors.category = "Choose a category from the list.";
  if (input.network && !NETWORKS.includes(input.network)) errors.network = "Choose MTN, Telecel, AT or Other.";
  return { valid: Object.keys(errors).length === 0, errors };
}

export function validateTrade(input) {
  const errors = {};
  if (!String(input.item ?? "").trim()) errors.item = "Enter what was bought or sold.";
  const amount = Number(input.amount);
  if (input.amount === "" || input.amount == null || Number.isNaN(amount) || amount < 0)
    errors.amount = "Enter the amount in GH₵, for example 450.";
  if (!input.date || Number.isNaN(Date.parse(input.date))) errors.date = "Enter the date of the trade.";
  if (!(input.outcome in TRADE_OUTCOMES)) errors.outcome = "Choose what happened with this trade.";
  return { valid: Object.keys(errors).length === 0, errors };
}

export function formatGHS(amount) {
  const value = Number(amount) || 0;
  try {
    return new Intl.NumberFormat("en-GH", {
      style: "currency",
      currency: "GHS",
      minimumFractionDigits: value % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return `GH₵${value.toLocaleString("en-GH")}`;
  }
}

export function formatDate(iso) {
  if (!iso) return "Not recorded";
  const date = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-GH", { day: "numeric", month: "short", year: "numeric" }).format(date);
}

export function initials(name) {
  const words = String(name ?? "?").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  return (words[0][0] + (words[1]?.[0] ?? "")).toUpperCase();
}

export function makeId(prefix, random = Math.random) {
  return `${prefix}-${Date.now().toString(36)}-${Math.floor(random() * 1e6).toString(36)}`;
}

/** Serialise the whole dataset for export. */
export function exportData(state, now = new Date()) {
  return JSON.stringify(
    {
      app: "VendorVerify",
      version: 1,
      exportedAt: now.toISOString(),
      vendors: state.vendors,
      trades: state.trades,
    },
    null,
    2
  );
}

/**
 * Parse and validate an imported file. Throws with a plain-language
 * message when the file is not a VendorVerify export.
 */
export function importData(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("That file is not valid JSON. Choose a VendorVerify export file.");
  }
  if (!parsed || !Array.isArray(parsed.vendors) || !Array.isArray(parsed.trades)) {
    throw new Error("That file does not look like a VendorVerify export. It needs vendors and trades lists.");
  }
  const vendors = parsed.vendors.map((vendor, index) => {
    if (!vendor || typeof vendor !== "object" || !vendor.name) {
      throw new Error(`Vendor ${index + 1} in the file has no name, so nothing was imported.`);
    }
    const checks = emptyChecklist();
    for (const item of CHECKLIST) {
      if (CHECK_STATES.includes(vendor.checks?.[item.id])) checks[item.id] = vendor.checks[item.id];
    }
    return {
      id: String(vendor.id ?? makeId("vendor")),
      name: String(vendor.name),
      businessName: String(vendor.businessName ?? ""),
      phone: String(vendor.phone ?? ""),
      momoNumber: String(vendor.momoNumber ?? ""),
      network: NETWORKS.includes(vendor.network) ? vendor.network : "MTN",
      momoName: String(vendor.momoName ?? ""),
      location: String(vendor.location ?? ""),
      category: CATEGORIES.includes(vendor.category) ? vendor.category : "Other",
      socials: String(vendor.socials ?? ""),
      notes: String(vendor.notes ?? ""),
      checks,
      checkedAt: String(vendor.checkedAt ?? ""),
    };
  });
  const ids = new Set(vendors.map((vendor) => vendor.id));
  const trades = parsed.trades
    .filter((trade) => trade && ids.has(trade.vendorId) && trade.outcome in TRADE_OUTCOMES)
    .map((trade) => ({
      id: String(trade.id ?? makeId("trade")),
      vendorId: trade.vendorId,
      date: String(trade.date ?? ""),
      item: String(trade.item ?? ""),
      amount: Number(trade.amount) || 0,
      outcome: trade.outcome,
      notes: String(trade.notes ?? ""),
    }));
  return { vendors, trades };
}
