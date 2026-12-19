// VendorVerify browser app. All scoring and validation lives in logic.js;
// this file owns state, rendering and events only.
//
// Identity: the trader's pass. Every vendor is a printed pass on a
// price-tag yellow field, the verdict is an ink stamp, trade history
// lives on the back of the pass below a tear line.
import {
  CATEGORIES,
  CHECKLIST,
  NETWORKS,
  TRADE_OUTCOMES,
  dashboardStats,
  emptyChecklist,
  exportData,
  formatDate,
  formatGHS,
  formatPhone,
  importData,
  makeId,
  namesMatch,
  networkFromPhone,
  scoreVendor,
  searchVendors,
  validateTrade,
  validateVendor,
} from "./logic.js";
import { sampleState } from "./sample-data.js";

const STORAGE_KEY = "vendorverify.v1";
const viewEl = document.querySelector("#view");

let state = loadState();
let filters = { query: "", verdict: "all", category: "all", sort: "recent" };
let editingVendorId = null;
let tradeVendorId = null;
let confirmAction = null;
let dialogChecks = emptyChecklist();

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.vendors) && Array.isArray(parsed.trades)) return parsed;
    }
  } catch {
    // Corrupt or unavailable storage: fall through to sample data.
  }
  return structuredClone(sampleState);
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    toast("Could not save in this browser. Export your data to keep a copy.");
  }
  document.querySelector("#nav-vendor-count").textContent = state.vendors.length || "";
  document.querySelector("#sample-note").hidden = state.dataSource !== "sample";
}

