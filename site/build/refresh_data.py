"""Stage public federal data updates for human review. Never edits site/data or publishes production.

No private project data access. Scheduled via a read-only GitHub Actions workflow, or run locally.
Annual OEWS or Q4 LCA updates rebuild the full snapshot using the existing methodology.
ECI and BEA RPP can update independently. Any unavailable/change-in-schema source fails closed.
"""
from __future__ import annotations
import argparse, calendar, datetime as dt, hashlib, json, os, re, shutil, subprocess, sys, tempfile, zipfile
from decimal import Decimal, ROUND_HALF_UP
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit
from urllib.request import Request, urlopen

from validate_data import audit, fy, load
ROOT=Path(__file__).resolve().parents[2]
BASE=ROOT/"site"/"data"
RAW=ROOT/"data"/"raw"
BLS_TABLES="https://www.bls.gov/oes/tables.htm"
BLS_FILES="https://www.bls.gov/oes/special-requests/"
DOL_TABLE="https://www.dol.gov/agencies/eta/foreign-labor/performance"
ECI_SERIES="CIU1020000000000I"
ECI_API="https://api.bls.gov/publicAPI/v2/timeseries/data/"+ECI_SERIES
RPP_URL="https://apps.bea.gov/regional/zip/MARPP.zip"
GAZ_URL="https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2023_Gazetteer/2023_Gaz_cbsa_national.zip"
CBSA_URL="https://www2.census.gov/programs-surveys/metro-micro/geographies/reference-files/2023/delineation-files/list1_2023.xlsx"
ZCTA_URL="https://www2.census.gov/geo/docs/maps-data/data/rel2020/zcta520/tab20_zcta520_county20_natl.txt"
DOMAINS=("bls.gov","dol.gov","bea.gov","census.gov")
MAX_DOWNLOAD=1_000_000_000

def allowed_url(url):
    p=urlsplit(url);host=p.hostname or ""
    return p.scheme=="https" and not p.username and not p.password and any(host==d or host.endswith("."+d) for d in DOMAINS)

def headers():
    contact=os.environ.get("EMI_DATA_CONTACT","").strip()
    return {"User-Agent":"EngineeringMarketIntelligence/4 (public-data review"+("; contact: "+contact if contact else "")+")","Accept":"*/*"}

def response(url,timeout=120):
    if not allowed_url(url):raise ValueError("Non-federal source URL refused")
    r=urlopen(Request(url,headers=headers()),timeout=timeout)
    if not allowed_url(r.geturl()):r.close();raise ValueError("Source redirected outside approved federal domains")
    return r

def read_url(url,limit=10_000_000):
    with response(url) as r:
        data=r.read(limit+1)
        if len(data)>limit:raise ValueError("Response exceeds configured size")
        return data.decode("utf-8",errors="strict")

class Links(HTMLParser):
    def __init__(self):super().__init__(convert_charrefs=True);self.hrefs=[]
    def handle_starttag(self,tag,attrs):
        if tag=="a":
            href=dict(attrs).get("href")
            if href:self.hrefs.append(href)

def discover_oews(html,current):
    # Release table contains year-labelled headings and direct links to files.
    # Reuse official filenames from the existing builder; no partial or future-year release.
    years={int(x) for x in re.findall(r"\bMay\s+(20\d{2})\b",re.sub(r"<[^>]+>"," ",html),re.I)}
    parser=Links();parser.feed(html)
    years.update(2000+int(y) for h in parser.hrefs for y in re.findall(r"oesm(\d{2})(?:ma|nat|in4)\.zip",h,re.I))
    if not years:raise ValueError("Could not identify OEWS release years on official tables page.")
    newest=max(years)
    if newest<current:raise ValueError("OEWS source appears older than the installed vintage.")
    return newest

