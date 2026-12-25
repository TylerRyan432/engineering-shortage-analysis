// Optional real browser review. Start the local preview first. Requires Playwright + Chromium.
// Never uses the live site unless BASE_URL is explicitly set.
import assert from "node:assert/strict";
import { chromium } from "playwright";
const base=process.env.BASE_URL||"http://127.0.0.1:8000/";
const url=new URL("#/workspace?occ=17-2011&area=31080&lvl=intermediate&basis=published",base).href;
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:["--no-sandbox"]});
try{
  for(const viewport of [{width:1280,height:900},{width:390,height:844}]){
    const page=await browser.newPage({viewport,acceptDownloads:true});
    const errors=[];page.on("pageerror",e=>errors.push(e.message));page.on("dialog",d=>d.accept());
    const button=name=>page.getByRole("button",{name,exact:true});
    const field=label=>page.getByLabel(label,{exact:false}).first();
    async function fill(label,value){const el=field(label);await el.fill(String(value));await el.press("Tab");}
    await page.goto(url);
    await button("Create first project").click();
    await fill("Project label","Private test project");
    await fill("Expected annual hiring target",125000);
    await field("Engagement type").selectOption("Direct hire");
    await field("Work arrangement").selectOption("On-site");
    await button("Recruiting funnel").click();
    const stages=["Unique prospects contacted","Unique prospects who replied","Screened","Submitted to client","Interviewed","Offered","Accepted","Started"];
    for(const [i,stage] of stages.entries()){const el=page.getByLabel(stage,{exact:true});await el.fill(String([100,30,20,15,8,4,3,2][i]));await el.press("Tab");}
    await field("Closed cohort").check();
    await field("I confirm unique prospects").check();
    await button("Save new cohort").click();
    await page.getByText("Cohort saved with frozen market assumptions.",{exact:true}).waitFor();
    await button("Historical calibration").click();
    await page.getByText("Eligible closed cohorts",{exact:true}).waitFor();
    await button("Total rewards").click();
    await fill("Annual base salary",120000);
    await page.getByText("$120,000",{exact:true}).first().waitFor();
    await button("Contract economics").click();
    await button("Use entered project salary").click();
    await fill("Direct-hire recurring employer load",20);
    await fill("One-time placement fee",25);
    await fill("Contract hourly pay rate",50);
    await fill("Contract hourly bill rate",80);
    await fill("Contract employer load",20);
    await page.getByText("$181,250",{exact:true}).first().waitFor();
    await button("Employer pipeline").click();
    await fill("Add company manually","Example engineering company");
    await button("Save account").click();
    await page.getByRole("heading",{name:"Research account: Example engineering company"}).waitFor();
    assert.equal(await page.evaluate(()=>localStorage.getItem("emi.consultant-workspace.v1")),null);
    // Open the storage panel only if it is collapsed (its default differs by mode).
    if(!(await page.getByText("Privacy, local saving and backup",{exact:true}).evaluate(s=>s.parentNode.open)))await page.getByText("Privacy, local saving and backup",{exact:true}).click();
    await button("Enable on-device saving").click();
    await page.reload();
    await page.getByText("Private test project",{exact:true}).first().waitFor();
    await page.getByText("Privacy, local saving and backup",{exact:true}).click();
    const download=page.waitForEvent("download");
    await button("Export workspace backup (JSON)").click();
    assert.equal((await download).suggestedFilename(),"consultant-workspace-backup.json");
    await button("Turn off saving and remove browser copy").click();
    assert.equal(await page.evaluate(()=>localStorage.getItem("emi.consultant-workspace.v1")),null);
    assert.doesNotMatch(page.url(),/Private.test.project|125000|Example.engineering/);
    assert.deepEqual(errors,[]);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),"Page overflows viewport");
    await page.close();
  }
  console.log("Workspace browser smoke passed on desktop and mobile.");
}finally{await browser.close();}
