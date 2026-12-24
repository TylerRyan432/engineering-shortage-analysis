// Explicit, one-tab handoff of reviewed strategy evidence to the client report.
// Keep only the small presentation block, not the raw description or analyst workspace.
import { money } from "./math.js";
import { MODES } from "./strategy.js";

let staged=null;

function key(p) {
  const band=[p.lo,p.hi].filter(v=>v!=null&&v!==""&&Number.isFinite(Number(v))&&Number(v)>0).map(Number).sort((a,b)=>a-b);
  return JSON.stringify([p.occ,p.area,p.title||"",p.ind||"",p.lvl||"any",p.basis||"eci",p.basis==="manual"?Number(p.g):null,
    band[0]??null,band.at(-1)??null]);
}

export function stageStrategy(p,snapshot) {
  if (!snapshot.budget || !Number.isFinite(snapshot.target)) return false;
  const context=key(p);
  const sourceBasis=snapshot.basis;
  const caution=snapshot.outside?" The search target is outside the proposed salary range; confirm approval.":"";
  const gap=snapshot.gap==null?"Reference gap unavailable.":snapshot.gap<0.01?"The comparison salary meets the assumed reference.":"Gap to assumed reference: "+money(snapshot.gap)+".";
  const overview=[
    "Sourcing scope: "+MODES[snapshot.mode]+".",
    "Comparison base salary: "+money(snapshot.target)+" ("+snapshot.targetBasis+"). Assumed reference P"+snapshot.referencePct+": "+money(snapshot.reference)+". "+gap+caution,
    snapshot.blocked||("Filter: at least "+snapshot.minEmployment.toLocaleString("en-US")+" reported jobs"+(snapshot.mode==="local"?", within "+snapshot.radius+" center-to-center miles":"")+". "+snapshot.aligned+" of "+snapshot.markets+" qualifying metros meet the wage reference.")
  ].join(" ");
  const rows=snapshot.top.slice(0,3).map(r=>[r.name,r.employment.toLocaleString("en-US"),r.aligned?"Meets reference":money(r.gap)+" below"]);
  const note="Sourcing order uses wage-reference alignment and reported occupation employment, not verified candidate supply or job openings. Experience reference is percentile-based. Distance, relocation interest, qualifications and time to fill are not predicted.";
  staged={context,sourceBasis,section:{overview,rows,note}};
  return true;
}
export function matchingStrategy(p,basis) {
  return staged && staged.context===key(p) && staged.sourceBasis===basis ? structuredClone(staged.section) : null;
}
export function clearStrategyHandoff() { staged=null; }
