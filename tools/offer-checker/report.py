"""
PDF market assessment for the Engineering Market Intelligence app (fpdf2, no other dependencies).

build_pdf(ctx) takes a plain dict of already-computed results and returns the PDF as bytes, so the
layout can be tested without Streamlit. Text is limited to the core Helvetica font's character set.
"""

from __future__ import annotations

from datetime import date

from fpdf import FPDF

NAVY, BLUE, TEAL, AMBER, SLATE, GREY = (16, 36, 59), (37, 99, 235), (13, 148, 136), (217, 119, 6), (241, 245, 249), (100, 116, 139)
LEVEL_COLOR = {"Significant constraint": (185, 28, 28), "Potential constraint": AMBER}

_SUBS = {"–": "-", "—": "-", "×": "x", "’": "'", "‘": "'", "“": '"', "”": '"', "…": "...", "≥": ">=", "≤": "<=",
         "\\$": "$", "**": ""}


def clean(text) -> str:
    s = str(text)
    for a, b in _SUBS.items():
        s = s.replace(a, b)
    return s.encode("latin-1", "replace").decode("latin-1")


class Report(FPDF):
    def __init__(self, title: str):
        super().__init__(format="Letter")
        self.doc_title = clean(title)
        self.set_auto_page_break(auto=True, margin=18)
        self.set_margins(18, 16, 18)

    def header(self):
        self.set_font("Helvetica", "", 8)
        self.set_text_color(*GREY)
        self.cell(0, 5, "ENGINEERING MARKET ASSESSMENT", new_x="LMARGIN", new_y="NEXT")
        self.ln(1)

    def footer(self):
        self.set_y(-13)
        self.set_font("Helvetica", "", 7.5)
        self.set_text_color(*GREY)
        self.cell(0, 5, clean(f"{self.doc_title}  |  Public data: BLS OEWS, DOL OFLC  |  Page {self.page_no()}"),
                  align="C")

    # ---- building blocks ----
    def keep(self, mm: float):
        """Start a new page if fewer than mm millimetres are left, so a heading is not stranded from its text."""
        if self.get_y() + mm > self.h - self.b_margin:
            self.add_page()

    def h1(self, text):
        self.set_font("Helvetica", "B", 18)
        self.set_text_color(*NAVY)
        self.multi_cell(0, 8, clean(text), new_x="LMARGIN", new_y="NEXT")

    def h2(self, text):
        self.ln(3)
        self.set_font("Helvetica", "B", 11.5)
        self.set_text_color(*NAVY)
        self.cell(0, 7, clean(text), new_x="LMARGIN", new_y="NEXT")
        self.set_draw_color(*SLATE)
        self.set_line_width(0.4)
        self.line(self.l_margin, self.get_y(), self.w - self.r_margin, self.get_y())
        self.ln(2)

    def para(self, text, size=9.5, color=NAVY, style=""):
        self.set_font("Helvetica", style, size)
        self.set_text_color(*color)
        self.multi_cell(0, 4.8, clean(text), align="L", new_x="LMARGIN", new_y="NEXT")
        self.ln(1)

    def bullet(self, text, size=9.5, color=NAVY):
        self.set_font("Helvetica", "", size)
        self.set_text_color(*color)
        x = self.l_margin
        self.set_x(x)
        self.cell(4, 4.8, "-")
        self.multi_cell(self.w - self.r_margin - x - 4, 4.8, clean(text), align="L", new_x="LMARGIN", new_y="NEXT")

    def kpis(self, items):
        """Row of boxed key numbers: [(label, value, note), ...]."""
        n = len(items)
        gap = 3
        w = (self.w - self.l_margin - self.r_margin - gap * (n - 1)) / n
        y0, x = self.get_y(), self.l_margin
        for label, value, note in items:
            self.set_fill_color(*SLATE)
            self.rect(x, y0, w, 21, style="F")
            self.set_xy(x + 2.5, y0 + 2)
            self.set_font("Helvetica", "", 7.5)
            self.set_text_color(*GREY)
            self.cell(w - 5, 4, clean(label))
            self.set_xy(x + 2.5, y0 + 6.5)
            self.set_font("Helvetica", "B", 13)
            self.set_text_color(*NAVY)
            self.cell(w - 5, 7, clean(value))
            self.set_xy(x + 2.5, y0 + 14.5)
            self.set_font("Helvetica", "", 7)
            self.set_text_color(*GREY)
            self.cell(w - 5, 4, clean(note))
            x += w + gap
        self.set_xy(self.l_margin, y0 + 24)

    def pay_chart(self, points, band_lo, band_hi, is_band, expected=None, level_range=None):
        """Horizontal pay scale: BLS percentiles as ticks, the pay band (or offer) and the expected salary."""
        vals = [v for _, v in points] + [band_lo, band_hi] + ([expected] if expected else [])
        lo, hi = min(vals) * 0.93, max(vals) * 1.05
        x0, x1 = self.l_margin + 4, self.w - self.r_margin - 4
        y = self.get_y() + 12

        def X(v):
            return x0 + (v - lo) / (hi - lo) * (x1 - x0)

        if level_range:
            self.set_fill_color(204, 236, 232)
            self.rect(X(level_range[0]), y - 5, X(level_range[1]) - X(level_range[0]), 10, style="F")
        self.set_draw_color(*NAVY)
        self.set_line_width(1.2)
        self.line(X(points[0][1]), y, X(points[-1][1]), y)
        self.set_line_width(0.5)
        self.set_font("Helvetica", "", 7)
        self.set_text_color(*NAVY)
        for label, v in points:
            self.line(X(v), y - 4, X(v), y + 4)
            txt = clean(f"{label} ${v / 1000:,.0f}k")
            self.set_xy(X(v) - 14, y - 10)
            self.cell(28, 4, txt, align="C")
        self.set_draw_color(*BLUE)
        self.set_fill_color(*BLUE)
        if is_band:
            self.rect(X(band_lo), y + 6, max(X(band_hi) - X(band_lo), 0.8), 2.6, style="F")
            lbl = f"Proposed band ${band_lo / 1000:,.0f}-{band_hi / 1000:,.0f}k"
            mid = (X(band_lo) + X(band_hi)) / 2
        else:
            self.rect(X(band_hi) - 1.3, y + 6, 2.6, 2.6, style="F")
            lbl, mid = f"Offer ${band_hi / 1000:,.0f}k", X(band_hi)
        self.set_font("Helvetica", "B", 7.5)
        self.set_text_color(*BLUE)
        self.set_xy(mid - 30, y + 9.5)
        self.cell(60, 4, clean(lbl), align="C")
        if expected:
            self.set_fill_color(*AMBER)
            ex = X(expected)
            self.rect(ex - 1.3, y + 15, 2.6, 2.6, style="F")
            self.set_text_color(*AMBER)
            self.set_xy(ex - 30, y + 18)
            self.cell(60, 4, clean(f"Expected hiring salary ${expected / 1000:,.0f}k"), align="C")
        self.set_xy(self.l_margin, y + 25)
        self.set_text_color(*GREY)
        self.set_font("Helvetica", "", 7)
        note = "Ticks: BLS pay percentiles for the role"
        if level_range:
            note += "; shading: assumed range for the seniority level (rule of thumb)"
        self.multi_cell(0, 3.8, clean(note + "."), new_x="LMARGIN", new_y="NEXT")
        self.ln(1)

    def fit(self, text: str, width: float) -> str:
        """Shorten text with '...' so it never spills into the next column."""
        if self.get_string_width(text) <= width:
            return text
        while text and self.get_string_width(text + "...") > width:
            text = text[:-1]
        return text + "..."

    def table(self, headers, rows, widths):
        self.set_font("Helvetica", "B", 8)
        self.set_text_color(*NAVY)
        self.set_fill_color(*SLATE)
        for h, w in zip(headers, widths):
            self.cell(w, 6, self.fit(clean(h), w - 1), fill=True)
        self.ln(6)
        self.set_font("Helvetica", "", 8)
        for r in rows:
            for v, w in zip(r, widths):
                self.cell(w, 5.5, self.fit(clean(v), w - 1))
            self.ln(5.5)
        self.ln(1)


