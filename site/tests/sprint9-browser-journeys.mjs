// Synthetic cases using the actual website, not actual employer or candidate data.
// Run against a local HTTP preview with Playwright Chromium installed.
import assert from "node:assert/strict";
import {createRequire} from "node:module";
const {chromium}=createRequire(import.meta.url)("playwright");
const base=process.env.BASE_URL||"http://127.0.0.1:8000/";
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:["--no-sandbox"]});
try{
  for(const viewport of [{width:1280,height:900},{width:768,height:1024},{width:390,height:844}]){
    const page=await browser.newPage({viewport,acceptDownloads:true});
    const errors=[];page.on("pageerror",error=>errors.push(error.message));page.on("dialog",d=>d.accept());
    const b=name=>page.getByRole("button",{name,exact:true}),f=name=>page.getByLabel(name,{exact:true}).first();
    const visible=async text=>page.getByText(text,{exact:false}).first().waitFor({timeout:15000});
    const fill=async(name,value)=>{const c=f(name);await c.fill(String(value));await c.press("Tab");};
    const select=(name,value)=>f(name).selectOption(value);
    const check=(name)=>f(name).check();
    const noOverflow=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"Viewport overflow "+viewport.width);
    const start=async(occ,area,lo,hi,target,level)=>{
      await page.goto(new URL("#/price?occ="+occ+"&area="+area+"&lo="+lo+"&hi="+hi+"&lvl="+level+"&basis=published",base).href);
      await fill(/Expected hiring salary/,target);
      await visible("Assessment basis:");await page.locator(".results[aria-busy=false]").waitFor();
      await b("Start search project from benchmark").click();await visible("Benchmark saved as a new project");
      assert.match(page.url(),/#\/search/);assert.doesNotMatch(page.url(),/lo=|hi=|target=|112345|137999/);
      assert.equal(await f("Proposed annual base from ($)").inputValue(),String(lo));
      assert.equal(await f("Proposed annual base to ($)").inputValue(),String(hi));
      assert.equal(await f("Expected annual hiring target ($)").inputValue(),String(target));
      return f("Current project").inputValue();
    };
    const civil=await start("17-2051","40900",95000,115000,112345,"senior");
    await fill("Project label (use a neutral reference)","FIXTURE_PRIVATE_CIVIL");
    await select("Engagement type","Direct hire");await select("Work arrangement","Hybrid");await fill("Open positions",2);
    await fill("Essential day-one capabilities / qualifications","FIXTURE_PRIVATE_PE");
    await b("Review feasibility from intake").click();await visible("below the selected modeled reference");await noOverflow();
    await b("Review client intake").click();await b("Prepare client meeting from intake").click();await select("Meeting type","Kickoff");
    await b("Present meeting brief").click();const dialog=page.getByRole("dialog",{name:"Client presentation"});await dialog.waitFor();assert.doesNotMatch(await dialog.textContent(),/FIXTURE_PRIVATE|112,345/);await dialog.getByRole("button",{name:"Exit presentation"}).click();
    await b("Action register").click();await fill("Internal action title","FIXTURE_PRIVATE licensing decision");await fill("Agreed due date (optional)","2025-01-01");await b("Add register item").click();
    await b("Open search portfolio").click();await page.locator(".ws-focus-item").filter({hasText:"licensing decision"}).getByRole("button",{name:"View action register"}).click();assert.equal(await f("Internal action title").inputValue(),"FIXTURE_PRIVATE licensing decision");
    await select("Register status","Completed");await fill("Actual completion date","2025-01-03");await b("Save register changes").click();await b("Return to search portfolio").click();await visible("No dated open or waiting actions due today or overdue");
    // Hash-only navigation must preserve the tab's workspace. Using an explicitly different hash on the same origin.
    const aero=await start("17-2011","31080",105000,140000,137999,"intermediate");
    assert.notEqual(aero,civil);
    await fill("Project label (use a neutral reference)","FIXTURE_PRIVATE_AEROSPACE");
    await select("Engagement type","Direct hire");await select("Work arrangement","On-site");
    await b("Compare salary ceilings from intake").click();await visible("Senior shortfall");
    await fill("Test annual salary ceiling ($)",120000);await fill("Illustrative salary increment ($)",10000);await page.locator(".ws-client-preview").getByText("$140,000 ceiling",{exact:true}).waitFor();
    await b("Prepare decision pack with this comparison").click();assert.ok(await f("Salary ceiling comparison (includes tested pay assumptions)").isChecked());
    assert.equal(await f("Packet test annual ceiling ($)").inputValue(),"120000");
    await check("Market executive assessment (includes proposed pay range)");await b("Build decision pack preview").click();await visible("Preview prepared");
    const preview=page.locator(".ws-client-preview");assert.match(await preview.textContent(),/\$120,000 ceiling/);assert.doesNotMatch(await preview.textContent(),/FIXTURE_PRIVATE|137,999/);
    for(const [label,filename] of [["Download decision pack PDF","client-search-decision-pack.pdf"],["Download decision pack HTML","client-search-decision-pack.html"]]){const d=page.waitForEvent("download");await b(label).click();assert.equal((await d).suggestedFilename(),filename);}
    await b("Archive reviewed packet").click();await visible("Reviewed packet archived");await fill("Packet test annual ceiling ($)",150000);await b("Present decision pack").click();await visible("Prepare a report preview first");await b("View archived packet").click();assert.match(await preview.textContent(),/\$120,000 ceiling/);
    await b("Present decision pack").click();await dialog.waitFor();assert.doesNotMatch(await dialog.textContent(),/FIXTURE_PRIVATE|137,999/);await page.keyboard.press("Escape");await dialog.waitFor({state:"detached"});await noOverflow();

    await page.locator("[data-mode-nav=business]").click();await b("Employer pipeline").click();
    await fill("Add company manually","Fixture employer A (fictional)");await b("Save account").click();await fill("Follow-up due","2025-01-01");
    await fill("Add company manually","Fixture employer B (fictional)");await b("Save account").click();await fill("Follow-up due","2025-01-02");await fill("Next action","Verify fictional source");
    await b("Record research signal for this account").click();assert.match(await f("Saved employer account").locator("option:checked").textContent(),/employer B/);
    await fill("Event headline / description","Synthetic facility event");await fill("Authorized source name / document","FICTIONAL TEST SOURCE");await fill("Evidence summary (internal, no personal information)","Synthetic evidence, not a real event");await fill("Follow-up date (optional)","2025-01-03");await b("Record research signal").click();await visible("Signal saved as research evidence");
    await b("Return to business agenda").click();await select("Current project",civil);
    await page.getByRole("row").filter({hasText:"Fixture employer B"}).getByRole("button",{name:"Review account pipeline"}).click();assert.equal(await f("Current project").inputValue(),aero);await page.getByRole("heading",{name:"Research account: Fixture employer B (fictional)"}).waitFor();
    await b("Return to business agenda").click();await page.getByRole("row").filter({hasText:"Synthetic facility event"}).getByRole("button",{name:"Review opportunity watchlist"}).click();assert.equal(await f("Event headline / description").inputValue(),"Synthetic facility event");
    await fill("Next research action","Check date");await b("Save research signal").click();await b("Return to business agenda").click();await visible("Check date");
    assert.doesNotMatch(page.url(),/FIXTURE|Fixture|112345|137999|lo=|hi=|recordId=|accountId=|projectId=/);assert.equal(await page.evaluate(()=>localStorage.getItem("emi.consultant-workspace.v1")),null);
    await noOverflow();assert.deepEqual(errors,[]);await page.close();console.log("Sprint 9 consultant journeys passed at "+viewport.width+"px");
  }
}finally{await browser.close();}