def discover_lca(html,current):
    parser=Links();parser.feed(html);found={}
    for href in parser.hrefs:
        url=urljoin(DOL_TABLE,href)
        if not allowed_url(url):continue
        match=re.search(r"/LCA_(?:Disclosure|Dislclosure)_Data_FY(20\d{2})_Q4\.xlsx$",urlsplit(url).path,re.I)
        if match:found[int(match[1])]=url
    if not found or max(found)<current:raise ValueError("Could not verify current full-fiscal-year LCA disclosure links.")
    return max(found),found[max(found)]

def parse_eci(payload,as_of=None):
    if payload.get("status")!="REQUEST_SUCCEEDED":raise ValueError("BLS API request failed")
    series=payload.get("Results",{}).get("series",[])
    if len(series)!=1 or series[0].get("seriesID")!=ECI_SERIES:raise ValueError("Unexpected BLS ECI series")
    vals={}
    for point in series[0].get("data",[]):
        p=point.get("period","")
        if p not in ("Q01","Q02","Q03","Q04"):continue
        yr=int(point["year"]);q=int(p[-1]);v=Decimal(point["value"])
        if not v.is_finite() or v<=0:raise ValueError("Invalid ECI index value")
        if (yr,q) in vals:raise ValueError("Duplicate ECI period")
        vals[(yr,q)]=v
    if not vals:raise ValueError("No quarterly index observations")
    yr,q=max(vals)
    if (yr-1,q) not in vals:raise ValueError("Prior-year same-quarter ECI index missing")
    as_of=as_of or dt.date.today()
    month=q*3
    if dt.date(yr,month,1)>as_of:raise ValueError("Future ECI period")
    pct=((vals[(yr,q)]/vals[(yr-1,q)]-1)*100).quantize(Decimal("0.1"),rounding=ROUND_HALF_UP)
    if not Decimal("-10")<=pct<=Decimal("20"):raise ValueError("ECI growth exceeds review bounds")
    return {"annual_pct":float(pct),"period":f"{calendar.month_name[month]} {yr}","release_date":None,
        "series":"ECI wages and salaries, all civilian workers, 12-month change, NSA; calculated from index "+ECI_SERIES,
        "source":ECI_API,"series_id":ECI_SERIES,"index_value":str(vals[(yr,q)]),"year_ago_index_value":str(vals[(yr-1,q)])}

def eci_key(v):
    d=dt.datetime.strptime(v["period"],"%B %Y")
    return d.year,d.month

def sha_file(path):
    h=hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda:f.read(1<<20),b""):h.update(block)
    return h.hexdigest()

def fetch_file(url,path,manifest,*,refresh=False):
    path.parent.mkdir(parents=True,exist_ok=True)
    if not path.exists() or refresh:
        tmp=path.with_suffix(path.suffix+".part")
        try:
            with response(url,180) as r,tmp.open("wb") as f:
                got=0
                for block in iter(lambda:r.read(1<<20),b""):
                    got+=len(block)
                    if got>MAX_DOWNLOAD:raise ValueError("Source exceeds maximum configured download size")
                    f.write(block)
            if not got:raise ValueError("Empty source file")
            if path.suffix in (".zip",".xlsx") and not zipfile.is_zipfile(tmp):raise ValueError("Expected ZIP/XLSX source; server may have returned an error page")
            tmp.replace(path)
        finally:tmp.unlink(missing_ok=True)
    if path.suffix in (".zip",".xlsx") and not zipfile.is_zipfile(path):raise ValueError("Cached archive invalid: "+str(path))
    manifest.append({"source":url,"file":path.name,"sha256":sha_file(path),"bytes":path.stat().st_size})
    return path

