// Client report formats share only the allowlisted assessment model, not project records.
import { assessmentText } from "./workspace_insights.js";
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export function reportHtml(a){
  const e=esc;
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>'+e(a.reportTitle||"Search market brief")+'</title><style>'+
  'body{font:15px/1.55 system-ui,sans-serif;max-width:850px;margin:32px auto;padding:0 22px;color:#142b45}header{border-bottom:3px solid #166c75;padding-bottom:15px}h1{font-size:30px;line-height:1.15;margin:8px 0}h2{font-size:20px;margin:25px 0 8px}p{margin:7px 0}small{color:#46576c}table{border-collapse:collapse;width:100%}td,th{text-align:left;padding:9px;border-bottom:1px solid #d6e0e7;vertical-align:top;overflow-wrap:anywhere}th{width:46%;color:#344e69}li{margin:6px 0}aside{background:#edf5f6;padding:14px;border-radius:5px}footer{font-size:12px;color:#46576c;border-top:1px solid #ccd6e0;margin-top:24px;padding-top:10px}@media print{body{margin:0;padding:0;font-size:11pt}header,aside,tr{break-inside:avoid}h2{break-after:avoid}li{break-inside:avoid}@page{margin:17mm}}</style></head><body>'+
  '<header><small>'+e(a.brand)+'</small><h1>'+e(a.reportTitle||"Search market brief")+'</h1><p><strong>'+e(a.title)+'</strong> · '+e(a.location)+'</p><p>'+e(a.asOf)+(a.preparedFor?' · Prepared for '+e(a.preparedFor):'')+(a.preparedBy?' · Prepared by '+e(a.preparedBy):'')+'</p></header>'+
  '<h2>'+e(a.sectionTitle||"Market assessment")+'</h2><aside><strong>'+e(a.headline)+'</strong><p>'+e(a.assessment)+'</p></aside><h2>'+e(a.tableTitle||"Benchmark & intake assumptions")+'</h2><table><tbody>'+
  a.rows.map(([k,v])=>'<tr><th scope="row">'+e(k)+'</th><td>'+e(v)+'</td></tr>').join("")+'</tbody></table><h2>'+e(a.decisionTitle||"Decisions to confirm")+'</h2>'+
  (a.decisions.length?'<ol>'+a.decisions.map(x=>'<li>'+e(x)+'</li>').join("")+'</ol>':'<p>Review assumptions with the hiring team.</p>')+
  '<footer><strong>Benchmark and limitations</strong><p>'+e(a.basis)+'</p><p>Source: '+e(a.source)+'</p><ul>'+a.notes.map(x=>'<li>'+e(x)+'</li>').join("")+'</ul></footer></body></html>';
}
const clean=t=>String(t??"").replace(/[–—]/g,"-").replace(/·/g," | ").replace(/[’‘]/g,"'").replace(/[“”]/g,'"').replace(/•/g,"-");
export function createProjectPdf(a,PDF=globalThis.window?.jspdf?.jsPDF){
  if(!PDF)throw new Error("PDF library unavailable. Use the print-ready HTML report.");
  const d=new PDF({unit:"mm",format:"letter"}),w=d.internal.pageSize.getWidth(),h=d.internal.pageSize.getHeight(),L=17,W=w-34;
  let y=17;
  const page=()=>{d.addPage();y=17;};
  const keep=n=>{if(y+n>h-18)page();};
  const para=(t,{size=11,bold=false,color=[29,50,72],gap=3}={})=>{
    d.setFont("helvetica",bold?"bold":"normal");d.setFontSize(size);d.setTextColor(...color);
    const lines=d.splitTextToSize(clean(t),W),lh=size*0.43;
    for(const line of lines){keep(lh);d.text(line,L,y+lh*.8);y+=lh;}y+=gap;
  };
  const heading=t=>{keep(16);para(t,{size:13,bold:true,color:[20,105,115],gap:2});};
  para(a.brand,{size:10,bold:true,color:[20,105,115]});para(a.reportTitle||"Search market brief",{size:21,bold:true,gap:3});
  para(a.title+" | "+a.location,{size:14,bold:true});para([a.asOf,a.preparedFor?"Prepared for "+a.preparedFor:"",a.preparedBy?"Prepared by "+a.preparedBy:""].filter(Boolean).join(" | "),{size:10,color:[67,87,109]});
  heading(a.sectionTitle||"Market assessment");para(a.headline,{bold:true,size:14});para(a.assessment);
  heading(a.tableTitle||"Benchmark and intake assumptions");
  // Two columns, label then value, so a reader can scan the figures.
  const split=76;
  for(const [k,v] of a.rows){
    d.setFontSize(10);d.setFont("helvetica","normal");const left=d.splitTextToSize(clean(k),split-4);
    d.setFont("helvetica","bold");const right=d.splitTextToSize(clean(v),W-split);
    const rh=Math.max(left.length,right.length)*4.3+1.6;keep(rh);
    d.setTextColor(67,87,109);d.setFont("helvetica","normal");d.text(left,L,y+3.4);
    d.setTextColor(29,50,72);d.setFont("helvetica","bold");d.text(right,L+split,y+3.4);
    y+=rh;d.setDrawColor(214,224,231);d.line(L,y-.6,L+W,y-.6);
  }
  y+=2;
  heading(a.decisionTitle||"Decisions to confirm");for(const [i,x] of a.decisions.entries())para((i+1)+". "+x,{size:10,gap:.8});
  if(!a.decisions.length)para("Review assumptions with the hiring team.");
  heading("Benchmark and limitations");para(a.basis,{size:9});para("Source: "+a.source,{size:9});for(const x of a.notes)para("- "+x,{size:9,gap:.8});
  const pages=d.internal.getNumberOfPages();
  for(let i=1;i<=pages;i++){d.setPage(i);d.setFont("helvetica","normal");d.setFontSize(8);d.setTextColor(75,92,111);d.text(clean(a.reportTitle||"Search market brief")+" | "+a.asOf,L,h-9);d.text(i+" / "+pages,w-L,h-9,{align:"right"});}
  return d;
}
export {assessmentText};
