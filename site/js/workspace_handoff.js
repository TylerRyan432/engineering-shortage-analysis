// Explicit private handoff from a strategy or benchmark to a newly saved project. No raw JD,
// employer names, private target or project identifier is placed in the URL.
import { marketContext } from "./workspace_store.js";
import { optionalNumber } from "./workspace_calc.js";
let pending=null;
const sameContext=(a,b)=>["occ","area","title","cmp","ind","lvl","basis","g"].every(k=>(a[k]??"")===(b[k]??""));
export function stageSearchProject(params,{target=null,mode="explore",source="strategy"}={}){
  pending={source:source==="benchmark"?"benchmark":"strategy",market:marketContext(params),target:optionalNumber(target,{min:1,max:10000000}),work:mode==="remote"?"Remote":"Unspecified"};
}
export function consumeSearchProject(params){
  const staged=pending;pending=null;
  return staged&&sameContext(staged.market,marketContext(params))?structuredClone(staged):null;
}
