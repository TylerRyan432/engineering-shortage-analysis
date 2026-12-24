// Actual desktop/mobile interaction test against a local HTTP preview.
// Run with Playwright installed and BASE_URL pointing at the site directory.
import assert from "node:assert/strict";
import {createRequire} from "node:module";
const {chromium}=createRequire(import.meta.url)("playwright");
const base=process.env.BASE_URL||"http://127.0.0.1:8000/";
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:["--no-sandbox"]});
try{
  for(const viewport of [{width:1280,height:900},{width:390,height:844}]){
    const page=await browser.newPage({viewport,acceptDownloads:true});
    const errors=[];page.on("pageerror",e=>errors.push(e.message));page.on("dialog",d=>d.accept());
    const b=name=>page.getByRole("button",{name,exact:true});
    const field=(name)=>page.getByLabel(name,{exact:true}).first();
    const visible=async text=>page.getByText(text,{exact:false}).first().waitFor({timeout:10000});
    async function fill(name,value){const e=field(name);await e.fill(String(value));await e.press("Tab");}
    async function sel(name,value){await field(name).selectOption(value);}
    async function download(name,filename){const d=page.waitForEvent("download");await b(name).click();assert.equal((await d).suggestedFilename(),filename);}
    async function noOverflow(){assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),"Page overflows viewport: "+page.url());}
    await page.goto(new URL("#/market?occ=17-2011&area=31080&basis=published&lvl=intermediate",base).href);
    await page.getByRole("heading",{name:"Market Intelligence",exact:true}).waitFor();
    assert.equal(await page.locator("[data-mode-nav=market]").getAttribute("aria-current"),"page");
    for(const name of ["Price a role","Check an offer","Compare locations","Client report"])assert.ok(await page.locator(".mode-tools").getByRole("link",{name,exact:true}).isVisible());
    await noOverflow();
    await page.locator("[data-mode-nav=search]").click();
    await b("Create first project").click();
    await fill("Project label (use a neutral reference)","PRIVATE_PROJECT");
    await fill("Proposed annual base from ($)",105000);await fill("Proposed annual base to ($)",140000);
    await fill("Expected annual hiring target ($)",137999);
    await sel("Engagement type","Direct hire");await sel("Work arrangement","On-site");
    await fill("Essential day-one capabilities / qualifications","PRIVATE_INTAKE");
    assert.equal(await b("Employer pipeline").count(),0);
    await b("Search feasibility").click();await visible("Open review items");
    await noOverflow();
    await b("Open trade-off simulator").click();await visible("Change in shortfall");
    await sel("Alternate hiring market","99");await sel("Alternate experience scope","senior");
    await fill("Alternate annual base from ($)",120000);await fill("Alternate annual base to ($)",160000);
    await visible("Negative = smaller modeled wage gap");
    await page.getByLabel("Consider job-related transferable skills from adjacent industries").check();
    await b("Save alternative as new project").click();await visible("Saved \"PRIVATE_PROJECT (alternate)\" as a new project");
    assert.equal(await field("Expected annual hiring target ($)").inputValue(),"");
    const original=await field("Current project").locator("option").first().getAttribute("value");
    await sel("Current project",original);
    assert.equal(await field("Expected annual hiring target ($)").inputValue(),"137999");
    await b("Recruiting funnel").click();
    await fill("First outreach window starts","2025-01-01");await fill("First outreach window ends","2025-01-07");
    const stages=["Unique prospects contacted","Unique prospects who replied","Screened","Submitted to client","Interviewed","Offered","Accepted","Started"];
    for(const [i,stage] of stages.entries())await fill(stage,[100,30,20,15,8,4,3,2][i]);
    await page.getByLabel("Closed cohort",{exact:false}).check();await page.getByLabel("I confirm unique prospects",{exact:false}).check();
    await b("Save new cohort").click();await visible("Cohort saved with frozen market assumptions");
    await b("Weekly client report").click();
    await fill("Reporting window start","2025-01-01");await fill("Reporting window end","2025-01-07");
    await fill("Client-approved progress note","Approved update");
    await b("Save weekly snapshot").click();await visible("Saved as-of snapshot");
    const preview=page.locator(".ws-client-preview");
    assert.match(await preview.textContent(),/Approved update/);assert.doesNotMatch(await preview.textContent(),/PRIVATE_PROJECT|PRIVATE_INTAKE|137,999/);assert.match(await preview.textContent(),/100 \(across 1 cohorts\)/);
    await download("Download weekly update PDF","weekly-search-update.pdf");
    await download("Download weekly update HTML","weekly-search-update.html");await noOverflow();
    await b("Search bottlenecks").click();await visible("Eligible project cohorts");await visible("Limited comparison");await noOverflow();
    await b("Offer intelligence").click();await sel("Offer decision status","Declined");
    await fill("Actual offered pay ($, optional)",120000);await fill("Stated expected pay ($, optional)",140000);await sel("Voluntarily disclosed decline reason","Compensation");
    await b("Record offer observation").click();await visible("Offer observation saved");
    await visible("Median stated offer gap");await visible("Compensation");await noOverflow();
    await b("Edit offer").click();await sel("Offer decision status","Accepted");await b("Save offer correction").click();await visible("Offer observation saved");
    await b("Candidate shortlist").click();await fill("New job-related criterion","CAD experience");await b("Add job-related criterion").click();await b("Add anonymous candidate").click();
    await fill("Job-related evidence — CAD experience","APPROVED_EVIDENCE");await sel("Finding — CAD experience","Confirmed");
    assert.doesNotMatch(await preview.textContent(),/APPROVED_EVIDENCE/);
    await page.getByLabel("Mark this specific evidence note as approved for client sharing").check();
    await page.getByLabel("Include individually approved evidence notes in this preview and report").check();assert.match(await preview.textContent(),/APPROVED_EVIDENCE/);
    await download("Download shortlist PDF","anonymous-candidate-comparison.pdf");await download("Download shortlist HTML","anonymous-candidate-comparison.html");
    await fill("Job-related evidence — CAD experience","NEW_PRIVATE_EVIDENCE");assert.doesNotMatch(await preview.textContent(),/NEW_PRIVATE_EVIDENCE|APPROVED_EVIDENCE/);
    await page.locator("[data-mode-nav=business]").click();await b("Employer pipeline").click();
    assert.equal(await b("Client intake").count(),0);
    await fill("Add company manually","Example employer");await b("Save account").click();await b("Opportunity intelligence").click();
    await fill("Event headline / description","Sample facility announcement");await fill("Authorized source name / document","Example public report");await fill("Public source URL (optional, no query or credentials)","https://example.com/report");
    await fill("Evidence summary (internal, no personal information)","Sample evidence summary");await page.getByLabel("I reviewed the named authorized source and documented evidence (not verified by this site).").check();
    await sel("Research stage","Reviewed source");await fill("Follow-up date (optional)","2025-01-01");await b("Record research signal").click();await visible("Signal saved as research evidence");await visible("Sample facility announcement");await visible("Overdue");
    await noOverflow();await fill("Search employer, event, source","no match");await visible("No matching business events");await fill("Search employer, event, source","");
    await download("Export opportunity watchlist (internal CSV)","opportunity-research-watchlist.csv");
    await page.locator("[data-mode-nav=search]").click();await page.locator(".mode-tools").getByRole("link",{name:"All project tools",exact:true}).click();
    await b("Employer pipeline").waitFor();await b("Historical calibration").waitFor();await b("Contract economics").waitFor();await b("Weekly client report").waitFor();
    await b("Candidate shortlist").click();await visible("Candidate 01");assert.doesNotMatch(await preview.textContent(),/NEW_PRIVATE_EVIDENCE/);
    await noOverflow();assert.doesNotMatch(page.url(),/PRIVATE_|137999|lo=|hi=/);assert.deepEqual(errors,[]);
    console.log("Sprint 5 browser passed:",viewport.width+"px");
    await page.close();
  }
}finally{await browser.close();}