def build_pdf(ctx: dict) -> bytes:
    """ctx keys: title, subtitle, kpis, points, band_lo, band_hi, is_band, expected, level_range,
    findings (list of str), flags (list of (level, issue, action)), actions (list of str),
    sourcing (dict with note, rows), employers (str or None), sources (list), qualifications (list), link."""
    pdf = Report(ctx["title"])
    pdf.add_page()
    _role_section(pdf, ctx)
    return bytes(pdf.output())


def _role_section(pdf: Report, ctx: dict, *, in_pack: bool = False) -> None:
    """One role's assessment. In a client pack the date/contact line, sources and link are printed once
    for the whole report instead of on every role."""
    pdf.h1(ctx["title"])
    if in_pack:
        pdf.para(ctx["subtitle"], size=9, color=GREY)
    else:
        pdf.para(ctx["subtitle"] + f"  |  Prepared {ctx.get('report_date') or date.today():%B %d, %Y}", size=9, color=GREY)
    if ctx.get("contact") and not in_pack:
        pdf.para(f"Prepared by: {ctx['contact']}", size=8.5, color=GREY)
    pdf.ln(1)
    pdf.kpis(ctx["kpis"])
    pdf.h2("Compensation benchmark")
    pdf.pay_chart(ctx["points"], ctx["band_lo"], ctx["band_hi"], ctx["is_band"], ctx.get("expected"),
                  ctx.get("level_range"))
    for f in (ctx["findings"][:1] if in_pack and ctx["flags"] else ctx["findings"]):
        pdf.para(f)
    pdf.keep(28)
    pdf.h2("Principal search constraints")
    if ctx["flags"]:
        for level, issue, action in ctx["flags"]:
            pdf.set_font("Helvetica", "B", 9)
            pdf.set_text_color(*LEVEL_COLOR.get(level, NAVY))
            pdf.cell(0, 5, clean(f"{level}: {issue}"), new_x="LMARGIN", new_y="NEXT")
            pdf.para(f"Consider: {action}", size=9)
    else:
        pdf.para(ctx.get("no_flags_text", "No requisition details were assessed."), size=9, color=GREY)
    pdf.keep(24)
    pdf.h2("Recommended client actions")
    for a in ctx["actions"]:
        pdf.bullet(a)
    pdf.ln(1)
    if ctx.get("detailed"):
        if ctx.get("percentiles"):
            pdf.h2("Pay percentiles for the role")
            pdf.table(["Percentile", "BLS published", "Aged to today (modeled)"], ctx["percentiles"], [40, 50, 60])
        if ctx.get("occupations"):
            pdf.h2("Occupation comparison")
            pdf.table(["Occupation", "People in role", "Published median", "Median today", "Pay position"],
                      ctx["occupations"], [52, 26, 30, 30, 42])
        if ctx.get("industry_note"):
            pdf.para(ctx["industry_note"], size=8.5)
        if ctx.get("flag_detail"):
            pdf.h2("Requisition assessment detail")
            for level, issue, evidence, assumption in ctx["flag_detail"]:
                pdf.set_font("Helvetica", "B", 8.5)
                pdf.set_text_color(*LEVEL_COLOR.get(level, NAVY))
                pdf.multi_cell(0, 4.5, clean(f"{level}: {issue}"), align="L", new_x="LMARGIN", new_y="NEXT")
                pdf.para(f"Evidence: {evidence} Assumption: {assumption}", size=8, color=GREY)
    if ctx.get("sourcing") and ctx["sourcing"]["rows"]:
        pdf.keep(45)
        pdf.h2("Where to source")
        pdf.para(ctx["sourcing"]["note"], size=8.5, color=GREY)
        pdf.table(["Metro", "Priority", "People in role", "Pay percentile there", "Local median"],
                  ctx["sourcing"]["rows"][:4] if in_pack else ctx["sourcing"]["rows"], [50, 40, 28, 34, 28])
    if ctx.get("employers"):
        pdf.keep(36)
        pdf.h2("Employer wage filings")
        pdf.para(ctx["employers"], size=9)
    if ctx.get("detailed") and ctx.get("scenarios"):
        pdf.h2("Scenarios compared")
        n = len(ctx["scenarios"]["headers"])
        widths = [34] + [(pdf.w - pdf.l_margin - pdf.r_margin - 34) / (n - 1)] * (n - 1)
        pdf.set_font("Helvetica", "B", 7)
        pdf.table(ctx["scenarios"]["headers"], ctx["scenarios"]["rows"], widths)
    if ctx.get("detailed") and ctx.get("methods"):
        pdf.h2("Methods")
        for m in ctx["methods"]:
            pdf.bullet(m, size=8, color=GREY)
    if in_pack:
        return
    pdf.h2("Sources and qualifications")
    for s in ctx["sources"]:
        pdf.bullet(s, size=8, color=GREY)
    for q in ctx["qualifications"]:
        pdf.bullet(q, size=8, color=GREY)
    if ctx.get("link"):
        pdf.ln(1)
        pdf.para(f"Interactive version: {ctx['link']}", size=7.5, color=GREY)


