# Engineering Offer Competitiveness Checker

**Try it: [engineering-offer-checker.streamlit.app](https://engineering-offer-checker.streamlit.app)**

**The question I get asked:** "Is our offer competitive?"

Pick an engineering role, a metro and a base salary. The app estimates where that salary lands in the local pay distribution ("This offer is at the 31st percentile for civil engineers in Phoenix, AZ"), shows how far it is from the median, and ranks the metros where the same offer would be most and least competitive.

- **Experience level (optional):** compares the offer with the pay band a competitive offer typically targets at that level, and says how much it would take to reach it.
- **Shareable links:** the page address updates with your inputs, so a specific check can be sent as a link.
- **Small-sample flag:** warns when few people hold the role in a metro and BLS estimates are less precise.

Covers 12 roles across 388 metros plus national: civil, mechanical, electrical, electronics, industrial, environmental and aerospace engineers; engineers (all other); architectural & engineering managers; civil engineering technologists; and architectural/civil and mechanical drafters.

## How it works
- **Data:** BLS Occupational Employment and Wage Statistics (OEWS), May 2025. BLS publishes annual pay at the 10th, 25th, 50th, 75th and 90th percentiles for each occupation and metro.
- **Percentile estimate:** interpolated between those five points on a log scale. Offers outside the 10th–90th range are reported as "below the 10th" or "above the 90th," because BLS publishes nothing beyond them.
- **Experience bands (rule of thumb, not BLS data):** entry 10th–25th, intermediate 25th–50th, senior 50th–75th, lead/principal 75th–90th percentile.
- **Aging to today:** BLS figures are for May of the survey year. A slider scales them forward at an assumed annual wage growth rate (default 3.5%; set it to 0 to use published figures).

## Limits
- **Base pay only.** OEWS excludes bonuses, benefits and equity.
- **All experience levels pooled.** A 25th-percentile offer may be fine for an entry-level hire and weak for a senior one.
- **Not a compensation study.** Licensure (PE), clearances, specialty and industry can move pay well outside these ranges.

## Code
- `pay_math.py` holds the percentile math as plain functions; `app.py` is the Streamlit interface.
- `test_pay_math.py` checks that published percentiles map exactly, that estimates are monotonic and invert cleanly, that nothing is invented outside the 10th–90th range, and that top-coded data are handled. Run `pytest tools/offer-checker` (`pip install pytest`).

## Run locally
From the repo root:
```
pip install -r tools/offer-checker/requirements.txt
streamlit run tools/offer-checker/app.py
```

## Update the data
After a new BLS release, run `01-engineering-shortage/01_pull_oews.py`, then:
```
python tools/offer-checker/prepare_data.py
```
This rewrites `oews_engineering_pay.csv`, the small file the app reads.

## Deployment
Hosted free on Streamlit Community Cloud at https://engineering-offer-checker.streamlit.app. It redeploys automatically when `main` is pushed.
