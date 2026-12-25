// Actual browser acceptance: run against the local static preview before publishing.
import assert from "node:assert/strict";
import {createRequire} from "node:module";
const {chromium}=createRequire(import.meta.url)("playwright");
const base=process.env.BASE_URL||"http://127.0.0.1:8000/";
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:["--no-sandbox"]});
try{
  for(const viewport of [{width:1280,height:900},{width:768,height:1024},{width:390,height:844}]){
    const page=await browser.newPage({viewport,acceptDownloads:true});
    const errors=[];page.on("pageerror",e=>errors.push(e.message));
    page.on("dialog",d=>d.accept());
    const b=name=>page.getByRole("button",{name,exact:true}),f=name=>page.getByLabel(name,{exact:true}).first();
    const heading=name=>page.getByRole("heading",{name,exact:true}).first();
    const checkOverflow=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"Page overflow at "+viewport.width);
    const fill=async(name,value)=>{let e=f(name);await e.fill(value);await e.press("Tab");};
    await page.goto(base);
    await heading("Plan engineering searches with market evidence.").waitFor();
    await f("Job title").fill("Civil engineers");await page.getByRole("option",{name:"Civil engineers",exact:true}).click();
    await f("Location").fill("Los Angeles");await page.getByRole("option",{name:/Los Angeles/}).first().click();
    await page.getByRole("link",{name:"Open Market Intelligence",exact:true}).click();
    await heading("Market Intelligence").waitFor();
    assert.match(page.url(),/occ=17-2051/);assert.match(page.url(),/area=31080/);
    await checkOverflow();
    await page.locator("[data-mode-nav=search]").click();
    await heading("Search Management").waitFor();await b("Create first project").click();
    await fill("Project label (use a neutral reference)","PRIVATE_PROJECT");
    await fill("Expected annual hiring target ($)","137999");
    await f("Tool group").selectOption("Client deliverables");
    assert.equal(await b("Historical calibration").count(),0);
    await f("Find project tool").fill("meeting");
    assert.equal(await b("Client decision pack").count(),0);
    await b("Client meeting brief").click();
    await b("Present meeting brief").click();const dialog=page.getByRole("dialog",{name:"Client presentation"});
    await dialog.waitFor();
    assert.doesNotMatch(await dialog.textContent(),/PRIVATE_PROJECT|137,999/);
    assert.match(await dialog.textContent(),/Source and limitations/);
    assert.equal(await dialog.evaluate(e=>e.matches(":modal")),true);
    assert.equal(await page.evaluate(()=>document.activeElement.closest("dialog")!==null),true);
    const bounds=await dialog.boundingBox();assert.ok(bounds.width>=viewport.width-2&&bounds.height>=viewport.height-2,"Presentation must cover the viewport");
    // Escape closes the dialog and restores the trigger's focus.
    await page.keyboard.press("Escape");await dialog.waitFor({state:"detached"});
    assert.equal(await b("Present meeting brief").evaluate(e=>e===document.activeElement),true);
    await b("Present meeting brief").click();await dialog.waitFor();
    await dialog.getByRole("button",{name:"Exit presentation",exact:true}).click();await dialog.waitFor({state:"detached"});
    await b("Action register").click();
    await fill("Internal action title","PRIVATE_ACTION");await fill("Agreed due date (optional)","2025-01-01");await b("Add register item").click();
    await b("Open search portfolio").click();await heading("Today’s priorities").waitFor();
    assert.match(await page.locator(".ws-focus").textContent(),/PRIVATE_ACTION/);
    await checkOverflow();
    await page.locator("[data-mode-nav=business]").click();await heading("Business Development").waitFor();
    await heading("Combined business development agenda").waitFor();
    assert.equal(await b("Client intake").count(),0);
    await page.locator("[data-mode-nav=search]").click();await heading("Today’s priorities").waitFor();
    await page.locator(".mode-tools").getByRole("link",{name:"All project tools",exact:true}).click();
    await heading("Consultant workspace").waitFor();assert.equal(await b("Employer pipeline").count(),1);
    assert.equal(await b("Historical calibration").count(),1);
    assert.doesNotMatch(page.url(),/PRIVATE|137999|lo=|hi=/);
    await checkOverflow();assert.deepEqual(errors,[]);await page.close();
    console.log("Sprint 8 browser passed:",viewport.width+"px");
  }
}finally{await browser.close();}