function esc(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function vendorById(id) {
  return state.vendors.find((vendor) => vendor.id === id);
}

function displayName(vendor) {
  return vendor.businessName || vendor.name;
}

/* ---------------- pass furniture ---------------- */

// Stable printed pass number, derived from the record id so it never
// changes when other passes are added or removed.
function passNumber(vendor) {
  let hash = 0;
  for (const char of String(vendor.id ?? "")) hash = (hash * 31 + char.charCodeAt(0)) % 9000;
  return `VV-${String(hash + 1000)}`;
}

function barcodeSvg(code) {
  let x = 0;
  const bars = [];
  for (const char of code.replace(/\D/g, "").repeat(3)) {
    const digit = Number(char);
    const width = 2 + (digit % 4) * 2;
    bars.push(`<rect x="${x}" width="${width}" height="40"/>`);
    x += width + 2 + (digit % 3);
  }
  return `<svg width="${x}" height="40" viewBox="0 0 ${x} 40" aria-hidden="true"><g fill="#16130c">${bars.join("")}</g></svg>`;
}

const STAMP_WORDS = {
  trusted: { word: "TRUSTED", action: "STILL CONFIRM FIRST" },
  caution: { word: "CAUTION", action: "PAY SMALL FIRST" },
  "high-risk": { word: "HIGH RISK", action: "GET PROOF FIRST" },
  avoid: { word: "AVOID", action: "DO NOT SEND MONEY" },
};

function stamp(result, size = "small", sub = null) {
  const { word, action } = STAMP_WORDS[result.verdict.id];
  return `
    <span class="stamp stamp-${size} ${result.verdict.id}" role="img"
      aria-label="Stamped verdict: ${esc(result.verdict.label)}, ${result.score} out of 100">
      <span class="verdict-word">${word}</span>
      <span class="stamp-sub">${sub ?? `${result.score} / 100 · ${action}`}</span>
    </span>`;
}

function passStrip(vendor, result, { flagged = false } = {}) {
  const meta = [vendor.name, vendor.location, vendor.category].filter(Boolean).join(" / ");
  const number = vendor.momoNumber || vendor.phone;
  return `
    <button type="button" class="pass-strip${flagged ? " pass-strip-flagged" : ""}"
      data-open-vendor="${esc(vendor.id)}"
      aria-label="${esc(displayName(vendor))}, score ${result.score} out of 100, ${esc(result.verdict.label)}">
      <span class="strip-hole" aria-hidden="true"></span>
      <span class="strip-main">
        <span class="strip-name">${esc(displayName(vendor))}</span>
        <span class="strip-meta">${esc(meta)}</span>
        <span class="strip-mono">${number ? `${esc(formatPhone(number))}${vendor.momoNumber ? ` · ${esc(vendor.network)} MoMo` : ""} · ` : ""}Checked ${esc(formatDate(vendor.checkedAt))}</span>
      </span>
      ${stamp(result, flagged ? "medium" : "small")}
    </button>`;
}

function emptyPass(title, body, actionHtml = "") {
  return `<div class="empty-pass"><h3>${esc(title)}</h3><p>${esc(body)}</p>${actionHtml}</div>`;
}

/* ---------------- Dashboard ---------------- */

function renderDashboard() {
  const stats = dashboardStats(state.vendors, state.trades);
  const tallyRows = [
    { id: "trusted", label: "Trusted", range: "80 to 100" },
    { id: "caution", label: "Proceed with caution", range: "60 to 79" },
    { id: "high-risk", label: "High risk", range: "40 to 59" },
    { id: "avoid", label: "Avoid", range: "Below 40" },
  ];

  const flaggedIds = new Set(stats.flagged.map(({ vendor }) => vendor.id));
  const recentOnly = stats.recentChecks.filter(({ vendor }) => !flaggedIds.has(vendor.id));
  const shownCount = Math.min(stats.flagged.length, 4) + recentOnly.length;

  const flaggedSection = stats.flagged.length ? `
    <section aria-labelledby="flagged-title">
      <div class="section-head">
        <h2 id="flagged-title">Flagged passes</h2>
        <p class="section-sub">High risk and Avoid. Do not send money without stronger proof.</p>
      </div>
      <div class="pass-stack">${stats.flagged.slice(0, 4).map(({ vendor, result }) => passStrip(vendor, result, { flagged: true })).join("")}</div>
    </section>` : "";

  const recentSection = recentOnly.length ? `
    <section aria-labelledby="recent-title">
      <div class="section-head">
        <h2 id="recent-title">Recently checked</h2>
      </div>
      <div class="pass-stack">${recentOnly.map(({ vendor, result }) => passStrip(vendor, result)).join("")}</div>
    </section>` : "";

  const emptySection = !stats.total ? `
    <section aria-label="Get started">
      <div class="section-head"><h2>No passes on file yet</h2></div>
      ${emptyPass(
        "Add the first seller you are about to pay",
        "The checklist takes about two minutes and stays on this device.",
        `<button type="button" class="btn btn-ink" data-add-vendor>Add your first vendor</button>`
      )}
    </section>` : "";

  viewEl.innerHTML = `
    <div class="dash-head">
      <div>
        <h1 class="display">Check the seller.<br><span class="outline">Before the money moves.</span></h1>
        <p class="page-lead">${stats.total} pass${stats.total === 1 ? "" : "es"} on file, ${stats.tradesLogged} trade${stats.tradesLogged === 1 ? "" : "s"} logged. Scores come from your own checks, not an official register.</p>
      </div>
      <div class="tally" aria-label="Passes by verdict">
        <p class="tally-title">PASSES BY STAMP</p>
        ${tallyRows.map((row) => `
          <button type="button" class="tally-row" data-filter-verdict="${row.id}"
            aria-label="Show ${stats.byVerdict[row.id]} vendors rated ${row.label}">
            <span class="tally-label">${row.label}</span>
            <span class="tally-range">${row.range}</span>
            <span class="tally-count">${stats.byVerdict[row.id]}</span>
          </button>`).join("")}
      </div>
    </div>

    <form class="quick-check" id="quick-check" role="search">
      <label for="quick-query">QUICK CHECK</label>
      <input type="search" id="quick-query" placeholder="Name or phone number" aria-label="Quick check search">
      <button type="submit">CHECK</button>
    </form>
    ${flaggedSection}
    ${recentSection}
    ${emptySection}
    ${stats.total > shownCount ? `<p class="all-passes-link"><button type="button" class="btn-text" data-nav-link="vendors">See all ${stats.total} passes →</button></p>` : ""}`;

  document.querySelector("#quick-check").addEventListener("submit", (event) => {
    event.preventDefault();
    filters = { ...filters, query: document.querySelector("#quick-query").value, verdict: "all" };
    location.hash = "#vendors";
  });
}

/* ---------------- Vendor list ---------------- */

function renderVendors() {
  const rows = searchVendors(state.vendors, state.trades, filters);
  const hasFilters = filters.query || filters.verdict !== "all" || filters.category !== "all";

  let listHtml;
  if (!state.vendors.length) {
    listHtml = emptyPass(
      "No passes yet",
      "Add a seller before you pay them. You will record their phone and MoMo details, tick what you checked, and the pass gets stamped with a verdict.",
      `<button type="button" class="btn btn-ink" data-add-vendor>Add your first vendor</button>`
    );
  } else if (!rows.length) {
    listHtml = emptyPass(
      "No pass matches that search",
      `Nothing matches ${filters.query ? `"${filters.query}"` : "those filters"}. Check the spelling, or clear the filters above.`
    );
  } else {
    listHtml = `<div class="pass-stack">${rows.map(({ vendor, result }) => passStrip(vendor, result)).join("")}</div>`;
  }

  viewEl.innerHTML = `
    <div class="page-head">
      <h1 class="display">All passes</h1>
      <p class="page-lead">${rows.length === state.vendors.length ? `${state.vendors.length} pass${state.vendors.length === 1 ? "" : "es"}.` : `${rows.length} of ${state.vendors.length} shown.`}</p>
    </div>

    <div class="toolbar">
      <div class="search-field">
        <input type="search" id="filter-query" placeholder="Search name, business or phone" aria-label="Search vendors" value="${esc(filters.query)}">
      </div>
      <select id="filter-verdict" aria-label="Filter by verdict">
        <option value="all">All stamps</option>
        <option value="trusted">Trusted</option>
        <option value="caution">Proceed with caution</option>
        <option value="high-risk">High risk</option>
        <option value="avoid">Avoid</option>
      </select>
      <details class="more-filters" ${filters.category !== "all" || filters.sort !== "recent" ? "open" : ""}>
        <summary>Category and sort</summary>
        <div class="more-filters-body">
          <select id="filter-category" aria-label="Filter by category">
            <option value="all">All categories</option>
            ${CATEGORIES.map((category) => `<option>${esc(category)}</option>`).join("")}
          </select>
          <select id="filter-sort" aria-label="Sort vendors">
            <option value="recent">Recently checked</option>
            <option value="score-desc">Highest score</option>
            <option value="score-asc">Lowest score</option>
            <option value="name">Name A to Z</option>
          </select>
        </div>
      </details>
    </div>
    ${hasFilters ? `<p class="filters-note">Filters are on. <button type="button" class="btn-text" id="clear-filters-top">Clear them</button></p>` : ""}
    ${listHtml}`;

  const query = document.querySelector("#filter-query");
  query.addEventListener("input", () => {
    filters.query = query.value;
    const pos = query.selectionStart;
    renderVendors();
    const next = document.querySelector("#filter-query");
    next.focus();
    next.setSelectionRange(pos, pos);
  });
  const verdict = document.querySelector("#filter-verdict");
  verdict.value = filters.verdict;
  verdict.addEventListener("change", () => { filters.verdict = verdict.value; renderVendors(); });
  const category = document.querySelector("#filter-category");
  category.value = filters.category;
  category.addEventListener("change", () => { filters.category = category.value; renderVendors(); });
  const sort = document.querySelector("#filter-sort");
  sort.value = filters.sort;
  sort.addEventListener("change", () => { filters.sort = sort.value; renderVendors(); });

  for (const id of ["#clear-filters-top"]) {
    document.querySelector(id)?.addEventListener("click", () => {
      filters = { query: "", verdict: "all", category: "all", sort: filters.sort };
      renderVendors();
    });
  }
}

/* ---------------- Vendor detail: the pass itself ---------------- */

const VERDICT_SUMMARY = {
  trusted: "Strong signs across the board. Still confirm the exact item and delivery plan before paying.",
  caution: "Some good signs, some gaps. Keep the first order small, or agree pay on delivery.",
  "high-risk": "Too many gaps or bad signs for comfort. Get stronger proof, meet in person, or walk away.",
  avoid: "Do not send money to this seller based on what is recorded here.",
};

const OUTCOME_STAMPS = { delivered: "DELIVERED", delayed: "DELAYED", dispute: "DISPUTE", scam: "SCAM REPORTED" };
const CHECK_MARKS = { yes: "✓", no: "✕", unknown: "?" };
const NEXT_STATE = { unknown: "yes", yes: "no", no: "unknown" };

function checkRow(item, current, { interactive = true, showHint = true } = {}) {
  const box = interactive
    ? `<button type="button" class="box ${current}" data-check="${item.id}" data-state="${current}"
         aria-label="${esc(item.label)}: currently ${current === "unknown" ? "not checked" : current}. Activate to change.">${CHECK_MARKS[current]}</button>`
    : `<span class="box ${current}" aria-hidden="true">${CHECK_MARKS[current]}</span>`;
  return `
    <div class="check">
      ${box}
      <span class="what">${esc(item.label)}${showHint ? `<span class="detail">${esc(item.hint)}</span>` : ""}</span>
      <span class="points">${item.weight} pts</span>
    </div>`;
}

function adviceFor(vendor, result) {
  const checks = vendor.checks ?? {};
  const advice = [];
  if (result.verdict.id === "avoid") {
    advice.push("Do not send money to this seller. Find another seller for this item.");
    if (result.tradeCounts.scam) advice.push("A scam is already on record. Report the number to the network and to the police if you have not yet.");
    advice.push("If you must deal with them, meet in person and pay only with the item in your hand.");
    return advice;
  }
  if (checks.momoMatch === "no") {
    advice.push("The MoMo name does not match the seller. Do not pay until that is explained and verified.");
  }
  if (checks.escrowWilling === "no") {
    advice.push("Start small, or pay in parts. They will not do escrow, so keep the first amount one you can afford to lose.");
  } else if (checks.escrowWilling === "yes") {
    advice.push("They accept escrow, pay on delivery or a small first order. Use that, even when the score looks good.");
  }
  if (checks.locationKnown === "yes" && vendor.location) {
    advice.push(`For a large amount, meet at ${vendor.location} and inspect the item before paying.`);
  } else if (checks.locationKnown === "no") {
    advice.push("No physical location is known. Ask where you could pick up, and treat a refusal as an answer.");
  }
  if (result.verdict.id === "trusted") {
    advice.push("Confirm the exact item on video or in person, agree the delivery time, and keep the chat and receipt.");
  }
  return advice.slice(0, 3);
}

function renderDetail(id) {
  const vendor = vendorById(id);
  if (!vendor) {
    viewEl.innerHTML = emptyPass("Pass not found", "This record may have been deleted.", `<button type="button" class="btn btn-ink" data-nav-link="vendors">Back to all passes</button>`);
    return;
  }
  const result = scoreVendor(vendor, state.trades);
  const trades = state.trades
    .filter((trade) => trade.vendorId === vendor.id)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const momoMatch = namesMatch(vendor.name, vendor.momoName);
  const code = passNumber(vendor);
  const today = new Date().toLocaleDateString("en-GH", { day: "numeric", month: "long", year: "numeric" });
  const sellerLine = [vendor.name, vendor.location, vendor.category].filter(Boolean)
    .map((part) => esc(part)).join('<span class="sep">/</span>');
  const gaps = result.unknowns.length;

  const checklistHtml = CHECKLIST.map((item) =>
    checkRow(item, vendor.checks?.[item.id] ?? "unknown", { showHint: false })).join("");

  const tradesHtml = trades.length
    ? trades.map((trade) => `
        <div class="trade">
          <span class="date">${esc(formatDate(trade.date))}</span>
          <span class="item">${esc(trade.item)}${trade.notes ? `<span class="note">${esc(trade.notes)}</span>` : ""}</span>
          <span class="outcome outcome-${trade.outcome}">${OUTCOME_STAMPS[trade.outcome]}</span>
          <span class="amount">${esc(formatGHS(trade.amount))}
            <button type="button" class="trade-delete no-print" data-delete-trade="${esc(trade.id)}" aria-label="Delete trade ${esc(trade.item)}">Delete</button>
          </span>
        </div>`).join("")
    : `<p class="trade-empty">No trades logged yet. Log each order and what happened. Delivered trades raise the score, disputes and scam reports pull it down hard.</p>`;

  viewEl.innerHTML = `
    <div class="print-only print-head">
      <strong>VendorVerify trader's pass ${code}</strong><br>
      ${esc(displayName(vendor))} · Printed ${esc(today)} · Based only on checks recorded by the user. Not an official verification.
    </div>
    <div class="crumb-row no-print">
      <button type="button" class="btn-text" data-nav-link="vendors">← All passes</button>
      <div class="actions">
        <button type="button" class="btn" id="print-report">Print report</button>
        <button type="button" class="btn" id="edit-vendor">Edit details</button>
        <button type="button" class="btn-danger-link" id="delete-vendor">Delete</button>
      </div>
    </div>

    <article class="pass" aria-label="Trader's pass for ${esc(displayName(vendor))}">
      <div class="hole" aria-hidden="true"></div>
      ${state.dataSource === "sample" ? `<div class="sample-tag">SAMPLE DATA · FICTIONAL SELLER</div>` : ""}

      <div class="pass-head">
        <span class="pass-kind">Trader's pass</span>
        <span class="pass-no">No. ${code}</span>
        <span class="pass-checked">Checked ${esc(formatDate(vendor.checkedAt))} · ${esc(result.confidence)} confidence</span>
      </div>

      <div class="name-block">
        <h1 class="pass-name">${esc(displayName(vendor))}</h1>
        <p class="seller-line">${sellerLine}</p>
      </div>

      <section class="fields" aria-label="Seller details">
        <div class="field-cell">
          <span class="cell-label">${vendor.momoNumber ? "MoMo number" : "Phone number"}</span>
          <div class="big-number">${esc(formatPhone(vendor.momoNumber || vendor.phone))}</div>
          <div class="sub">${vendor.momoNumber
            ? `${esc(vendor.network)}${vendor.phone && vendor.phone !== vendor.momoNumber ? ` · Phone ${esc(formatPhone(vendor.phone))}` : ""}`
            : "No MoMo number recorded"}</div>
        </div>
        <div class="field-cell">
          <span class="cell-label">Name on the MoMo account</span>
          <div class="value">${vendor.momoName ? esc(vendor.momoName) : "Not recorded"}</div>
          ${momoMatch === true ? `<div class="sub match">✓ Matches the seller</div>` : ""}
          ${momoMatch === false ? `<div class="sub mismatch">✕ Does not match the seller. Ask why before paying.</div>` : ""}
        </div>
        <div class="field-cell">
          <span class="cell-label">Sells on</span>
          <div class="value sells-value">${vendor.socials ? vendor.socials.split(",").map((part) => esc(part.trim())).join("<br>") : "Not recorded"}</div>
        </div>
      </section>

      <div class="middle">
        <section class="checklist" aria-labelledby="checklist-title">
          <h2 id="checklist-title">What was checked</h2>
          <p class="lede">Tap a box to change it.${gaps ? ` ${gaps} box${gaps === 1 ? "" : "es"} still open.` : ""}</p>
          ${checklistHtml}
        </section>

        <section class="verdict-col" aria-labelledby="verdict-title">
          <span class="stamp stamp-large ${result.verdict.id}" role="img"
            aria-label="Stamped verdict: ${esc(result.verdict.label)}, ${result.score} out of 100">
            <span class="verdict-word">${STAMP_WORDS[result.verdict.id].word}</span>
            <span class="stamp-sub">${result.score} / 100 · ${STAMP_WORDS[result.verdict.id].action}</span>
          </span>
          <h2 id="verdict-title">Before you pay</h2>
          <p class="summary">${esc(VERDICT_SUMMARY[result.verdict.id])}</p>
          <ol>${adviceFor(vendor, result).map((line) => `<li>${esc(line)}</li>`).join("")}</ol>
          ${gaps ? `
            <p class="next-check"><strong>Next check</strong>
              Ask about ${esc(result.unknowns.slice(0, 2).join(" and ").toLowerCase())}.
              ${gaps > 2 ? `Then the remaining ${gaps - 2} open box${gaps - 2 === 1 ? "" : "es"}.` : "Those answers move the stamp."}
            </p>` : ""}
          <details class="quiet-details why-stamp">
            <summary>Why this stamp</summary>
            ${result.negatives.length ? `
              <div class="warning-signs">
                <h3>WARNING SIGNS ON RECORD</h3>
                <ul>${result.negatives.map((line) => `<li>${esc(line)}</li>`).join("")}</ul>
              </div>` : ""}
            <div class="score-lines" aria-label="Score breakdown">
              <div class="row"><span>Checklist</span><span>${result.checklistScore}</span></div>
              <div class="row"><span>Trade history</span><span>${result.tradeAdjustment > 0 ? "+" : ""}${result.tradeAdjustment}</span></div>
            </div>
          </details>
        </section>
      </div>

      <section class="tear" aria-labelledby="trades-title">
        <span class="scissors" aria-hidden="true">✂</span>
        <div class="tear-head">
          <h2 id="trades-title">Trade history</h2>
          <button type="button" class="btn no-print" id="add-trade">Log a trade</button>
        </div>
        ${tradesHtml}
        ${trades.length ? `
          <div class="trade-total">
            <span class="mono">${esc(formatGHS(result.tradeTotal))} total</span>
          </div>` : ""}
      </section>

      <footer class="pass-foot">
        ${vendor.notes ? `<p class="seller-notes">
          <strong>NOTES FROM THE CHECK</strong>
          ${esc(vendor.notes)}
        </p>` : ""}
        <div class="barcode" aria-hidden="true">
          ${barcodeSvg(code)}
          <div class="code">${code}</div>
        </div>
      </footer>
    </article>`;

  viewEl.querySelectorAll("[data-check]").forEach((button) => {
    button.addEventListener("click", () => {
      const next = NEXT_STATE[button.dataset.state] ?? "yes";
      vendor.checks = { ...emptyChecklist(), ...vendor.checks, [button.dataset.check]: next };
      vendor.checkedAt = new Date().toISOString().slice(0, 10);
      if (state.dataSource === "sample") state.dataSource = "custom";
      saveState();
      renderDetail(vendor.id);
      viewEl.querySelector(`[data-check="${button.dataset.check}"]`)?.focus();
    });
  });
  document.querySelector("#print-report").addEventListener("click", () => window.print());
  document.querySelector("#edit-vendor").addEventListener("click", () => openVendorDialog(vendor));
  document.querySelector("#delete-vendor").addEventListener("click", () => {
    askConfirm(
      `Delete ${displayName(vendor)}?`,
      "The pass, its checklist and its trade history will be removed from this browser. Export first if you want a copy.",
      "Delete vendor",
      () => {
        state.vendors = state.vendors.filter((item) => item.id !== vendor.id);
        state.trades = state.trades.filter((trade) => trade.vendorId !== vendor.id);
        saveState();
        toast(`${displayName(vendor)} deleted.`);
        location.hash = "#vendors";
      }
    );
  });
  document.querySelector("#add-trade").addEventListener("click", () => openTradeDialog(vendor));
  viewEl.querySelectorAll("[data-delete-trade]").forEach((button) => {
    button.addEventListener("click", () => {
      state.trades = state.trades.filter((trade) => trade.id !== button.dataset.deleteTrade);
      saveState();
      toast("Trade removed.");
      renderDetail(vendor.id);
    });
  });
}

/* ---------------- Scoring guide: terms on the back ---------------- */

function renderScoring() {
  const terms = [
    { id: "trusted", range: "80 to 100", score: 88, text: "Strong signs. Still confirm the item and delivery plan before paying." },
    { id: "caution", range: "60 to 79", score: 71, text: "Good signs with gaps. Small first order, or pay on delivery." },
    { id: "high-risk", range: "40 to 59", score: 47, text: "Too many gaps. Get stronger proof or walk away." },
    { id: "avoid", range: "Below 40", score: 21, text: "Do not send money based on what is recorded." },
  ];
  viewEl.innerHTML = `
    <article class="sheet" aria-labelledby="scoring-title">
      <div class="hole" aria-hidden="true"></div>
      <div class="sheet-head">
        <h1 class="display" id="scoring-title">Terms on<br>the back</h1>
        <p class="page-lead">Every point comes from something you checked or a trade you logged. VendorVerify never contacts a register, a network or a bank.</p>
      </div>

      <section aria-labelledby="weights-title">
        <h2 id="weights-title">What each box is worth</h2>
        <p>Tick earns full points. Question mark earns a quarter. Cross earns nothing and shows as a warning sign on the pass.</p>
        <table class="weight-table">
          <thead><tr><th scope="col">Check</th><th scope="col">Points</th></tr></thead>
          <tbody>
            ${CHECKLIST.map((item) => `<tr><td><strong>${esc(item.label)}</strong><span class="hint">${esc(item.hint)}</span></td><td class="pts">${item.weight}</td></tr>`).join("")}
          </tbody>
        </table>
      </section>

      <section aria-labelledby="bands-title">
        <h2 id="bands-title">The four stamps</h2>
        <div class="verdict-terms">
          ${terms.map((term) => `
            <div class="verdict-term">
              ${stamp({ score: term.score, verdict: { id: term.id, label: term.range } }, "small", term.range.toUpperCase())}
              <p>${term.text}</p>
            </div>`).join("")}
        </div>
      </section>

      <section aria-labelledby="trades-rule-title">
        <h2 id="trades-rule-title">Trade history moves the stamp</h2>
        <p><strong>Delivered as agreed</strong> adds 2 points each, up to +8. <strong>Delayed</strong> takes 3 off each, down to -9. <strong>A dispute</strong> takes 8 off each, down to -16.</p>
        <p><strong>A scam report caps the score at 29</strong>, whatever the checklist says. A lost payment is harder to argue with than a checklist.</p>
        <p><strong>Confidence</strong> shows how much of the checklist you actually answered: High at 75% or more, Medium from 45%, Low below that. A high score with low confidence means "looks fine, barely checked".</p>
      </section>

      <section aria-labelledby="limits-title">
        <h2 id="limits-title">Honest limits</h2>
        <p>VendorVerify does not check the Registrar of Companies, GRA, any telco or any bank. It cannot tell you whether a Ghana Card is genuine, whether a MoMo account is really theirs, or whether a shop exists.</p>
        <p>For large amounts, meet in person, use escrow, or pay on delivery. If you are scammed, report the number to your network and to the police, and log it here.</p>
      </section>
    </article>`;
}

/* ---------------- Data view: the filing cabinet ---------------- */

function renderData() {
  viewEl.innerHTML = `
    <article class="sheet" aria-labelledby="data-title">
      <div class="hole" aria-hidden="true"></div>
      <div class="sheet-head">
        <h1 class="display" id="data-title">The filing<br>cabinet</h1>
        <p class="page-lead">No account, no upload. Records live in this browser, so export a copy now and then. ${state.dataSource === "sample" ? "Fictional sample data." : `${state.vendors.length} passes, ${state.trades.length} trades.`}</p>
      </div>

      <section aria-label="Data actions">
        <div class="drawer-row">
          <div class="drawer-main">
            <h3>Export a backup</h3>
            <p>Every pass, checklist and trade as one JSON file.</p>
          </div>
          <button type="button" class="btn btn-ink" id="export-data">Export</button>
        </div>
        <div class="drawer-row">
          <div class="drawer-main">
            <h3>Import a backup</h3>
            <p>Restore from an export. Replaces what is in this browser.</p>
          </div>
          <label class="btn" for="import-file">Choose file</label>
          <input type="file" id="import-file" accept="application/json,.json" hidden>
        </div>
        <details class="quiet-details start-over">
          <summary>Start over</summary>
        <div class="drawer-row">
          <div class="drawer-main">
            <h3>Reset to sample data</h3>
            <p>Bring back the fictional sample sellers. Your current records will be replaced.</p>
          </div>
          <button type="button" class="btn" id="reset-sample">Reset to sample</button>
        </div>
        <div class="drawer-row">
          <div class="drawer-main">
            <h3>Delete everything</h3>
            <p>Remove all passes and trades from this browser. This cannot be undone.</p>
          </div>
          <button type="button" class="btn" id="clear-all">Delete all data</button>
        </div>
        </details>
      </section>
    </article>`;

  document.querySelector("#export-data").addEventListener("click", () => {
    const blob = new Blob([exportData(state)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `vendorverify-export-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    toast("Backup downloaded.");
  });

  document.querySelector("#import-file").addEventListener("change", async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      const restored = importData(await file.text());
      askConfirm(
        "Replace current data?",
        `The file holds ${restored.vendors.length} vendors and ${restored.trades.length} trades. Importing replaces everything currently in this browser.`,
        "Import and replace",
        () => {
          state = { ...restored, dataSource: "custom" };
          saveState();
          toast("Data imported.");
          renderData();
        }
      );
    } catch (error) {
      toast(error.message);
    }
    event.target.value = "";
  });

  document.querySelector("#reset-sample").addEventListener("click", () => {
    askConfirm("Reset to sample data?", "Your current records will be replaced with the fictional sample sellers.", "Reset", () => {
      state = structuredClone(sampleState);
      saveState();
      toast("Sample data restored.");
      renderData();
    });
  });

  document.querySelector("#clear-all").addEventListener("click", () => {
    askConfirm("Delete everything?", "All vendors and trades in this browser will be removed. Export first if you want a copy.", "Delete all", () => {
      state = { vendors: [], trades: [], dataSource: "custom" };
      saveState();
      toast("All data deleted.");
      renderData();
    });
  });
}

/* ---------------- Dialogs: filling in a blank pass ---------------- */

function fillSelect(select, options, value) {
  select.innerHTML = options.map((option) => `<option>${esc(option)}</option>`).join("");
  if (value) select.value = value;
}

function showFormErrors(summaryEl, form, errors) {
  const messages = Object.values(errors);
  summaryEl.hidden = !messages.length;
  summaryEl.innerHTML = messages.length
    ? `<strong>There is a problem</strong><br>${messages.map((message) => esc(message)).join("<br>")}`
    : "";
  form.querySelectorAll("[data-error-for]").forEach((el) => {
    const message = errors[el.dataset.errorFor];
    el.hidden = !message;
    el.textContent = message ?? "";
  });
  form.querySelectorAll("input, select, textarea").forEach((input) => {
    if (input.name && errors[input.name]) input.setAttribute("aria-invalid", "true");
    else input.removeAttribute("aria-invalid");
  });
  if (messages.length) form.querySelector('[aria-invalid="true"]')?.focus();
}

function renderDialogChecklist() {
  const wrap = document.querySelector("#dialog-checklist");
  wrap.innerHTML = CHECKLIST.map((item) => checkRow(item, dialogChecks[item.id] ?? "unknown")).join("");
  wrap.querySelectorAll("[data-check]").forEach((button) => {
    button.addEventListener("click", () => {
      dialogChecks = { ...dialogChecks, [button.dataset.check]: NEXT_STATE[button.dataset.state] ?? "yes" };
      renderDialogChecklist();
      updateStampPreview();
      document.querySelector(`#dialog-checklist [data-check="${button.dataset.check}"]`)?.focus();
    });
  });
}

// The stamp lands live while the blank pass is being filled in.
function updateStampPreview() {
  const preview = document.querySelector("#vendor-stamp-preview");
  const draft = { id: editingVendorId ?? "draft", checks: dialogChecks };
  const result = scoreVendor(draft, state.trades);
  preview.innerHTML = stamp(result, "medium") + `<span class="stamp-caption">STAMP SO FAR</span>`;
}

function openVendorDialog(vendor = null) {
  editingVendorId = vendor?.id ?? null;
  dialogChecks = { ...emptyChecklist(), ...(vendor?.checks ?? {}) };
  const dialog = document.querySelector("#vendor-dialog");
  const form = document.querySelector("#vendor-form");
  document.querySelector("#vendor-dialog-title").textContent = vendor
    ? `Edit ${displayName(vendor)}`
    : "New trader's pass";
  document.querySelector("#vendor-submit").textContent = vendor ? "Save changes" : "Add vendor";
  fillSelect(document.querySelector("#f-network"), NETWORKS, vendor?.network ?? "MTN");
  fillSelect(document.querySelector("#f-category"), CATEGORIES, vendor?.category ?? CATEGORIES[0]);
  form.elements.name.value = vendor?.name ?? "";
  form.elements.businessName.value = vendor?.businessName ?? "";
  form.elements.phone.value = vendor?.phone ?? "";
  form.elements.location.value = vendor?.location ?? "";
  form.elements.momoNumber.value = vendor?.momoNumber ?? "";
  form.elements.momoName.value = vendor?.momoName ?? "";
  form.elements.socials.value = vendor?.socials ?? "";
  form.elements.notes.value = vendor?.notes ?? "";
  document.querySelector("#vendor-more").open = Boolean(
    vendor && (vendor.businessName || vendor.location || vendor.socials || vendor.notes)
  );
  showFormErrors(document.querySelector("#vendor-errors"), form, {});
  renderDialogChecklist();
  updateStampPreview();
  updateVendorHints();
  dialog.showModal();
  form.elements.name.focus();
}

function updateVendorHints() {
  const form = document.querySelector("#vendor-form");
  const networkHint = document.querySelector("#network-hint");
  const guessed = networkFromPhone(form.elements.momoNumber.value || form.elements.phone.value);
  if (guessed && guessed !== form.elements.network.value) {
    networkHint.hidden = false;
    networkHint.textContent = `That prefix is usually ${guessed}. Numbers can be ported, so confirm with the seller.`;
    networkHint.className = "hint hint-warn";
  } else {
    networkHint.hidden = true;
  }
  const nameHint = document.querySelector("#momo-name-hint");
  const match = namesMatch(form.elements.name.value, form.elements.momoName.value);
  if (match === false) {
    nameHint.hidden = false;
    nameHint.textContent = "This name does not match the seller name. That is a common fraud sign. Ask why before paying.";
    nameHint.className = "hint hint-warn";
  } else if (match === true) {
    nameHint.hidden = false;
    nameHint.textContent = "Matches the seller name.";
    nameHint.className = "hint";
  } else {
    nameHint.hidden = true;
  }
}

function openTradeDialog(vendor) {
  tradeVendorId = vendor.id;
  const dialog = document.querySelector("#trade-dialog");
  const form = document.querySelector("#trade-form");
  document.querySelector("#trade-dialog-title").textContent = `Log a trade with ${displayName(vendor)}`;
  const outcome = document.querySelector("#t-outcome");
  outcome.innerHTML = Object.entries(TRADE_OUTCOMES)
    .map(([value, rule]) => `<option value="${value}">${esc(rule.label)}</option>`)
    .join("");
  form.reset();
  form.elements.date.value = new Date().toISOString().slice(0, 10);
  showFormErrors(document.querySelector("#trade-errors"), form, {});
  dialog.showModal();
  // form.elements.item is the collection's built-in method, not the input.
  document.querySelector("#t-item").focus();
}

function askConfirm(title, body, okLabel, action) {
  document.querySelector("#confirm-title").textContent = title;
  document.querySelector("#confirm-body").textContent = body;
  document.querySelector("#confirm-ok").textContent = okLabel;
  confirmAction = action;
  document.querySelector("#confirm-dialog").showModal();
  document.querySelector("#confirm-cancel").focus();
}

let toastTimer;
function toast(message) {
  const el = document.querySelector("#toast");
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 4200);
}

