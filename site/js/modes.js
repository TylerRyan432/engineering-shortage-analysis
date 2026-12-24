// Keep the public routes and old bookmarks stable while organizing tools by task.
export const MODES=[
  {id:"market",label:"Market Intelligence",description:"Benchmark compensation, check offers, compare hiring markets and present the evidence.",tools:[["price","Price a role"],["offer","Check an offer"],["locations","Compare locations"],["report","Client report"]]},
  {id:"search",label:"Search Management",description:"Design a search, manage candidate evidence and recruiting outcomes, and report progress.",tools:[["strategy","Search strategy"],["search","Search workspace"],["workspace","All project tools"]]},
  {id:"business",label:"Business Development",description:"Manage employer accounts, track sourced opportunities and prioritize follow-up.",tools:[["business","Business development workspace"]]}
];
export function modeFor(page){return MODES.find(m=>m.id===page||m.tools.some(([id])=>id===page))?.id||"";}
export function workspaceTabs(mode,tabs){return mode==="all"?tabs:tabs.filter(t=>mode==="business"?t[3]==="Business development":t[3]!=="Business development");}