def write_json(path,obj):
    path.write_text(json.dumps(obj,ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n",encoding="utf-8")

def refresh(output:Path):
    output=output.resolve()
    if output==BASE.resolve() or BASE.resolve() in output.parents or output.exists():
        raise ValueError("Use a new staging directory outside installed site/data (never overwrite).")
    current=load(BASE/"meta.json");source_manifest=[]
    year=discover_oews(read_url(BLS_TABLES),current["year"])
    lca_year,lca_url=discover_lca(read_url(DOL_TABLE),fy(current["lca_period"]))
    # Direct BLS API from the verified NSA wage/salary index. Preserve existing release date/source if the same quarter/rate.
    eci_payload=json.loads(read_url(ECI_API));eci=parse_eci(eci_payload)
    if eci_key(eci)<eci_key(current["eci"]):raise ValueError("BLS API returned an older ECI period")
    if eci_key(eci)==eci_key(current["eci"]) and eci["annual_pct"]==current["eci"]["annual_pct"]:eci=current["eci"]
    rpp_path=fetch_file(RPP_URL,RAW/"geo"/"MARPP.zip",source_manifest,refresh=True)
    # Import the existing BEA parser; dependencies installed by the review workflow.
    sys.path.insert(0,str(ROOT/"tools"/"offer-checker"))
    from prepare_geo import read_rpp
    rpp,rpp_year=read_rpp(rpp_path);rpp_year=int(rpp_year)
    if rpp_year<current["rpp_year"]:raise ValueError("BEA source vintage regressed")
    output.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="emi-refresh-",dir=output.parent) as tmp:
        stage=Path(tmp)/"data";stage.mkdir()
        eci_file=Path(tmp)/"eci.json";write_json(eci_file,eci)
        annual_change=year!=current["year"] or lca_year!=fy(current["lca_period"])
        if annual_change:
            yy=str(year)[-2:]
            for suffix in ("ma","nat","in4"):
                name="oesm"+yy+suffix+".zip";fetch_file(BLS_FILES+name,RAW/name,source_manifest)
            fetch_file(GAZ_URL,RAW/"geo"/"2023_Gaz_cbsa_national.zip",source_manifest)
            fetch_file(lca_url,RAW/"lca"/f"LCA_Disclosure_Data_FY{lca_year}_Q4.xlsx",source_manifest)
            fetch_file(CBSA_URL,RAW/"lca"/"census_cbsa_list1_2023.xlsx",source_manifest)
            fetch_file(ZCTA_URL,RAW/"lca"/"census_zcta_county_2020.txt",source_manifest)
            subprocess.run([sys.executable,str(ROOT/"site"/"build"/"build_data.py"),"--year",str(year),"--lca-fy",str(lca_year),"--eci-file",str(eci_file),"--out-dir",str(stage)],cwd=ROOT,check=True)
        else:
            shutil.copytree(BASE,stage,dirs_exist_ok=True)
            meta=load(stage/"meta.json");meta["eci"]=eci;meta["rpp_year"]=rpp_year
            rpp_map=dict(zip(rpp["AREA"],rpp["RPP"]))
            areas=load(stage/"areas.json")
            for a in areas:
                if a["id"]!="99":a["rpp"]=round(float(rpp_map[a["id"]]),1) if a["id"] in rpp_map else None
            write_json(stage/"areas.json",areas);write_json(stage/"meta.json",meta)
        report=audit(stage,BASE)
        report["refresh"]={"checked_at":dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),"annual_rebuild":annual_change,"sources":source_manifest,
            "release_pages":[BLS_TABLES,DOL_TABLE,ECI_API],"production_published":False,"note":"Staged snapshot only; source changes require human review."}
        write_json(stage/"quality.json",report)
        # Keep staged audit for review even if validation fails, but never label it publishable.
        stage.rename(output)
    print(json.dumps({k:v for k,v in report.items() if k!="files"},indent=2))
    if report["status"]=="failed":raise SystemExit("Staged data FAILED validation: do not publish.")
    print("Staged release ready for human review at",output)

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("--output",type=Path,required=True,help="New staging path outside site/data")
    args=p.parse_args();refresh(args.output)
if __name__=="__main__":main()
