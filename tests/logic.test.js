import test from "node:test";
import assert from "node:assert/strict";
import {
  CHECKLIST,
  dashboardStats,
  emptyChecklist,
  exportData,
  formatGHS,
  formatPhone,
  importData,
  isValidGhanaPhone,
  namesMatch,
  networkFromPhone,
  scoreVendor,
  searchVendors,
  validateTrade,
  validateVendor,
  verdictForScore,
} from "../js/logic.js";
import { sampleState } from "../js/sample-data.js";

function vendorWith(checks, id = "v1") {
  return { id, name: "Test Seller", businessName: "Test Shop", checks };
}
const allYes = Object.fromEntries(CHECKLIST.map((item) => [item.id, "yes"]));
const allNo = Object.fromEntries(CHECKLIST.map((item) => [item.id, "no"]));

test("checklist weights add up to 100", () => {
  assert.equal(CHECKLIST.reduce((sum, item) => sum + item.weight, 0), 100);
});

test("a fully verified vendor scores 100 and is Trusted", () => {
  const result = scoreVendor(vendorWith(allYes), []);
  assert.equal(result.score, 100);
  assert.equal(result.verdict.id, "trusted");
  assert.equal(result.confidence, "High");
  assert.equal(result.negatives.length, 0);
});

test("a vendor failing every check scores 0 and is Avoid", () => {
  const result = scoreVendor(vendorWith(allNo), []);
  assert.equal(result.score, 0);
  assert.equal(result.verdict.id, "avoid");
  assert.ok(result.negatives.length >= 8);
});

test("unknown checks earn only partial credit and lower confidence", () => {
  const result = scoreVendor(vendorWith(emptyChecklist()), []);
  assert.equal(result.score, 25);
  assert.equal(result.confidence, "Low");
  assert.equal(result.unknowns.length, CHECKLIST.length);
});

test("verdict bands", () => {
  assert.equal(verdictForScore(80).label, "Trusted");
  assert.equal(verdictForScore(79).label, "Proceed with caution");
  assert.equal(verdictForScore(60).label, "Proceed with caution");
  assert.equal(verdictForScore(59).label, "High risk");
  assert.equal(verdictForScore(40).label, "High risk");
  assert.equal(verdictForScore(39).label, "Avoid");
});

test("delivered trades help, capped at +8", () => {
  const trades = Array.from({ length: 10 }, (_, i) => ({
    id: `t${i}`, vendorId: "v1", outcome: "delivered", amount: 100,
  }));
  const result = scoreVendor(vendorWith(emptyChecklist()), trades);
  assert.equal(result.tradeAdjustment, 8);
  assert.equal(result.score, 33);
});

test("a scam report caps the score in Avoid territory", () => {
  const trades = [{ id: "t1", vendorId: "v1", outcome: "scam", amount: 2800 }];
  const result = scoreVendor(vendorWith(allYes), trades);
  assert.ok(result.score <= 29);
  assert.equal(result.verdict.id, "avoid");
  assert.match(result.negatives.join(" "), /scam report/i);
});

test("disputes and delays pull the score down", () => {
  const trades = [
    { id: "t1", vendorId: "v1", outcome: "dispute", amount: 500 },
    { id: "t2", vendorId: "v1", outcome: "delayed", amount: 200 },
  ];
  const result = scoreVendor(vendorWith(allYes), trades);
  assert.equal(result.tradeAdjustment, -11);
  assert.equal(result.score, 89);
});

test("trades belonging to other vendors are ignored", () => {
  const trades = [{ id: "t1", vendorId: "someone-else", outcome: "scam", amount: 10 }];
  assert.equal(scoreVendor(vendorWith(allYes), trades).score, 100);
});

test("Ghana phone validation accepts local and international forms", () => {
  assert.ok(isValidGhanaPhone("0244123087"));
  assert.ok(isValidGhanaPhone("024 412 3087"));
  assert.ok(isValidGhanaPhone("+233244123087"));
  assert.ok(isValidGhanaPhone("+233 24 412 3087"));
  assert.ok(isValidGhanaPhone("0208456719"));
  assert.ok(!isValidGhanaPhone("024412308"));
  assert.ok(!isValidGhanaPhone("02441230870"));
  assert.ok(!isValidGhanaPhone("+2348012345678"));
  assert.ok(!isValidGhanaPhone("hello"));
  assert.ok(!isValidGhanaPhone(""));
});

test("phone formatting groups digits the Ghana way", () => {
  assert.equal(formatPhone("0244123087"), "024 412 3087");
  assert.equal(formatPhone("+233244123087"), "024 412 3087");
  assert.equal(formatPhone("nonsense"), "nonsense");
});

