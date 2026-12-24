// Optional real-browser acceptance check. Start python3 site/preview.py --port 8000 --no-open;
// then install Playwright in your review workspace and its Chromium browser, and run this file.
// This script never touches the live GitHub Pages URL unless BASE_URL is explicitly set.
import assert from "node:assert/strict";
import { chromium } from "playwright";
const base=process.env.BASE_URL||"http://127.0.0.1:8000/";
const url=new URL("#/strategy?occ=17-2011&area=31080&lvl=intermediate&lo=105000&hi=140000&basis=published",base).href;
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:["--no-sandbox"]});
try {
  for (const viewport of [{width:1280,height:900},{width:390,height:844}]) {
    const page=await browser.newPage({viewport,acceptDownloads:true});
    const errors=[];page.on("pageerror",e=>errors.push(e.message));
    const settled=async()=>{await page.locator(".results[aria-busy=false]").waitFor();assert.equal(await page.getByText("Something went wrong loading this view",{exact:false}).count(),0);};
    await page.goto(url);await settled();
    await page.getByText("$122,500",{exact:true}).first().waitFor();
    await page.getByText("Optional: analyze a job description",{exact:true}).click();
    const doc=page.getByRole("textbox",{name:"Job description"});await doc.fill("Aerospace engineer\nRequired qualifications:\n5+ years of experience\nSolidWorks required");
    await page.getByRole("button",{name:"Analyze description"}).click();await settled();
    await page.getByText("Review suggested occupations",{exact:true}).waitFor();
    const target=page.getByRole("spinbutton",{name:/Expected hiring salary/});await target.fill("150000");await target.press("Tab");await settled();
    await page.getByText("The entered search target is outside the proposed pay band.",{exact:false}).waitFor();
    assert.doesNotMatch(page.url(),/150000|SolidWorks/);
    await page.getByRole("button",{name:"Save current scenario"}).click();await page.getByText("Scenario 1",{exact:true}).waitFor();
    await target.fill("125000");await target.press("Tab");await settled();
    const dl=page.waitForEvent("download");await page.getByRole("button",{name:"Export filtered markets (CSV)"}).click();assert.equal((await dl).suggestedFilename(),"sourcing-markets.csv");
    await page.getByRole("button",{name:"Open report with sourcing strategy"}).click();await page.waitForURL(/#\/report/);await settled();
    await page.getByText("Sourcing strategy included",{exact:true}).waitFor();
    const pdf=page.waitForEvent("download");await page.getByRole("button",{name:"Download this report (PDF)"}).click();assert.match((await pdf).suggestedFilename(),/\.pdf$/);
    assert.deepEqual(errors,[]);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),"Page overflows viewport");
    // Wide tables must be reachable by keyboard, and the current menu item visible on narrow screens.
    assert.equal(await page.locator(".table-wrap:not([tabindex='0'])").count(),0);
    await page.goto(new URL("#/about",url).href);await page.locator(".nav .active").waitFor();
    assert.ok(await page.locator(".nav .active").evaluate(el=>{const r=el.getBoundingClientRect();return r.left>=0&&r.right<=window.innerWidth+1;}),"Active menu item is off screen");
    await page.close();
  }
  console.log("Desktop and mobile browser smoke passed.");
} finally { await browser.close(); }
