import base64,json,os,tempfile,unittest
from pathlib import Path
from fastapi.testclient import TestClient
from server import create_app

ORIGIN="https://example.invalid"
TOKEN="A"*48
AUTH={"Authorization":"Bearer "+TOKEN,"Origin":ORIGIN}
def envelope(fill=b"X"):
    b=lambda x:base64.b64encode(x).decode()
    return json.dumps({"format":"emi-encrypted-workspace","version":1,"kdf":"PBKDF2-SHA256","iterations":600000,"cipher":"AES-256-GCM","salt":b(b"0"*16),"iv":b(b"1"*12),"ciphertext":b(fill*48)})
class VaultTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.db=Path(self.tmp.name)/"vault.sqlite"
        self.api=TestClient(create_app(TOKEN,self.db,[ORIGIN]))
    def tearDown(self):
        self.api.close();self.tmp.cleanup()
    def test_auth_and_cors(self):
        self.assertEqual(self.api.get("/v1/vault").status_code,401)
        self.assertEqual(self.api.get("/v1/vault",headers={**AUTH,"Origin":"https://other.invalid"}).status_code,403)
        r=self.api.options("/v1/vault",headers={"Origin":ORIGIN,"Access-Control-Request-Method":"PUT","Access-Control-Request-Headers":"authorization,content-type"})
        self.assertEqual(r.status_code,200);self.assertEqual(r.headers["access-control-allow-origin"],ORIGIN)
    def test_revision_and_persistence(self):
        self.assertEqual(self.api.get("/v1/vault",headers=AUTH).json(),{"revision":0,"envelope":None})
        r=self.api.put("/v1/vault",headers=AUTH,json={"expected_revision":0,"envelope":envelope()})
        self.assertEqual(r.json(),{"revision":1})
        r=self.api.put("/v1/vault",headers=AUTH,json={"expected_revision":0,"envelope":envelope(b"Y")})
        self.assertEqual(r.status_code,409)
        again=TestClient(create_app(TOKEN,self.db,[ORIGIN]))
        self.assertEqual(again.get("/v1/vault",headers=AUTH).json(),{"revision":1,"envelope":envelope()})
        self.assertEqual(again.get("/v1/vault",headers=AUTH).headers["cache-control"],"no-store")
        self.assertEqual(os.stat(self.db).st_mode&0o777,0o600)
        again.close()
    def test_delete_keeps_revision_and_rejects_stale_push(self):
        self.api.put("/v1/vault",headers=AUTH,json={"expected_revision":0,"envelope":envelope()})
        self.assertEqual(self.api.request("DELETE","/v1/vault",headers=AUTH,json={"expected_revision":0}).status_code,409)
        self.assertEqual(self.api.request("DELETE","/v1/vault",headers=AUTH,json={"expected_revision":1}).json(),{"revision":2})
        self.assertEqual(self.api.get("/v1/vault",headers=AUTH).json(),{"revision":2,"envelope":None})
        self.assertEqual(self.api.put("/v1/vault",headers=AUTH,json={"expected_revision":1,"envelope":envelope()}).status_code,409)
    def test_reject_plaintext_or_malformed(self):
        for raw in ("secret client project",json.dumps({"version":1,"projects":[]}),envelope().replace("600000","1")):
            self.assertEqual(self.api.put("/v1/vault",headers=AUTH,json={"expected_revision":0,"envelope":raw}).status_code,400)
        self.assertEqual(self.api.get("/v1/vault",headers=AUTH).json()["revision"],0)
    def test_requires_token_and_explicit_origin(self):
        with self.assertRaises(RuntimeError):create_app("bad",self.db,[ORIGIN])
        with self.assertRaises(RuntimeError):create_app(TOKEN,self.db,["*"])
if __name__=="__main__":unittest.main()
