// Optional real browser review. Requires Playwright, Chromium and the local Python preview.
import assert from "node:assert/strict";
import {chromium} from "playwright";
const base=process.env.BASE_URL||"http://127.0.0.1:8000/";
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:["--no-sandbox"]});
try{
  for(const viewport of [{width:1280,height:900},{width:390,height:844}]){
    const page=await browser.newPage({viewport,acceptDownloads:true});
    const errors=[];page.on("pageerror",e=>errors.push(e.message));page.on("dialog",d=>d.accept());
    const btn=name=>page.getByRole("button",{name,exact:true});
    async function fill(name,value){const e=page.getByLabel(name,{exact:false}).first();await e.fill(String(value));await e.press("Tab");}
    await page.goto(new URL("#/workspace?occ=17-2011&area=31080&basis=published&lvl=intermediate",base).href);
    await btn("Create first project").click();
    await fill("Project label","PRIVATE test project");
    await fill("Proposed annual base from",105000);await fill("Proposed annual base to",140000);
    await fill("Expected annual hiring target",137999);
    await page.getByLabel("Engagement type").selectOption("Direct hire");
    await page.getByLabel("Work arrangement").selectOption("On-site");
    await btn("Open executive brief").click();
    await page.getByText("Benchmark and limitations",{exact:true}).waitFor();
    await fill("Report brand / organization","Example approved brand");await fill("Prepared for","Example customer");
    await page.getByText("Prepared for Example customer",{exact:true}).waitFor();
    const preview=page.locator(".ws-client-preview");assert.doesNotMatch(await preview.textContent(),/PRIVATE test project|137,999/);
    const pdf=page.waitForEvent("download");await btn("Download project brief (PDF)").click();assert.equal((await pdf).suggestedFilename(),"project-market-brief.pdf");
    const html=page.waitForEvent("download");await btn("Download print-ready HTML").click();assert.equal((await html).suggestedFilename(),"project-market-brief.html");
    await btn("Recruiting funnel").click();
    for(const [start,end] of [["2025-01-01","2025-01-31"],["2025-02-01","2025-02-28"]]){
      await fill("First outreach window starts",start);await fill("First outreach window ends",end);
      const stages=["Unique prospects contacted","Unique prospects who replied","Screened","Submitted to client","Interviewed","Offered","Accepted","Started"];
      for(const [i,stage] of stages.entries()){const e=page.getByLabel(stage,{exact:true});await e.fill(String([100,30,20,15,8,4,3,2][i]));await e.press("Tab");}
      await page.getByLabel("Closed cohort",{exact:false}).check();await page.getByLabel("I confirm unique prospects",{exact:false}).check();await btn("Save new cohort").click();
      await page.getByText("Cohort saved with frozen market assumptions.",{exact:true}).waitFor();
    }
    await btn("Performance & goals").click();await page.getByText("Recruiting activity target",{exact:true}).waitFor();
    await fill("Desired future outcomes",4);await page.getByText("Illustrative unique contacts",{exact:true}).waitFor();
    await btn("Employer pipeline").click();await fill("Add company manually","Example company");await btn("Save account").click();await fill("Follow-up due","2025-01-01");
    await btn("Review follow-up queue").click();await page.getByText("Example company",{exact:true}).first().waitFor();
    const ics=page.waitForEvent("download");await btn("Download calendar reminders (.ics)").click();assert.equal((await ics).suggestedFilename(),"engineering-follow-ups.ics");
    await page.getByText("Encrypted backup and optional cross-device sync",{exact:true}).click();
    await fill("Vault passphrase","a strong fictitious test passphrase");await btn("Save encrypted snapshot on this device").click();
    await page.getByText("Encrypted snapshot saved.",{exact:false}).waitFor();
    const stored=await page.evaluate(()=>localStorage.getItem("emi.consultant-workspace.encrypted.v1"));
    assert.ok(stored);assert.doesNotMatch(stored,/PRIVATE|137999|Example company/);
    await page.reload();await page.getByText("Create your first search project",{exact:true}).first().waitFor();
    await page.getByText("Encrypted backup and optional cross-device sync",{exact:true}).click();
    await fill("Vault passphrase","a strong fictitious test passphrase");await btn("Unlock saved encrypted snapshot").click();
    await page.getByText("Encrypted workspace restored into tab memory.",{exact:false}).waitFor();
    assert.doesNotMatch(page.url(),/PRIVATE|137999|Example.company/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),"Workspace overflows viewport");
    await page.goto(new URL("#/about",base).href);await page.getByText("Bundled audit: passed", {exact:false}).waitFor();
    await btn("Verify installed data checksums").click();await page.getByText("bundled data files match the audit",{exact:false}).waitFor({timeout:30000});
    assert.deepEqual(errors,[]);await page.close();
  }
  console.log("Sprint 4 browser acceptance passed at desktop and mobile widths.");
}finally{await browser.close();}
