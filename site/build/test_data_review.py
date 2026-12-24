import copy, datetime as dt, json, shutil, tempfile, unittest
from pathlib import Path
from refresh_data import discover_oews,discover_lca,parse_eci,ECI_SERIES,allowed_url,BASE
from validate_data import audit

class ReleaseTests(unittest.TestCase):
    def test_oews_discovery(self):
        self.assertEqual(discover_oews("<h2>May 2025</h2><a href='/oes/special-requests/oesm26ma.zip'>Metro</a>",2025),2026)
        with self.assertRaises(ValueError):discover_oews("<html>Access denied</html>",2025)
        with self.assertRaises(ValueError):discover_oews("<h2>May 2024</h2>",2025)
    def test_lca_q4_only(self):
        html='<a href="/media/LCA_Disclosure_Data_FY2026_Q4.xlsx">Q4</a><a href="/media/LCA_Disclosure_Data_FY2027_Q3.xlsx">Q3</a><a href="https://example.org/LCA_Disclosure_Data_FY2027_Q4.xlsx">bad</a>'
        self.assertEqual(discover_lca(html,2026)[0],2026)
        with self.assertRaises(ValueError):discover_lca(html,2027)
        self.assertFalse(allowed_url("https://bls.gov.example.org/data"))
        self.assertFalse(allowed_url("http://www.bls.gov/data"))
    def test_eci_exact_quarter_and_series(self):
        raw={"status":"REQUEST_SUCCEEDED","Results":{"series":[{"seriesID":ECI_SERIES,"data":[{"year":"2026","period":"Q03","value":"178.358"},{"year":"2025","period":"Q03","value":"172.925"},{"year":"2026","period":"Q02","value":"176.821"}]}]}}
        r=parse_eci(raw,dt.date(2026,12,23))
        self.assertEqual(r["annual_pct"],3.1);self.assertEqual(r["period"],"September 2026")
        wrong=copy.deepcopy(raw);wrong["Results"]["series"][0]["seriesID"]="other"
        with self.assertRaises(ValueError):parse_eci(wrong)
        wrong=copy.deepcopy(raw);wrong["Results"]["series"][0]["data"].pop(1)
        with self.assertRaises(ValueError):parse_eci(wrong)
    def test_current_snapshot_and_corruption(self):
        report=audit(BASE)
        self.assertNotEqual(report["status"],"failed");self.assertEqual(report["coverage"]["occupations"],len(json.loads((BASE/"meta.json").read_text())["occupations"]))
        self.assertGreater(report["coverage"]["pay_rows"],0)
        with tempfile.TemporaryDirectory() as tmp:
            stage=Path(tmp)/"copy";shutil.copytree(BASE,stage)
            path=stage/"pay"/"17-2011.json";p=json.loads(path.read_text())
            p["rows"][0][5]=1
            path.write_text(json.dumps(p))
            r=audit(stage,BASE);self.assertEqual(r["status"],"failed");self.assertTrue(any("percentile" in e or "metadata" in e for e in r["errors"]))
if __name__=="__main__":unittest.main()
