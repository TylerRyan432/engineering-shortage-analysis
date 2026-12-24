"""Validate a bundled or staged public-data release. No network; no client/project data."""
from __future__ import annotations
import argparse, datetime as dt, hashlib, json, math, re
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
PAY_COLS=["area","emp","lq","p10","p25","p50","p75","p90"]
EMP_COLS=["area","employer","staffing","filings","median","min","max","title"]

def isnum(v,minimum=0):
    return type(v) in (int,float) and math.isfinite(v) and v>=minimum

def load(path):
    def reject(value):raise ValueError("Nonfinite JSON number: "+value)
    return json.loads(path.read_text(encoding="utf-8"),parse_constant=reject)
def fy(period):
    match=re.search(r"FY(\d{4})",str(period))
    return int(match[1]) if match else None
def valid_year(value):
    return type(value) is int and 1990<=value<=2100

def audit(data:Path,baseline:Path|None=None):
    errors=[];warnings=[];files={};coverage={"occupations":0,"areas":0,"pay_rows":0,"metro_pay_rows":0,"full_percentile_rows":0,"industry_rows":0,"employer_rows":0,"filings":0,"mapped_metros":0,"rpp_metros":0}
    def need(ok,msg):
        if not ok:errors.append(msg)
    def read(rel):
        path=data/rel
        try:
            raw=path.read_bytes()
            files[str(rel).replace("\\","/")]={"sha256":hashlib.sha256(raw).hexdigest(),"bytes":len(raw)}
            return load(path)
        except Exception as e:
            errors.append(f"{rel}: {e}");return None
    meta=read("meta.json");areas=read("areas.json");industries=read("industries.json")
    if not isinstance(meta,dict) or not isinstance(areas,list) or not isinstance(industries,dict):
        return {"schema":1,"status":"failed","errors":errors or ["Invalid root data structures"],"warnings":warnings,"coverage":coverage,"files":files}
    year=meta.get("year");need(valid_year(year),"Invalid OEWS vintage")
    need(valid_year(meta.get("rpp_year")),"Invalid RPP vintage")
    need(valid_year(fy(meta.get("lca_period"))),"Invalid LCA fiscal year")
    eci=meta.get("eci")
    need(isinstance(eci,dict) and isnum(eci.get("annual_pct"),-10) and eci["annual_pct"]<=20 and isinstance(eci.get("period"),str),"Missing or invalid ECI rate/period")
    known={};metro=set()
    for a in areas:
        if not isinstance(a,dict):need(False,"Invalid area record");continue
        aid=a.get("id")
        if not isinstance(aid,str) or aid in known:need(False,"Duplicate or invalid area ID");continue
        known[aid]=a
        need(bool(a.get("name") and a.get("short")),f"Missing area name: {aid}")
        if aid!="99":
            metro.add(aid)
            lat,lon=a.get("lat"),a.get("lon")
            if lat is not None or lon is not None:
                need(isnum(lat,-90) and lat<=90 and isnum(lon,-180) and lon<=180,f"Invalid coordinates: {aid}")
                if isnum(lat,-90) and isnum(lon,-180):coverage["mapped_metros"]+=1
            if a.get("rpp") is not None:
                need(isnum(a["rpp"],1) and a["rpp"]<=500,f"Invalid RPP: {aid}");coverage["rpp_metros"]+=1
    coverage["areas"]=len(known);need("99" in known,"National area missing")
    occs=meta.get("occupations")
    if not isinstance(occs,list):occs=[];need(False,"Missing occupation list")
    codes=set()
    for o in occs:
        if not isinstance(o,dict) or not isinstance(o.get("code"),str) or not re.fullmatch(r"\d{2}-\d{4}",o["code"]) or o["code"] in codes:
            need(False,"Duplicate or invalid occupation");continue
        code=o["code"];codes.add(code);coverage["occupations"]+=1
        p=read(f"pay/{code}.json")
        if not isinstance(p,dict) or p.get("cols")!=PAY_COLS or p.get("year")!=year or not isinstance(p.get("rows"),list):
            need(False,f"Invalid pay file schema or vintage: {code}");continue
        seen=set();national=None
        for r in p["rows"]:
            if not isinstance(r,list) or len(r)!=8:need(False,f"Malformed pay row: {code}");continue
            aid,emp,lq,*wages=r
            need(isinstance(aid,str) and aid in known and aid not in seen,f"Unknown or duplicate pay area: {code}/{aid}")
            if not isinstance(aid,str):continue
            seen.add(aid);coverage["pay_rows"]+=1
            if aid!="99":coverage["metro_pay_rows"]+=1
            else:national=r
            need(emp is None or isnum(emp) and int(emp)==emp,f"Invalid employment: {code}/{aid}")
            need(lq is None or isnum(lq),f"Invalid location quotient: {code}/{aid}")
            need(isnum(wages[2],1),f"Missing/invalid median: {code}/{aid}")
            q=[x for x in wages if x is not None]
            need(all(isnum(x,1) for x in q) and (not all(isnum(x,1) for x in q) or q==sorted(q)),f"Invalid percentile ordering/value: {code}/{aid}")
            if all(x is not None for x in wages):coverage["full_percentile_rows"]+=1
        need(national is not None,f"National benchmark missing: {code}")
        if national:
            need(o.get("median")==national[5] and o.get("emp")==national[1],f"National metadata mismatch: {code}")
        need(o.get("metros")==len(seen-{"99"}),f"Metro count metadata mismatch: {code}")
        ir=industries.get(code)
        if not isinstance(ir,list):need(False,f"Missing industry collection: {code}");ir=[]
        seen_naics=set()
        for i in ir:
            if not isinstance(i,dict):need(False,f"Malformed industry row: {code}");continue
            naics=i.get("naics")
            # NAICS labels must remain unique so selection is unambiguous.
            need(isinstance(naics,str) and naics not in seen_naics and isnum(i.get("median"),1) and isnum(i.get("premium"),0.001) and isnum(i.get("emp"),1),f"Invalid industry row: {code}/{naics}")
            if isinstance(naics,str):seen_naics.add(naics)
            if isnum(o.get("median"),1) and isnum(i.get("premium"),0.001) and isnum(i.get("median"),1):
                need(abs(i["premium"]-i["median"]/o["median"])<0.00011,f"Industry premium inconsistent: {code}/{naics}")
            coverage["industry_rows"]+=1
        fpath=data/"employers"/f"{code}.json"
        if not fpath.exists():
            need(o.get("filings")==0,f"Missing employer file with nonzero filings: {code}");continue
        e=read(f"employers/{code}.json")
        if not isinstance(e,dict) or e.get("cols")!=EMP_COLS or e.get("period")!=meta.get("lca_period") or not isinstance(e.get("rows"),list):
            need(False,f"Invalid employer file schema or vintage: {code}");continue
        seen_emp=set();national_filings=0
        for r in e["rows"]:
            if not isinstance(r,list) or len(r)!=8:need(False,f"Malformed employer row: {code}");continue
            aid,name,staff,n,med,low,high,title=r
            # Some legitimate filing geography may not intersect OEWS. Do not fabricate an area.
            if isinstance(aid,str) and aid not in known:warnings.append(f"Employer geography not in OEWS area list: {code}/{aid}")
            valid=isinstance(aid,str) and isinstance(name,str) and bool(name) and type(staff) is bool and isnum(n,1) and int(n)==n and all(isnum(v,1) for v in (low,med,high)) and low<=med<=high and isinstance(title,str)
            need(valid,f"Invalid employer row: {code}/{aid}")
            if not valid:continue
            key=(aid,name);need(key not in seen_emp,f"Duplicate employer row: {code}/{aid}/{name}");seen_emp.add(key)
            if aid=="99":national_filings+=n
            coverage["employer_rows"]+=1
        need(national_filings==o.get("filings"),f"National filing total metadata mismatch: {code}")
        coverage["filings"]+=national_filings
    need(len(codes)>0,"No occupations")
    need(set(industries)==codes,"Industry occupation set differs from pay metadata")
    for t in meta.get("titles",[]):
        need(isinstance(t,dict) and t.get("occ") in codes and (not t.get("compare") or t["compare"] in codes),"Title mapping has unknown occupation")
    extra_pay={p.stem for p in (data/"pay").glob("*.json")}-codes
    extra_employers={p.stem for p in (data/"employers").glob("*.json")}-codes
    need(not extra_pay and not extra_employers,"Orphan pay/employer files found")
    if coverage["full_percentile_rows"]<coverage["pay_rows"]:warnings.append(f"{coverage['pay_rows']-coverage['full_percentile_rows']} pay rows have suppressed percentile values; do not impute.")
    if coverage["mapped_metros"]<len(metro):warnings.append("Some metro locations unavailable.")
    if coverage["rpp_metros"]<len(metro):warnings.append("Some metro RPP values unavailable.")
    comparison={}
    if baseline:
        old=load(baseline/"meta.json")
        old_areas=load(baseline/"areas.json")
        old_codes={o["code"]:o for o in old["occupations"]}
        new_codes={o["code"]:o for o in occs if isinstance(o,dict) and "code" in o}
        removed=set(old_codes)-codes
        need(not removed,"Existing occupations removed: "+", ".join(sorted(removed)))
        need(year>=old["year"] and meta["rpp_year"]>=old["rpp_year"] and fy(meta["lca_period"])>=fy(old["lca_period"]),"Source vintage regressed")
        removed_areas={a["id"] for a in old_areas}-set(known)
        if removed_areas:warnings.append(f"{len(removed_areas)} previously supported area IDs removed; review old project compatibility before publishing.")
        for code,o in new_codes.items():
            if code not in old_codes:continue
            oldo=old_codes[code]
            if isnum(oldo.get("median"),1) and isnum(o.get("median"),1) and abs(o["median"]/oldo["median"]-1)>.30:warnings.append(f"{code}: national median changed more than 30%; inspect before publishing.")
            if o.get("metros",0)<.9*oldo.get("metros",0):warnings.append(f"{code}: metro coverage decreased more than 10%; inspect before publishing.")
        comparison={"previous_oews_year":old["year"],"previous_rpp_year":old["rpp_year"],"previous_lca_period":old["lca_period"],"removed_area_count":len(removed_areas)}
    return {"schema":1,"status":"failed" if errors else "passed_with_warnings" if warnings else "passed",
        "validated_at":dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),"vintages":{"oews_year":year,"eci_period":eci.get("period") if isinstance(eci,dict) else None,"lca_period":meta.get("lca_period"),"rpp_year":meta.get("rpp_year"),"gazetteer_year":2023},
        "coverage":coverage,"warnings":list(dict.fromkeys(warnings))[:100],"errors":errors[:100],"error_count":len(errors),"comparison":comparison,"files":files}

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data",type=Path,default=ROOT/"data")
    parser.add_argument("--baseline",type=Path)
    parser.add_argument("--write",type=Path,help="Write review manifest, including per-file SHA256 digests")
    args=parser.parse_args();r=audit(args.data,args.baseline)
    print(json.dumps({k:v for k,v in r.items() if k!="files"},indent=2))
    if args.write:args.write.write_text(json.dumps(r,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    return int(r["status"]=="failed")
if __name__=="__main__":raise SystemExit(main())
