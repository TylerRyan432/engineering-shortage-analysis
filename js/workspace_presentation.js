// Report-only presentation of the same approved fields used in report exports.
// Native dialog keeps the rest of the workspace out of view and inert.
import {h,btn,table} from "./workspace_ui.js";

export function safePreview(a){
  return h("div",{class:"ws-client-preview"},h("div",{class:"ws-report-head"},h("span",{class:"note"},a.brand),h("h2",{},a.reportTitle||"Search market brief"),h("h3",{},a.title),h("p",{class:"muted"},a.location+" · "+a.asOf),
      a.preparedFor?h("p",{},"Prepared for "+a.preparedFor):null,a.preparedBy?h("p",{},"Prepared by "+a.preparedBy):null),
    h("div",{class:"ws-assessment"},h("h3",{},a.headline),h("p",{},a.assessment)),
    table([a.tableTitle||"Recorded evidence","Value"],a.rows),
    h("h3",{},a.decisionTitle||"Decisions to confirm"),a.decisions.length?h("ul",{class:"ws-decisions"},a.decisions.map(x=>h("li",{},x))):h("p",{class:"muted"},"No client-approved notes added."),
    h("div",{class:"ws-report-note"},h("strong",{},"Source and limitations"),h("p",{},a.basis),h("ul",{},a.notes.map(x=>h("li",{},x)))));
}
let active=null;
export function closeClientPresentation(){
  if(active){const d=active;active=null;if(d.open)d.close();d.remove();}
  document.body.classList.remove("ws-presentation-active");
}
export function openClientPresentation(a,status){
  if(!a){status.textContent="Prepare a report preview first.";return false;}
  closeClientPresentation();
  const trigger=document.activeElement;
  const dialog=h("dialog",{class:"ws-presentation","aria-label":"Client presentation"});
  if(typeof dialog.showModal!=="function"){
    status.textContent="This browser does not support the presentation view. Use the existing standalone HTML or PDF export.";return false;
  }
  // Freeze only the report's displayed string fields and arrays. Even if a caller
  // later passes extra project properties or mutable values, they are not mounted.
  const plain=v=>String(v??"");
  const snapshot=Object.fromEntries(["brand","reportTitle","title","location","asOf","preparedFor","preparedBy","headline","assessment","tableTitle","decisionTitle","basis"].map(k=>[k,plain(a[k])]));
  snapshot.rows=a.rows.map(([k,v])=>[plain(k),plain(v)]);
  snapshot.decisions=a.decisions.map(plain);snapshot.notes=a.notes.map(plain);
  // Build from the client-report model only, never the project or live workspace DOM.
  // A report's strings are rendered as text; no HTML or arbitrary report attributes are mounted.
  dialog.append(h("div",{class:"ws-presentation-bar"},h("div",{},h("strong",{},"Client presentation"),h("span",{class:"note"},"Report preview only · review before sharing")),btn("Exit presentation",()=>dialog.close(),"btn")),
    h("div",{class:"ws-presentation-content"},safePreview(snapshot)));
  dialog.addEventListener("close",()=>{if(active===dialog){active=null;document.body.classList.remove("ws-presentation-active");}dialog.remove();if(trigger?.isConnected)trigger.focus?.({preventScroll:true});});
  document.body.append(dialog);
  try{dialog.showModal();active=dialog;document.body.classList.add("ws-presentation-active");return true;}
  catch(e){dialog.remove();status.textContent="Presentation unavailable. Use the standalone HTML or PDF export.";return false;}
}
