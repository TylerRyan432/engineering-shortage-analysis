# Engineering Market Intelligence (website)

A static website (no server) for pricing engineering, technician and construction roles from public federal data.
Pages: Price a role, Check an offer, Compare locations, Client report (PDF in the browser), Methodology.

- `index.html`, `css/`, `js/`: the site. Plain JavaScript modules, no build step.
- `js/math.js`: the pay math, ported from `tools/offer-checker/pay_math.py` and checked to give identical results.
- `data/`: JSON built from BLS OEWS (May), DOL LCA disclosure data, Census Gazetteer and BEA RPP.
- `vendor/`: d3, topojson-client, us-atlas state outlines and jsPDF, with their licenses. Nothing loads from other sites.
- `build/build_data.py`: rebuilds `data/` from the raw files in `data/raw` (run from the repo root, yearly after BLS publishes in spring).

Client details typed into the Client report page stay in that browser tab (sessionStorage). They are never put in links,
sent anywhere or committed.

Hosted with GitHub Pages from the `gh-pages` branch (a copy of this folder without `build/`).
Preview locally: `cd site && python3 -m http.server` then open http://localhost:8000.
