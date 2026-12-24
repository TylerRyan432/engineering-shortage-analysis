// Small UI helpers shared by the consultant workspace panels.
import { h, field, table, cell } from "./ui.js";
import { optionalNumber, fmtMoney } from "./workspace_calc.js";
import { csvEncode } from "./strategy.js";

export {h,field,table,cell};
export const btn=(label,action,cls="btn ghost small")=>h("button",{type:"button",class:cls,onclick:action},label);
export const statusLine=()=>h("p",{class:"note",role:"status","aria-live":"polite"});
export function selectControl(options,value,change) {
  const pairs=options.map(o=>Array.isArray(o)?o:[o,o]);
  return h("select",{onchange:e=>change(e.currentTarget.value)},pairs.map(([v,l])=>h("option",{value:v,selected:v===value},l)));
}
export function textControl(value,change,{max=150,placeholder="",multiline=false,type="text"}={}) {
  const node=h(multiline?"textarea":"input",{...(multiline?{rows:3}:{type}),maxlength:max,placeholder,autocomplete:"off"});
  node.value=value??"";
  node.addEventListener("change",()=>change(node.value.slice(0,max)));
  return node;
}
export function numberControl(value,change,{label="Number",min=0,max=10000000,integer=false,step=integer?1:0.01,placeholder="",notify=()=>{}}={}) {
  let last=value??null;
  const n=h("input",{type:"number",inputmode:integer?"numeric":"decimal",min,max,step,placeholder});
  n.value=last??"";
  n.addEventListener("change",()=>{
    const raw=n.value,v=optionalNumber(raw,{min,max,integer});
    if(raw!==""&&v===null){n.value=last??"";notify(label+" must be "+(integer?"a whole number ":"")+"between "+min+" and "+max+". Previous value retained.");return;}
    last=v;change(v);
  });
  return n;
}
export function dateControl(value,change){
  const n=h("input",{type:"date"});n.value=value||"";n.addEventListener("change",()=>change(n.value));return n;
}
export const numText=n=>Number.isFinite(n)?n.toLocaleString("en-US",{maximumFractionDigits:2}):"—";
export const signedMoney=n=>n==null?"—":(n<0?"−":n>0?"+":"")+fmtMoney(Math.abs(n));
export function download(filename,text,type="text/plain;charset=utf-8") {
  const url=URL.createObjectURL(new Blob([text],{type}));
  const a=h("a",{href:url,download:filename});document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export const downloadCsv=(filename,rows)=>download(filename,csvEncode(rows),"text/csv;charset=utf-8");
export async function copy(text,status){
  try{await navigator.clipboard.writeText(text);status.textContent="Copied.";}
  catch{window.prompt("Copy this text",text);status.textContent="Copy dialog opened.";}
}
export function section(title,subtitle,...body){return h("section",{class:"card ws-section"},h("h2",{},title),subtitle?h("p",{class:"note"},subtitle):null,...body);}
export function metric(label,value,note=""){
  return h("div",{class:"ws-metric"},h("div",{class:"note"},label),h("strong",{},value),note?h("div",{class:"note"},note):null);
}
