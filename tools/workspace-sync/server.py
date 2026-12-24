"""Single-tenant opaque encrypted workspace vault, for approved private infrastructure.

Run behind an HTTPS reverse proxy with tight request limits and rate limiting.
No server-side decryption; no plaintext/candidate records or web app analytics.
"""
from __future__ import annotations
import base64
import binascii
import hmac
import json
import os
import re
import sqlite3
from pathlib import Path
from urllib.parse import urlsplit
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

MAX_ENVELOPE = 7_000_000
MAX_REQUEST = MAX_ENVELOPE + 4096
TOKEN_PATTERN = re.compile(r"[A-Za-z0-9_-]{32,128}\Z")

def valid_origin(origin: str) -> bool:
    p = urlsplit(origin)
    return bool(p.netloc and not p.username and not p.password and not p.path and not p.query and not p.fragment and
                (p.scheme == "https" or (p.scheme == "http" and p.hostname in ("localhost", "127.0.0.1", "::1"))))

def validate_envelope(raw: str) -> None:
    if not isinstance(raw, str) or len(raw.encode("utf-8")) > MAX_ENVELOPE:
        raise HTTPException(400, "Invalid envelope size")
    try:
        e = json.loads(raw)
        if not isinstance(e, dict) or e.get("format") != "emi-encrypted-workspace" or e.get("version") != 1 or e.get("cipher") != "AES-256-GCM" or e.get("kdf") != "PBKDF2-SHA256" or e.get("iterations") != 600_000:
            raise ValueError("format")
        if set(e) != {"format","version","cipher","kdf","iterations","salt","iv","ciphertext"}:
            raise ValueError("unexpected fields")
        for k, minimum, maximum in (("salt",16,16),("iv",12,12),("ciphertext",17,5_000_016)):
            s = e[k]
            if not isinstance(s,str) or len(s) > 4*((maximum+2)//3):
                raise ValueError("length")
            b = base64.b64decode(s, validate=True)
            if not minimum <= len(b) <= maximum or base64.b64encode(b).decode() != s:
                raise ValueError("encoding")
    except (ValueError, TypeError, KeyError, binascii.Error) as exc:
        raise HTTPException(400, "Invalid encrypted envelope") from exc

def create_app(token: str | None = None, database: Path | str | None = None, origins: list[str] | None = None) -> FastAPI:
    token = token if token is not None else os.environ.get("EMI_VAULT_TOKEN", "")
    if not TOKEN_PATTERN.fullmatch(token):
        raise RuntimeError("Set EMI_VAULT_TOKEN to a strong randomly generated 32–128 character URL-safe access token.")
    if database is None and not os.environ.get("EMI_VAULT_DB"):
        raise RuntimeError("Set EMI_VAULT_DB to a private durable database path outside the repository and web root.")
    db = Path(database or os.environ["EMI_VAULT_DB"]).expanduser().resolve()
    origins = origins if origins is not None else [x.strip() for x in os.environ.get("EMI_ALLOWED_ORIGINS","").split(",") if x.strip()]
    if not origins or not all(valid_origin(o) for o in origins):
        raise RuntimeError("Set explicit approved EMI_ALLOWED_ORIGINS; HTTPS except local test origins; no wildcard.")
    db.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    # Create the DB with owner-only permissions, before SQLite opens it.
    fd = os.open(db, os.O_CREAT | os.O_RDWR, 0o600)
    os.close(fd)
    os.chmod(db, 0o600)
    def connect():
        return sqlite3.connect(db,timeout=10)
    with connect() as c:
        c.execute("CREATE TABLE IF NOT EXISTS vault (id INTEGER PRIMARY KEY CHECK (id=1), revision INTEGER NOT NULL, envelope TEXT)")
        c.execute("INSERT OR IGNORE INTO vault VALUES (1,0,NULL)")
    app=FastAPI(title="Encrypted workspace vault",docs_url=None,redoc_url=None,openapi_url=None)
    app.add_middleware(CORSMiddleware,allow_origins=origins,allow_methods=["GET","PUT","DELETE"],allow_headers=["Authorization","Content-Type"],allow_credentials=False)
    def authorize(request: Request):
        if request.headers.get("origin") and request.headers["origin"] not in origins:
            raise HTTPException(403,"Origin not permitted")
        supplied=request.headers.get("authorization","")
        if len(supplied)>140 or not hmac.compare_digest(supplied.encode(),("Bearer "+token).encode()):
            raise HTTPException(401,"Unauthorized")
    def result(**kwargs):
        return JSONResponse(kwargs,headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"})
    @app.get("/v1/vault")
    def read(request: Request):
        authorize(request)
        with connect() as c:
            revision,envelope=c.execute("SELECT revision,envelope FROM vault WHERE id=1").fetchone()
        return result(revision=revision,envelope=envelope)
    @app.put("/v1/vault")
    async def write(request: Request):
        authorize(request)
        n=request.headers.get("content-length")
        if n and (not n.isdigit() or int(n)>MAX_REQUEST):
            raise HTTPException(413,"Request too large")
        data=bytearray()
        async for chunk in request.stream():
            if len(data)+len(chunk)>MAX_REQUEST:
                raise HTTPException(413,"Request too large")
            data.extend(chunk)
        try:
            payload=json.loads(data)
            if not isinstance(payload,dict) or set(payload)!={"expected_revision","envelope"}:
                raise ValueError("payload")
            expected=payload["expected_revision"]
            if type(expected) is not int or not 0<=expected<2**53-1:
                raise ValueError("revision")
        except (ValueError,UnicodeDecodeError,TypeError) as e:
            raise HTTPException(400,"Invalid request") from e
        envelope=payload["envelope"]
        validate_envelope(envelope)
        # One transaction and compare-and-swap prevents concurrent device overwrites.
        with connect() as c:
            c.execute("BEGIN IMMEDIATE")
            revision=c.execute("SELECT revision FROM vault WHERE id=1").fetchone()[0]
            if expected!=revision:
                raise HTTPException(409,"Revision conflict")
            c.execute("UPDATE vault SET revision=?,envelope=? WHERE id=1",(revision+1,envelope))
        return result(revision=revision+1)
    @app.delete("/v1/vault")
    async def delete(request: Request):
        authorize(request)
        data=bytearray()
        async for chunk in request.stream():
            if len(data)+len(chunk)>4096:raise HTTPException(413,"Request too large")
            data.extend(chunk)
        try:
            payload=json.loads(data)
            if not isinstance(payload,dict) or set(payload)!={"expected_revision"}:raise ValueError("payload")
            expected=payload["expected_revision"]
            if type(expected) is not int or not 0<=expected<2**53-1:raise ValueError("revision")
        except (ValueError,UnicodeDecodeError,TypeError) as e:
            raise HTTPException(400,"Invalid request") from e
        with connect() as c:
            c.execute("PRAGMA secure_delete=ON")
            c.execute("BEGIN IMMEDIATE")
            revision=c.execute("SELECT revision FROM vault WHERE id=1").fetchone()[0]
            if expected!=revision:raise HTTPException(409,"Revision conflict")
            # Preserve increasing revision so another device cannot recreate stale state.
            c.execute("UPDATE vault SET revision=?,envelope=NULL WHERE id=1",(revision+1,))
        return result(revision=revision+1)
    return app