def _dedupe(items):
    seen, out = set(), []
    for x in items:
        if x not in seen:
            seen.add(x)
            out.append(x)
    return out


# ---------------------------------------------------------------------------
# Client decision brief: written for the hiring manager and HR, not for the recruiter
# ---------------------------------------------------------------------------
def _wrap_table(pdf: Report, headers, rows, widths, size=8):
    """Table whose cells wrap instead of being cut off."""
    lh = 4.2
    def row_height(cells, bold=False):
        pdf.set_font("Helvetica", "B" if bold else "", size)
        n = max(len(pdf.multi_cell(w - 1.5, lh, clean(c), dry_run=True, output="LINES")) for c, w in zip(cells, widths))
        return n * lh + 1.6
    def draw(cells, bold=False, fill=False):
        h = row_height(cells, bold)
        pdf.keep(h + 1)
        y, x = pdf.get_y(), pdf.l_margin
        if fill:
            pdf.set_fill_color(*SLATE)
            pdf.rect(x, y, sum(widths), h, style="F")
        pdf.set_font("Helvetica", "B" if bold else "", size)
        pdf.set_text_color(*NAVY)
        for c, w in zip(cells, widths):
            pdf.set_xy(x + 0.8, y + 0.8)
            pdf.multi_cell(w - 1.5, lh, clean(c), align="L")
            x += w
        pdf.set_xy(pdf.l_margin, y + h)
        if not fill:
            pdf.set_draw_color(*SLATE)
            pdf.set_line_width(0.2)
            pdf.line(pdf.l_margin, y + h, pdf.l_margin + sum(widths), y + h)
    draw(headers, bold=True, fill=True)
    for r in rows:
        draw([str(c) for c in r])
    pdf.ln(2)


