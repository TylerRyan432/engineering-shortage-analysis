import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { D, init, pay, employers } from "../js/data.js";
import { normalizeParams, readHash, pageLink, model, basisLine } from "../js/model.js";
import { payAt } from "../js/math.js";
import { analyzeDescription, requirementKind, starterBoolean, budgetPlan, rankMarkets, referencePercentile,
  filterEmployers, buildSnapshot, planBrief, csvEncode, JD_LIMIT } from "../js/strategy.js";
import { stageStrategy, matchingStrategy, clearStrategyHandoff } from "../js/strategy_handoff.js";
import { buildBrief, briefPdf, packPdf } from "../js/brief.js";
globalThis.fetch=async path=>{
  try {const json=JSON.parse(await readFile(new URL("../"+path,import.meta.url),"utf8"));return {ok:true,json:async()=>json};}
  catch{return {ok:false};}
};
await init();
const aq=normalizeParams({occ:"17-2011",area:"31080",lo:105000,hi:140000,lvl:"intermediate",basis:"published"});
const m=await model(aq);
const ref=referencePercentile(aq.lvl);

test("JD mapper recognizes plausible role, cites matching terms, separates explicit requirements",()=>{
  const result=analyzeDescription("Aerospace engineer\nAircraft structures and flight test\nRequired qualifications:\nMinimum 5+ years of experience\nActive security clearance\nSolidWorks preferred\nPreferred qualifications:\nANSYS\nProfessional engineer license not required",D.meta);
  assert.equal(result.suggestions[0].code,"17-2011");
  assert.ok(result.suggestions[0].titles.includes("aerospace engineer"));
  assert.ok(result.suggestions[0].duties.includes("aircraft structures"));
  const signals=Object.fromEntries(result.signals.map(s=>[s.label,s.matches]));
  assert.equal(signals["Security clearance"][0].kind,"Required");
  assert.equal(signals["Years of experience"][0].kind,"Required");
  assert.ok(signals["CAD / design tools"].some(x=>x.term==="solidworks"&&x.kind==="Preferred"));
  assert.ok(signals["Simulation / analysis"].some(x=>x.term==="ansys"&&x.kind==="Preferred"));
  assert.equal(signals["Professional license"][0].kind,"Review");
});
test("no forced occupational mapping and ambiguous title has alternatives",()=>{
  assert.equal(analyzeDescription("We are a friendly organization. Please contact us.",D.meta).suggestions.length,0);
  const results=analyzeDescription("Process engineer",D.meta).suggestions.map(x=>x.code);
  assert.ok(results.includes("17-2041")&&results.includes("17-2112"));
  const tech=analyzeDescription("Mechanical engineering technician; mechanical testing and prototype assembly",D.meta);
  assert.equal(tech.suggestions[0].code,"17-3027");
  assert.ok(!tech.suggestions.some(x=>x.code==="17-2141"&&x.titleEvidence));
  assert.equal(requirementKind("Must have X; Y preferred"),"Review");
  assert.equal(requirementKind("Professional license not required","Required"),"Review");
  assert.ok(analyzeDescription("x".repeat(JD_LIMIT+1),D.meta).truncated);
});
test("Boolean starter uses selected role titles and explicit optional terms only",()=>{
  const q=starterBoolean("17-2011",D.meta,["solidworks","ansys"]);
  assert.match(q,/aerospace engineer/);
  assert.match(q,/AND \("solidworks" OR "ansys"\)/);
  assert.doesNotMatch(starterBoolean("17-2011",D.meta),/ AND /);
});
test("budget plan handles midpoint, explicit out-of-band, reversed range and no budget",()=>{
  const b=budgetPlan(m.row,m.factor,{...aq,level:aq.lvl});
  assert.equal(b.working,122500);
  assert.equal(b.pct,37.5);
  assert.equal(b.basis,"Range midpoint");
  assert.equal(b.reference,payAt(37.5,m.row,m.factor));
  const reversed=budgetPlan(m.row,m.factor,{lo:140000,hi:105000,target:150000,level:"intermediate"});
  assert.deepEqual(reversed.band,[105000,140000]);assert.ok(reversed.outside);
  assert.equal(reversed.working,150000);
  const illustrative=budgetPlan(m.row,m.factor,{level:"any"});
  assert.equal(illustrative.pct,50);assert.ok(illustrative.illustrative);assert.equal(illustrative.band,null);
  assert.equal(budgetPlan({},1,{}).reference,null);
  assert.equal(budgetPlan(m.row,m.factor,{lo:-1,hi:NaN,target:Infinity}).illustrative,true);
});
test("ranking respects local radius, relocation destination, national block and transparent order",()=>{
  const row=(emp,p50)=>({emp,lq:1,p10:p50*.5,p25:p50*.75,p50,p75:p50*1.3,p90:p50*1.6});
  const areas=new Map([["99",{id:"99",short:"US"}],["a",{id:"a",short:"Hiring metro",lat:34,lon:-118}],["b",{id:"b",short:"Nearby",lat:34.1,lon:-118}],["c",{id:"c",short:"Far",lat:41,lon:-87}],["d",{id:"d",short:"Near and large",lat:34.2,lon:-118}],["e",{id:"e",short:"Missing coordinates"}]]);
  const rows=new Map([["99",row(40000,100000)],["a",row(500,95000)],["b",row(1000,110000)],["c",row(2000,100000)],["d",row(1500,90000)],["e",row(300,80000)]]);
  let result=rankMarkets(rows,areas,{mode:"local",destination:"a",radius:50,target:100000,pct:50});
  assert.deepEqual(result.rows.map(x=>x.id),["d","a","b"]);
  assert.ok(result.rows[0].aligned);assert.ok(!result.rows.at(-1).aligned);
  result=rankMarkets(rows,areas,{mode:"relocation",destination:"a",target:100000,pct:50});
  assert.ok(!result.rows.some(x=>x.id==="a"||x.id==="99"));
  assert.equal(rankMarkets(rows,areas,{mode:"local",destination:"99",target:120000}).rows.length,0);
  assert.ok(rankMarkets(rows,areas,{mode:"relocation",destination:"99",target:120000}).blocked);
  assert.ok(rankMarkets(rows,areas,{mode:"local",destination:"e",target:120000}).blocked);
  assert.equal(rankMarkets(rows,areas,{mode:"remote",destination:"99",target:100000,minEmployment:1200}).rows.length,2);
});
test("all 40 occupations support actual-data search plans and ordered metro screens",async()=>{
  for(const occ of D.meta.occupations) {
    const p=normalizeParams({occ:occ.code,area:"99",lvl:"senior",basis:"published"});
    const mod=await model(p);const b=budgetPlan(mod.row,mod.factor,{level:p.lvl});
    assert.ok(b.reference>0,occ.code);
    const r=rankMarkets(mod.rows,D.areaById,{mode:"remote",target:b.working,pct:b.pct,factor:mod.factor,minEmployment:100});
    for(let i=0;i<r.rows.length;i++){
      assert.ok(r.rows[i].employment>=100&&r.rows[i].id!=="99");
      if(i&&r.rows[i].aligned)assert.ok(r.rows[i-1].aligned&&r.rows[i-1].employment>=r.rows[i].employment);
    }
    const snap=buildSnapshot({model:mod,params:p,budget:b,marketResult:r,mode:"remote",minEmployment:100,radius:60,sourceYear:D.meta.year,basis:basisLine(mod)});
    assert.ok(!/NaN|undefined/.test(planBrief(snap,{requestedLabel:"United States"})),occ.code);
  }
});
test("employer filter does not silently substitute national records and respects sample criteria",async()=>{
  const data=await employers("17-2011");
  assert.equal(data.available,true);
  const local=filterEmployers(data.rows,{area:"31080",minFilings:1});
  assert.ok(local.every(r=>r.area==="31080"&&!r.staffing&&r.filings>=1));
  assert.equal(filterEmployers(data.rows,{area:"does-not-exist"}).length,0);
  const national=filterEmployers(data.rows,{area:"99",minFilings:2,includeStaffing:true});
  assert.ok(national.every(r=>r.area==="99"&&r.filings>=2));
  assert.equal(filterEmployers(data.rows,{area:"31080",query:"definitely impossible company xyz"}).length,0);
});
test("strategy router excludes arbitrary private fields and market-only links omit pay",()=>{
  const p={...aq,jobDescription:"CONFIDENTIAL",target:133333,boolean:"private-query",scenario:"secret"};
  const link=pageLink("strategy",p,{includeBand:false});
  assert.match(link,/^#\/strategy\?/);assert.doesNotMatch(link,/CONFIDENTIAL|133333|private-query|secret|lo=|hi=/);
  assert.equal(readHash(link).page,"strategy");
  assert.equal(readHash(link).params.occ,"17-2011");
});
test("CSV export encodes quotes, newlines and formula-like text",()=>{
  assert.equal(csvEncode([['=HYPERLINK("example")',' +cmd',"-1", -1, "normal, text",null]]),'"\'=HYPERLINK(""example"")","\' +cmd","\'-1","-1","normal, text",');
});
test("explicit strategy handoff matches exact search and preserves existing PDF flow",()=>{
  const b=budgetPlan(m.row,m.factor,{...aq,target:125000,level:aq.lvl});
  const result=rankMarkets(m.rows,D.areaById,{mode:"remote",target:b.working,pct:b.pct,factor:m.factor,minEmployment:100});
  const s=buildSnapshot({model:m,params:aq,budget:b,marketResult:result,mode:"remote",minEmployment:100,radius:60,sourceYear:D.meta.year,basis:basisLine(m)});
  assert.equal(matchingStrategy(aq,basisLine(m)),null);
  assert.ok(stageStrategy(aq,{...s,jobDescription:"TOP SECRET CLIENT TEXT"}));
  const section=matchingStrategy(aq,basisLine(m));
  assert.ok(section);assert.match(section.overview,/Comparison base salary: \$125,000/);
  assert.doesNotMatch(JSON.stringify(section),/TOP SECRET/);
  assert.equal(matchingStrategy({...aq,lo:120000},basisLine(m)),null);
  assert.equal(matchingStrategy({...aq,area:"99"},basisLine(m)),null);
  assert.equal(matchingStrategy({...aq,lvl:"lead"},basisLine(m)),null);
  assert.equal(matchingStrategy(aq,"different vintage"),null);
  assert.ok(matchingStrategy({...aq,lo:aq.hi,hi:aq.lo},basisLine(m)));
  const brief=buildBrief(m,{lo:aq.lo,hi:aq.hi,work:"Not specified",reloc:"Not specified",strategy:section});
  assert.equal(brief.strategy.rows.length,3);
  globalThis.window={jspdf:createRequire(import.meta.url)("../vendor/jspdf.umd.min.js")};
  for(const pdf of [briefPdf(brief),packPdf([brief])]){
    const bytes=Buffer.from(pdf.output("arraybuffer"));
    assert.equal(bytes.subarray(0,5).toString(),"%PDF-");
    assert.ok(bytes.includes(Buffer.from("Sourcing strategy")));
  }
  clearStrategyHandoff();assert.equal(matchingStrategy(aq,basisLine(m)),null);
});
test("national wage fallback retains requested hiring market and distinct report identity",async()=>{
  const data=await pay("17-2011");
  const missing=D.areas.find(a=>a.id!=="99"&&!data.has(a.id));
  assert.ok(missing);
  const p=normalizeParams({...aq,area:missing.id});
  const mod=await model(p);assert.ok(mod.fallback);
  const b=buildBrief(mod,{lo:aq.lo,hi:aq.hi,work:"On-site",reloc:"Not specified",comp:{rows:[{employer:"Example employer",filings:1,median:100000,title:"Engineer"}],national:false,scopeName:missing.short,period:D.meta.lca_period}});
  assert.match(b.loc,/national wage benchmark/);
  assert.ok(b.loc.includes(missing.short));
  assert.ok(b.key.endsWith("|"+missing.id));
  assert.ok(b.competitors.note.includes("in "+missing.short));
});
