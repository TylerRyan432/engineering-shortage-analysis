// Published snapshot quality and review status; not a live external data feed.
import {D} from "./data.js";
import {h,table} from "./ui.js";
const MONTHS=["January","February","March","April","May","June","July","August","September","October","November","December"];
const safePaths=/^(?:meta\.json|areas\.json|industries\.json|(?:pay|employers)\/\d{2}-\d{4}\.json)$/;
export function freshness(meta,now=new Date()){
  const age=(y,m)=>Number.isInteger(y)&&m>=1&&m<=12?(now.getFullYear()-y)*12+now.getMonth()+1-m:null;
  const e=String(meta.eci?.period||"").match(/^([A-Za-z]+) (\d{4})$/);
  const q=String(meta.lca_period||"").match(/FY(\d{4})/);
  const row=(source,vintage,months,max)=>({source,vintage,months,max,status:months==null?"Unknown period":months<0?"Future-dated: review":months>max?"Review source":"Within review interval"});
  return [
    row("OEWS pay","May "+meta.year,age(meta.year,5),18),
    row("ECI wage growth",meta.eci?.period||"Unavailable",e?age(Number(e[2]),MONTHS.indexOf(e[1])+1):null,6),
    row("DOL LCA",meta.lca_period||"Unavailable",q?age(Number(q[1]),9):null,16),
    row("BEA price parities",String(meta.rpp_year||"Unavailable"),age(meta.rpp_year,12),30)
  ];
}
export function manifestMatches(meta,m){
  return m?.schema===1&&["passed","passed_with_warnings","failed"].includes(m.status)&&m.vintages?.oews_year===meta.year&&m.vintages?.eci_period===(meta.eci?.period??null)&&m.vintages?.lca_period===meta.lca_period&&m.vintages?.rpp_year===meta.rpp_year;
}
export async function verifyBundledFiles(manifest,{fetcher=fetch,onProgress=()=>{}}={}){
  if(!globalThis.crypto?.subtle)throw new Error("Checksum verification requires HTTPS or localhost.");
  const files=Object.entries(manifest?.files||{});
  if(files.length<3||files.length>200||!["meta.json","areas.json","industries.json"].every(k=>Object.hasOwn(manifest.files,k)))throw new Error("Invalid or incomplete integrity manifest.");
  const problems=[];
  for(const [path,proof] of files){
    if(!safePaths.test(path)||!Number.isSafeInteger(proof?.bytes)||proof.bytes<1||proof.bytes>20_000_000||!(/^[a-f0-9]{64}$/).test(proof.sha256))throw new Error("Invalid integrity manifest file.");
  }
  // Sequential fetch prevents a burst of large concurrent downloads.
  for(const [i,[path,proof]] of files.entries()){
    try{
      const res=await fetcher("data/"+path,{cache:"no-store"});if(!res.ok)throw new Error("HTTP "+res.status);
      const bytes=await res.arrayBuffer();
      if(bytes.byteLength!==proof.bytes)throw new Error("Size differs");
      const hash=[...new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256",bytes))].map(x=>x.toString(16).padStart(2,"0")).join("");
      if(hash!==proof.sha256)throw new Error("Checksum differs");
    }catch(e){problems.push(path+": "+e.message);}
    onProgress(i+1,files.length);
  }
  return {files:files.length,problems};
}
export function qualityPanel(){
  const status=h("div",{class:"note","aria-live":"polite"},"Loading published validation manifest…"),
    content=h("div"),verify=h("div");
  const root=h("div",{class:"card"},h("h3",{},"Data quality & release monitoring"),
    h("p",{class:"note"},"Check the vintage, coverage and installed snapshot integrity. These are automated structural checks, not independent validation of the original federal survey or today's candidate market."),
    table(["Source","Installed vintage","Age / review interval","Status"],freshness(D.meta).map(x=>[x.source,x.vintage,x.months==null?"Unknown":x.months+" / "+x.max+" months",x.status])),
    h("p",{class:"note"},"Review intervals are conservative internal check thresholds, not official release deadlines. A source can be within the interval and still have a newer release. Scheduled updates stage federal files for human review; GitHub Pages deployment remains a separate action."),status,content,verify);
  (async()=>{
    try{
      const res=await fetch("data/quality.json",{cache:"no-store"});if(!res.ok)throw new Error("No installed audit manifest.");
      const m=await res.json();if(!root.isConnected)return;
      if(!manifestMatches(D.meta,m)){status.textContent="Audit manifest does not match the installed source vintages. Re-run the validator before relying on it.";return;}
      status.textContent="Bundled audit: "+m.status.replaceAll("_"," ")+" · validated "+new Date(m.validated_at).toLocaleString()+".";
      const c=m.coverage||{};
      content.replaceChildren(table(["Coverage check","Rows / count"],[["Supported occupations",c.occupations],["Reported pay rows",c.pay_rows],["Complete wage percentiles",c.full_percentile_rows],["National industry rows",c.industry_rows],["Employer aggregate records",c.employer_rows],["Metro RPP available",c.rpp_metros+" of "+(c.areas-1)]].map(([k,v])=>[k,String(v??"Unavailable")])),
        h("ul",{class:"list-clean"},[...(m.errors||[]),...(m.warnings||[])].map(x=>h("li",{},String(x)))),h("p",{class:"note"},m.refresh?"This snapshot was staged by the refresh script. Publication and review status are not independently verified.":"This manifest audits the bundled files. No online refresh has been run for this snapshot."));
      const button=h("button",{type:"button",class:"btn ghost",onclick:async()=>{
        button.disabled=true;
        try{
          const r=await verifyBundledFiles(m,{onProgress:(i,n)=>{status.textContent="Checking bundled file "+i+" of "+n+"…";}});
          status.textContent=r.problems.length?"Integrity check found "+r.problems.length+" issue(s).":"All "+r.files+" bundled data files match the audit's sizes and hashes.";
          verify.replaceChildren(button,...(r.problems.length?[h("ul",{},r.problems.map(x=>h("li",{},x)))]:[]));
        }catch(e){status.textContent=e.message;}finally{button.disabled=false;}
      }},"Verify installed data checksums");
      verify.append(button,h("p",{class:"note"},"Downloads the installed public JSON files from this site's own origin; no client data is transmitted. Hashes check consistency against the bundled manifest, not authenticity of an unsigned manifest."));
    }catch(e){if(root.isConnected)status.textContent="Quality manifest unavailable: "+e.message;}
  })();
  return root;
}