def _callout(pdf: Report, label: str, text: str):
    """Shaded bottom-line box with a blue rule on the left."""
    w = pdf.w - pdf.l_margin - pdf.r_margin
    pdf.set_font("Helvetica", "", 10)
    lines = pdf.multi_cell(w - 8, 5, clean(text), dry_run=True, output="LINES")
    h = len(lines) * 5 + 11
    pdf.keep(h + 2)
    y = pdf.get_y()
    pdf.set_fill_color(*SLATE)
    pdf.rect(pdf.l_margin, y, w, h, style="F")
    pdf.set_fill_color(*BLUE)
    pdf.rect(pdf.l_margin, y, 1.2, h, style="F")
    pdf.set_xy(pdf.l_margin + 4, y + 2.5)
    pdf.set_font("Helvetica", "B", 9)
    pdf.set_text_color(*BLUE)
    pdf.cell(0, 4.5, clean(label.upper()), new_x="LMARGIN", new_y="NEXT")
    pdf.set_x(pdf.l_margin + 4)
    pdf.set_font("Helvetica", "", 10)
    pdf.set_text_color(*NAVY)
    pdf.multi_cell(w - 8, 5, clean(text), align="L")
    pdf.set_xy(pdf.l_margin, y + h + 3)


def _brief_section(pdf: Report, b: dict, *, in_pack: bool = False) -> None:
    pdf.h1(b["title"])
    pdf.para(b["subtitle"], size=9, color=GREY)
    _callout(pdf, "Bottom line", b["bottom_line"])
    pdf.kpis(b["kpis"])
    pdf.h2("Where your pay sits in this market")
    c = b["chart"]
    pdf.pay_chart(c["points"], c["band_lo"], c["band_hi"], c["is_band"], c.get("expected"), c.get("level_range"))
    pdf.keep(30)
    pdf.h2("Pay options")
    _wrap_table(pdf, ["Option", "Base pay", "Ceiling reaches", "What that ceiling typically buys"],
                b["options"], [40, 30, 32, 78])
    pdf.para("Experience levels follow a rule of thumb: entry pay sits around the 10th-25th percentile, intermediate "
             "25th-50th, senior 50th-75th and lead 75th-90th. Actual pay also depends on skills, industry and timing.",
             size=7.5, color=GREY)
    if b.get("competitors"):
        pdf.keep(30 + 9 * len(b["competitors"]["rows"]))
        pdf.h2("Who you are competing with")
        pdf.para(b["competitors"]["note"], size=8.5, color=GREY)
        _wrap_table(pdf, ["Employer", "Filings", "Median filed wage", "Most common title"],
                    b["competitors"]["rows"], [62, 18, 32, 68])
    pdf.keep(22)
    pdf.h2("Talent supply")
    pdf.para(b["supply"], size=9.5)
    for key_, head in (("selling", "Your selling points"), ("tradeoffs", "Requirements to weigh")):
        if b.get(key_):
            pdf.keep(20)
            pdf.h2(head)
            for x in b[key_]:
                pdf.bullet(x)
            pdf.ln(1)
    if b.get("decisions"):
        pdf.keep(24)
        pdf.h2("Decisions needed")
        for i, x in enumerate(b["decisions"], 1):
            pdf.set_font("Helvetica", "B", 9.5)
            pdf.set_text_color(*BLUE)
            pdf.cell(6, 4.8, f"{i}.")
            pdf.set_font("Helvetica", "", 9.5)
            pdf.set_text_color(*NAVY)
            pdf.multi_cell(0, 4.8, clean(x), align="L", new_x="LMARGIN", new_y="NEXT")
        pdf.ln(1)
    if b.get("percentiles"):
        pdf.keep(36)
        pdf.h2("Market pay detail")
        _wrap_table(pdf, ["Percentile", "Pay today (estimated)", "BLS published"], b["percentiles"], [40, 50, 50])
    _about(pdf, b["about"], None if in_pack else b.get("contact"))


