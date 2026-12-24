import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { percentileOf, payAt, bandCoverage, positioning, round, payOptions, agingFactor, reachText } from "../js/math.js";
import { D, init, pay } from "../js/data.js";
import { normalizeParams, pageLink, readHash, model } from "../js/model.js";
import { buildBrief } from "../js/brief.js";
globalThis.fetch = async path => {
  try { const json = JSON.parse(await readFile(new URL("../" + path, import.meta.url), "utf8")); return {ok:true,json:async()=>json}; }
  catch { return {ok:false}; }
};
await init();
const rows = await pay("17-2141");
const national = rows.get("99");
test("published percentiles round-trip on actual mechanical dataset", () => {
  for (const p of [10,25,50,75,90]) {
    const actual = national["p"+p];
    if (actual != null) {
      assert.ok(Math.abs(payAt(p,national)-actual)<1e-6);
      assert.equal(Math.round(percentileOf(actual,national).pct), p);
    }
  }
});
test("missing and tied percentile data never produce fictional exact ranks", () => {
  assert.equal(round(null),null);
  assert.equal(percentileOf(100,{p25:100,p50:100,p75:200}).pct,null);
  assert.equal(positioning(percentileOf(90,{p50:100,p75:200})),"Insufficient data");
  assert.match(bandCoverage(80,90,{p25:100,p75:200}).span,/below the 25th/);
  assert.match(reachText(null,"not enough BLS data"),/Insufficient data/);
  assert.equal(payAt(10,{p25:100,p75:200}),null);
});
test("options reach their stated floor; unaged math and zero preserved", () => {
  const opts=payOptions(national,1,30000,40000);
  assert.ok(opts.find(x=>x.option.includes("market median")).hi>=national.p50);
  assert.equal(agingFactor(0,20),1);
  assert.match(pageLink("price",normalizeParams({basis:"manual",g:0})),/g=0/);
});
test("navigation and links retain market context and exclude private data", () => {
  const p=normalizeParams({occ:"17-2141",area:"99",lvl:"senior",lo:105000,hi:140000,offer:123456,cur:111111,exp:140000,bonus:12,x:150000,preparedFor:"SECRET"});
  const url=pageLink("report",p);
  assert.match(url,/lo=105000/);
  assert.doesNotMatch(url,/offer=|cur=|exp=|bonus=|x=|SECRET/);
  assert.doesNotMatch(pageLink("report",p,{includeBand:false}),/lo=|hi=/);
  const imported=readHash("#/offer?occ=17-2141&area=99&offer=123456&cur=111111").params;
  assert.equal(imported.offer,123456); assert.doesNotMatch(pageLink("offer",imported),/123456|111111/);
});
test("invalid inputs are validated and published wages use factor 1", async()=>{
  const p=normalizeParams({occ:"invalid",area:"bad",lvl:"invalid",offer:-5,basis:"published",g:99});
  assert.equal(p.occ,"17-2141"); assert.equal(p.area,"99"); assert.equal(p.lvl,"any"); assert.equal(p.offer,undefined);
  const m=await model(p); assert.equal(m.factor,1); assert.equal(m.median,national.p50);
  const b=buildBrief(m,{lo:105000,hi:140000,work:"Not specified",employment:"Direct hire",reloc:"Not specified"});
  assert.match(b.about,/without aging/); assert.match(b.subtitle,/Direct hire/);
});
test("all supported occupations: actual bundled data model and report smoke", async () => {
  for (const o of D.meta.occupations) {
    const data=await pay(o.code);
    const local=[...data.keys()].find(id=>id!=="99");
    for (const area of ["99",local].filter(Boolean)) {
      const m=await model(normalizeParams({occ:o.code,area,lvl:"senior",basis:"published"}));
      assert.ok(m.median>0,o.code+" "+area);
      const b=buildBrief(m,{lo:90000,hi:120000,work:"Not specified",reloc:"Not specified"});
      assert.ok(!/undefined|NaN/.test(b.bottomLine+" "+b.supply+" "+b.about),o.code+" "+area);
      assert.equal(b.percentiles.length,5);
    }
  }
});
test("existing single and combined PDF exports generate valid PDF bytes", async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  const { briefPdf, packPdf } = await import("../js/brief.js");
  globalThis.window = { jspdf: require("../vendor/jspdf.umd.min.js") };
  const m = await model(normalizeParams({occ:"17-2141",area:"99",lvl:"any",basis:"published"}));
  const brief=buildBrief(m,{lo:105000,hi:140000,work:"Not specified",employment:"Direct hire",reloc:"Not specified",preparedFor:"Example client"});
  for (const pdf of [briefPdf(brief), packPdf([brief,brief],{preparedFor:"Example client"})]) {
    const bytes = Buffer.from(pdf.output("arraybuffer"));
    assert.equal(bytes.subarray(0,5).toString(),"%PDF-");
    assert.ok(bytes.length > 1000);
  }
});