/* ---------------- Wiring and routing ---------------- */

function route() {
  const hash = location.hash.replace(/^#/, "") || "dashboard";
  const [page, param] = hash.split("/");
  const current = page === "vendor" ? "vendors" : page;
  document.querySelectorAll("[data-nav]").forEach((item) => {
    if (item.dataset.nav === current && item.closest(".topnav")) item.setAttribute("aria-current", "page");
    else item.removeAttribute("aria-current");
  });
  if (page === "vendors") renderVendors();
  else if (page === "vendor") renderDetail(decodeURIComponent(param ?? ""));
  else if (page === "scoring") renderScoring();
  else if (page === "data") renderData();
  else renderDashboard();
  document.querySelector("#main").focus({ preventScroll: true });
  window.scrollTo({ top: 0 });
}

document.addEventListener("click", (event) => {
  const nav = event.target.closest("[data-nav], [data-nav-link]");
  if (nav) {
    const target = nav.dataset.nav ?? nav.dataset.navLink;
    if (location.hash === `#${target}`) route();
    else location.hash = `#${target}`;
    return;
  }
  const open = event.target.closest("[data-open-vendor]");
  if (open) {
    location.hash = `#vendor/${encodeURIComponent(open.dataset.openVendor)}`;
    return;
  }
  if (event.target.closest("[data-add-vendor]")) {
    openVendorDialog();
    return;
  }
  const verdictFilter = event.target.closest("[data-filter-verdict]");
  if (verdictFilter) {
    filters = { ...filters, verdict: verdictFilter.dataset.filterVerdict, query: "" };
    if (location.hash === "#vendors") renderVendors();
    else location.hash = "#vendors";
  }
});

document.querySelectorAll("dialog [data-close]").forEach((button) => {
  button.addEventListener("click", () => button.closest("dialog").close());
});

document.querySelector("#vendor-form").addEventListener("input", updateVendorHints);
document.querySelector("#vendor-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.target;
  const input = Object.fromEntries(new FormData(form).entries());
  const { valid, errors } = validateVendor(input);
  showFormErrors(document.querySelector("#vendor-errors"), form, errors);
  if (!valid) return;

  const clean = {
    name: input.name.trim(),
    businessName: input.businessName.trim(),
    phone: input.phone.trim(),
    location: input.location.trim(),
    momoNumber: input.momoNumber.trim(),
    network: input.network,
    momoName: input.momoName.trim(),
    category: input.category,
    socials: input.socials.trim(),
    notes: input.notes.trim(),
    checks: { ...dialogChecks },
  };

  if (editingVendorId) {
    const vendor = vendorById(editingVendorId);
    Object.assign(vendor, clean);
    vendor.checkedAt = new Date().toISOString().slice(0, 10);
    if (state.dataSource === "sample") state.dataSource = "custom";
    saveState();
    document.querySelector("#vendor-dialog").close();
    toast("Pass updated. Stamp re-inked.");
    renderDetail(vendor.id);
  } else {
    const vendor = {
      id: makeId("vendor"),
      ...clean,
      checkedAt: new Date().toISOString().slice(0, 10),
    };
    state.vendors.unshift(vendor);
    if (state.dataSource === "sample") state.dataSource = "custom";
    saveState();
    document.querySelector("#vendor-dialog").close();
    toast("Pass issued. Here is the stamp.");
    location.hash = `#vendor/${encodeURIComponent(vendor.id)}`;
  }
});

document.querySelector("#trade-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.target;
  const input = Object.fromEntries(new FormData(form).entries());
  const { valid, errors } = validateTrade(input);
  showFormErrors(document.querySelector("#trade-errors"), form, errors);
  if (!valid) return;
  state.trades.unshift({
    id: makeId("trade"),
    vendorId: tradeVendorId,
    item: input.item.trim(),
    amount: Number(input.amount),
    date: input.date,
    outcome: input.outcome,
    notes: input.notes.trim(),
  });
  if (state.dataSource === "sample") state.dataSource = "custom";
  saveState();
  document.querySelector("#trade-dialog").close();
  toast("Trade written on the back of the pass.");
  renderDetail(tradeVendorId);
});

document.querySelector("#confirm-cancel").addEventListener("click", () => {
  confirmAction = null;
  document.querySelector("#confirm-dialog").close();
});
document.querySelector("#confirm-ok").addEventListener("click", () => {
  document.querySelector("#confirm-dialog").close();
  const action = confirmAction;
  confirmAction = null;
  action?.();
});

window.addEventListener("hashchange", route);
saveState();
route();