def _about(pdf: Report, about: str, contact: str | None = None):
    pdf.keep(42)
    pdf.h2("About this analysis")
    pdf.para(about, size=8, color=GREY)
    if contact:
        pdf.para(f"Contact: {contact}", size=8.5, color=GREY)


def build_client_brief(b: dict) -> bytes:
    """One role's client report. b: title, subtitle, bottom_line, kpis, chart, options, competitors,
    supply, selling, tradeoffs, decisions, percentiles, about, contact."""
    pdf = Report(b["title"])
    pdf.add_page()
    _brief_section(pdf, b)
    return bytes(pdf.output())


def build_client_report(briefs: list[dict], *, prepared_for: str = "", contact: str = "", report_date=None) -> bytes:
    """Several roles for one client: a summary page, one brief per role, then 'About this analysis' once.
    Each brief also carries summary = [role, location, proposed base, market median, ceiling reaches]."""
    when = report_date or date.today()
    pdf = Report("Compensation market assessment" + (f" - {prepared_for}" if prepared_for else ""))
    pdf.add_page()
    pdf.h1("Compensation market assessment")
    pdf.para((f"Prepared for {prepared_for}  |  " if prepared_for else "") + f"{when:%B %d, %Y}", size=9.5, color=GREY)
    if contact:
        pdf.para(f"Contact: {contact}", size=8.5, color=GREY)
    n = len(briefs)
    pdf.para(f"Where the proposed pay for {n} role{'s' if n != 1 else ''} sits in today's market, what each pay choice "
             "would reach, and the decisions that would most improve the search.", size=9.5)
    pdf.h2("Summary")
    _wrap_table(pdf, ["Role", "Location", "Proposed base", "Market median", "Ceiling reaches"],
                [b["summary"] for b in briefs], [48, 34, 34, 28, 36])
    pdf.h2("Bottom line by role")
    for b in briefs:
        pdf.set_font("Helvetica", "B", 9.5)
        pdf.set_text_color(*NAVY)
        pdf.cell(0, 5, clean(b["title"]), new_x="LMARGIN", new_y="NEXT")
        pdf.para(b["bottom_line"], size=9.5)
    for b in briefs:
        pdf.add_page()
        _brief_section(pdf, b, in_pack=True)
    return bytes(pdf.output())