test("network guess from prefix", () => {
  assert.equal(networkFromPhone("0244123087"), "MTN");
  assert.equal(networkFromPhone("0557319042"), "MTN");
  assert.equal(networkFromPhone("0208456719"), "Telecel");
  assert.equal(networkFromPhone("0276194830"), "AT");
  assert.equal(networkFromPhone("0302123456"), null);
});

test("name matching for MoMo checks", () => {
  assert.equal(namesMatch("Ama Serwaa", "Ama Serwaa"), true);
  assert.equal(namesMatch("Yaw Darko", "Y. Darko Ventures"), true);
  assert.equal(namesMatch("Unknown seller", "Michael Osei"), false);
  assert.equal(namesMatch("", "Ama Serwaa"), null);
});

test("vendor validation reports field errors", () => {
  const bad = validateVendor({ name: "", phone: "123", momoNumber: "999" });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.name && bad.errors.phone && bad.errors.momoNumber);
  const good = validateVendor({ name: "Ama", phone: "0244123087", momoNumber: "", category: "Other", network: "MTN" });
  assert.equal(good.valid, true);
});

test("trade validation", () => {
  assert.equal(validateTrade({ item: "Cloth", amount: 360, date: "2026-12-01", outcome: "delivered" }).valid, true);
  const bad = validateTrade({ item: "", amount: -5, date: "soon", outcome: "whatever" });
  assert.equal(bad.valid, false);
  assert.equal(Object.keys(bad.errors).length, 4);
});

test("search matches name, business, location and phone digits", () => {
  const { vendors, trades } = sampleState;
  assert.equal(searchVendors(vendors, trades, { query: "serwaa" }).length, 1);
  assert.equal(searchVendors(vendors, trades, { query: "kumasi" }).length, 1);
  assert.equal(searchVendors(vendors, trades, { query: "0244123" }).length, 1);
  assert.equal(searchVendors(vendors, trades, { query: "no such seller" }).length, 0);
});

test("filter by verdict and category, sort by score", () => {
  const { vendors, trades } = sampleState;
  const avoid = searchVendors(vendors, trades, { verdict: "avoid" });
  assert.ok(avoid.length >= 1 && avoid.every((row) => row.result.verdict.id === "avoid"));
  const fashion = searchVendors(vendors, trades, { category: "Fashion and fabrics" });
  assert.equal(fashion.length, 2);
  const sorted = searchVendors(vendors, trades, { sort: "score-desc" });
  for (let i = 1; i < sorted.length; i += 1) {
    assert.ok(sorted[i - 1].result.score >= sorted[i].result.score);
  }
});

test("dashboard stats count verdicts and flag risky vendors", () => {
  const stats = dashboardStats(sampleState.vendors, sampleState.trades);
  assert.equal(stats.total, sampleState.vendors.length);
  const counted = Object.values(stats.byVerdict).reduce((a, b) => a + b, 0);
  assert.equal(counted, stats.total);
  assert.ok(stats.flagged.length >= 1);
  assert.equal(stats.recentChecks[0].vendor.id, "sample-deals");
});

test("sample data produces a spread of verdicts", () => {
  const stats = dashboardStats(sampleState.vendors, sampleState.trades);
  assert.ok(stats.byVerdict.trusted >= 1, "at least one trusted sample");
  assert.ok(stats.byVerdict.avoid >= 1, "at least one avoid sample");
});

test("export and import round-trip the dataset", () => {
  const text = exportData(sampleState, new Date("2026-12-19T00:00:00Z"));
  const restored = importData(text);
  assert.equal(restored.vendors.length, sampleState.vendors.length);
  assert.equal(restored.trades.length, sampleState.trades.length);
  assert.equal(restored.vendors[0].checks.momoMatch, "yes");
});

test("import rejects files that are not VendorVerify exports", () => {
  assert.throws(() => importData("not json"), /not valid JSON/);
  assert.throws(() => importData('{"hello": 1}'), /does not look like/);
  assert.throws(() => importData('{"vendors": [{}], "trades": []}'), /has no name/);
});

test("import drops trades pointing at missing vendors", () => {
  const text = JSON.stringify({
    vendors: [{ id: "a", name: "Ama" }],
    trades: [
      { id: "t1", vendorId: "a", outcome: "delivered", amount: 10 },
      { id: "t2", vendorId: "ghost", outcome: "scam", amount: 10 },
    ],
  });
  const restored = importData(text);
  assert.equal(restored.trades.length, 1);
  assert.equal(restored.vendors[0].checks.identitySeen, "unknown");
});

test("money formatting uses the cedi", () => {
  assert.match(formatGHS(2800), /2,800/);
  assert.match(formatGHS(2800), /GH₵|GHS|₵/);
});
