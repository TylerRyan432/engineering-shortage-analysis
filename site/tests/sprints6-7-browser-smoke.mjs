// Real browser acceptance (optional, requires a working Playwright Chromium).
// Start the local site preview, then run this script at desktop/tablet/mobile widths.
import assert from "node:assert/strict";
import {createRequire} from "node:module";
const {chromium}=createRequire(import.meta.url)("playwright");
const base=process.env.BASE_URL||"http://127.0.0.1:8000/";
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:["--no-sandbox"]});
try{
  for(const viewport of [{width:1280,height:900},{width:768,height:1024},{width:390,height:844}]){
    const page=await browser.newPage({viewport,acceptDownloads:true});const errors=[];
    page.on("pageerror",e=>errors.push(e.message));page.on("dialog",d=>d.accept());
    const b=name=>page.getByRole("button",{name,exact:true}),f=name=>page.getByLabel(name,{exact:true}).first();
    const visible=async text=>page.getByText(text,{exact:false}).filter({visible:true}).first().waitFor({timeout:10000});
    const fill=async(name,value)=>{const el=f(name);await el.fill(String(value));await el.press("Tab");};
    const select=async(name,value)=>f(name).selectOption(value);
    const download=async(name,file)=>{const event=page.waitForEvent("download");await b(name).click();assert.equal((await event).suggestedFilename(),file);};
    const noOverflow=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),"Viewport overflow at "+viewport.width);
    await page.goto(new URL("#/search?occ=17-2011&area=31080&lvl=intermediate&basis=published",base).href);
    await b("Create first project").click();await fill("Project label (use a neutral reference)","PRIVATE_PROJECT");
    await fill("Proposed annual base from ($)",105000);await fill("Proposed annual base to ($)",140000);await fill("Expected annual hiring target ($)",137999);
    await select("Engagement type","Direct hire");await select("Work arrangement","On-site");
    await b("Open search portfolio").click();await visible("Open client decisions");await b("Open action register").click();
    await select("Register type","Client decision");await fill("Internal action title","PRIVATE_ACTION");await fill("Agreed due date (optional)","2025-01-01");await fill("Internal working note","PRIVATE_NOTE");await fill("Separate client-approved wording (optional)","Approved action");
    await b("Add register item").click();await visible("Register item saved");await visible("Overdue");await download("Download action calendar reminders","search-actions.ics");await noOverflow();
    await b("Milestones").click();await fill("Internal action title","Sample milestone");await fill("Agreed due date (optional)","2025-01-10");await select("Register status","Completed");await fill("Actual completion date","2025-01-12");await b("Add register item").click();await visible("2 days late");
    await b("Client meeting brief").click();const preview=page.locator(".ws-client-preview");assert.doesNotMatch(await preview.textContent(),/PRIVATE|Approved action|137,999/);
    await f("Include separately client-approved register items").check();assert.match(await preview.textContent(),/Approved action/);await download("Download meeting brief PDF","search-meeting-brief.pdf");await noOverflow();
    await b("Recruiting funnel").click();
    await fill("First outreach window starts","2025-01-01");await fill("First outreach window ends","2025-01-07");
    for(const [i,key] of ["Unique prospects contacted","Unique prospects who replied","Screened","Submitted to client","Interviewed","Offered","Accepted","Started"].entries())await fill(key,[100,30,20,15,8,4,3,2][i]);
    await page.getByLabel("Closed cohort",{exact:false}).check();await page.getByLabel("I confirm unique prospects",{exact:false}).check();
    await b("Save new cohort").click();await visible("Cohort saved with frozen market assumptions");
    await b("Sourcing channels").click();await visible("Exact-context eligible cohorts");await select("Channel for 2025-01-01","Referral");await visible("Attribution saved");await visible("Limited observations");
    await f("Find project tool").fill("salary sensitivity");assert.equal(await b("Historical calibration").count(),0);await b("Salary sensitivity").click();
    await visible("Senior shortfall");await fill("Test annual salary ceiling ($)",120000);await fill("Illustrative salary increment ($)",10000);await preview.getByText("$140,000 ceiling",{exact:true}).waitFor();await download("Download salary comparison PDF","salary-sensitivity.pdf");await noOverflow();
    await b("Sourcing market shortlist").click();await select("Alternate sourcing market","99");await b("Add sourcing market").click();await visible("Comparison market saved");await visible("Source and limitations");await download("Download sourcing comparison HTML","sourcing-market-shortlist.html");
    await b("Vacancy cost scenario").click();
    for(const [label,value] of [["Openings affected",2],["Current annual base per opening ($)",100000],["Alternate annual base per opening ($)",110000],["Hypothetical working days avoided",30],["Estimated net vacancy cost per opening / working day ($)",500],["Comparison horizon (months)",12],["Incremental employer cost above base (%)",20],["Additional one-time cost per opening ($)",1000]])await fill(label,value);
    await visible("$26,000");await b("Save vacancy scenario").click();await visible("Scenario assumptions saved");await noOverflow();
    await b("Benchmark archive").click();await visible("Published median");await b("Capture current benchmark").click();await visible("Benchmark basis and values captured");await download("Export benchmark evidence (CSV)","wage-benchmark-captures.csv");
    await b("Open client decision pack").click();
    await f("Market executive assessment (includes proposed pay range)").check();await f("Selected sourcing markets (includes proposed ceiling)").check();await f("Saved hypothetical vacancy cost scenario").check();
    await b("Build decision pack preview").click();await visible("Preview prepared");assert.doesNotMatch(await preview.textContent(),/PRIVATE|137,999/);assert.match(await preview.textContent(),/26,000/);
    await download("Download decision pack PDF","client-search-decision-pack.pdf");await download("Download decision pack HTML","client-search-decision-pack.html");
    await b("Archive reviewed packet").click();await visible("Reviewed packet archived");await b("View archived packet").click();await visible("Archived copy loaded");await noOverflow();
    await page.locator("[data-mode-nav=business]").click();await b("Employer pipeline").click();await fill("Add company manually","Example employer");await b("Save account").click();await fill("Follow-up due","2025-01-01");await b("Open business agenda").click();await visible("Example employer");await visible("Overdue");await download("Download business agenda reminders","business-agenda.ics");assert.equal(await b("Action register").count(),0);
    await page.locator("[data-mode-nav=search]").click();await page.locator(".mode-tools").getByRole("link",{name:"All project tools",exact:true}).click();
    await b("Employer pipeline").waitFor();await b("Search portfolio").waitFor();await b("Client decision pack").waitFor();assert.doesNotMatch(page.url(),/PRIVATE|137999|lo=|hi=/);
    assert.deepEqual(errors,[]);console.log("Sprint 6/7 browser passed:",viewport.width+"px");await page.close();
  }
}finally{await browser.close();}
