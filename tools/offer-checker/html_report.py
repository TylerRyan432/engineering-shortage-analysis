"""Self-contained, print-friendly report from the same context as the PDF."""
from html import escape
from urllib.parse import urlsplit


def build_html(ctx: dict) -> bytes:
    def e(value):
        return escape(str(value).replace(r"\$", "$").replace("**", ""), quote=True)
    def section(title, body):
        return f"<section><h2>{e(title)}</h2>{body}</section>"
    def bullets(items):
        return "<ul>" + "".join(f"<li>{e(item)}</li>" for item in items) + "</ul>"
    def table(headers, rows):
        return ("<table><thead><tr>" + "".join(f"<th scope='col'>{e(h)}</th>" for h in headers)
                + "</tr></thead><tbody>" + "".join("<tr>" + "".join(f"<td>{e(v)}</td>" for v in r) + "</tr>" for r in rows)
                + "</tbody></table>")
    body = f"<header><p class='eyebrow'>Engineering market assessment</p><h1>{e(ctx['title'])}</h1><p>{e(ctx['subtitle'])}</p><p>{e(ctx.get('report_date', ''))}</p>"
    if ctx.get("contact"):
        body += f"<p>Prepared by: {e(ctx['contact'])}</p>"
    body += "</header><div class='metrics'>" + "".join(f"<div><span>{e(a)}</span><strong>{e(b)}</strong><small>{e(c)}</small></div>" for a,b,c in ctx["kpis"]) + "</div>"
    body += section("Market findings", "".join(f"<p>{e(f)}</p>" for f in ctx["findings"]))
    body += section("Pay benchmark", table(["Percentile", "Modeled annual pay"], [[a, f"${b:,.0f}"] for a,b in ctx["points"]]))
    body += section("Principal search constraints", bullets([f"{a}: {b} — {c}" for a,b,c in ctx["flags"]]) if ctx["flags"] else f"<p>{e(ctx.get('no_flags_text','No requisition details assessed.'))}</p>")
    body += section("Recommended actions", bullets(ctx["actions"]))
    if ctx.get("sourcing"):
        src = ctx["sourcing"]
        body += section("Where to source", f"<p>{e(src['note'])}</p>" + (table(["Metro","Priority","People in role","Pay percentile","Local median"], src["rows"]) if src["rows"] else ""))
    if ctx.get("employers"):
        body += section("Employer wage filings", f"<p>{e(ctx['employers'])}</p>")
    if ctx.get("detailed"):
        for title, key, headers in [("Published and modeled percentiles","percentiles",["Percentile","Published","Modeled"]), ("Occupation comparison","occupations",["Occupation","People employed","Published median","Modeled median","Pay position"])]:
            if ctx.get(key):
                body += section(title, table(headers, ctx[key]))
        if ctx.get("flag_detail"):
            body += section("Requisition assessment detail", bullets([" · ".join(map(str, r)) for r in ctx["flag_detail"]]))
        if ctx.get("industry_note"):
            body += section("Industry adjustment", f"<p>{e(ctx['industry_note'])}</p>")
        if ctx.get("scenarios"):
            body += section("Scenario comparison", table(ctx["scenarios"]["headers"], ctx["scenarios"]["rows"]))
        if ctx.get("methods"):
            body += section("Methods", bullets(ctx["methods"]))
    body += section("Sources and qualifications", bullets(ctx["sources"] + ctx["qualifications"]))
    link = ctx.get("link", "")
    if urlsplit(link).scheme == "https":
        body += f"<p><a href='{e(link)}'>Open interactive briefing</a> (does not include requisition details)</p>"
    css = """*{box-sizing:border-box}body{font:15px/1.55 system-ui,sans-serif;color:#10243b;max-width:1000px;margin:32px auto;padding:0 24px}h1{font-size:32px;line-height:1.2;margin:8px 0}h2{font-size:19px;border-bottom:1px solid #cbd5e1;padding-bottom:6px}p{margin:8px 0}.eyebrow{font-size:12px;font-weight:bold;text-transform:uppercase;letter-spacing:1px;color:#475569}.metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:10px;margin:24px 0}.metrics div{background:#f1f5f9;padding:12px;border-radius:6px}.metrics span,.metrics small{display:block;color:#475569}.metrics strong{display:block;font-size:22px;line-height:1.35}table{width:100%;border-collapse:collapse;overflow-wrap:anywhere}th,td{text-align:left;padding:7px;border-bottom:1px solid #cbd5e1}th{background:#e2e8f0}section{margin:20px 0}a{color:#1d4ed8}li{margin-bottom:5px}@media print{body{font-size:11pt;margin:0;padding:0}h2{break-after:avoid}tr,.metrics div{break-inside:avoid}thead{display:table-header-group}a{color:inherit}}@page{size:letter;margin:0.55in}"""
    return ("<!doctype html><html lang='en'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>" + e(ctx["title"]) + "</title><style>" + css + "</style></head><body>" + body + "</body></html>").encode()
