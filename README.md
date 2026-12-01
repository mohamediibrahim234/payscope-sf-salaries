# 💰 PayScope — San Francisco Salary Estimator

Type any San Francisco city job title and get an **estimated total yearly pay**, the **real pay range** people in that
job earned, the pay breakdown, the trend over 2011–2014 and jobs that pay about the same — over a live
**three.js 3D night skyline** where your salary rises as a glowing tower.

![PayScope hero](docs/images/hero.png)

![estimate](docs/images/estimate.png)

## Highlights

- **Honest model:** predicts pay from **job title + year** only (see *the leakage fix* below).
  TargetEncoder + HistGradientBoosting — **test R² 0.696**, beating per-job average (0.694) and median (0.671) baselines.
- **1,528 jobs** after merging 2,154 raw title spellings (`POLICE OFFICER III` = `Police Officer 3`).
- **Fuzzy search:** autocomplete + "did you mean…?" for misspelled titles.
- **Real ranges:** p10 / p25 / median / p75 / p90 for every job, plus base / overtime / other / benefits breakdown.
- **3D background:** night city with lit windows, a red suspension bridge, drifting gold coins and a salary tower
  whose height and colour follow each estimate.
- **Production-ready API:** FastAPI + Pydantic validation, `/health`, OpenAPI docs at `/docs`, Docker image, tests.

| Model honesty & best-paid jobs | Mobile |
|---|---|
| ![insights](docs/images/insights.png) | <img src="docs/images/mobile.png" width="260" /> |

## ⚠️ The leakage fix
The first version of the notebook predicted `TotalPay` from `BasePay + OvertimePay + OtherPay + Benefits`, and every
model scored **R² = 1.00**. In this dataset `TotalPay` is *exactly* `BasePay + OvertimePay + OtherPay` (100% of rows,
to the cent), so the model only learned an addition. PayScope uses only what you know before you are paid — the job
and the year — and shows the real spread so the estimate is never over-sold.

## Project structure

```
PayScope-SF-Salaries/
├── app/                 FastAPI service (main.py, model.py, schemas.py, config.py, launcher.py)
├── static/              web UI: index.html, style.css, app.js, scene.js (three.js city), vendor/three.js
├── model/               salary_model.joblib, metadata.json, jobs.json  (created by scripts/train.py)
├── data/                Salaries.csv  (148,654 rows, SF public payroll 2011-2014)
├── notebooks/           sf_salaries_analysis.ipynb  (cleaning, EDA, leakage demo, modeling — fully executed)
├── scripts/             train.py (retrain + export), capture_screenshots.py
├── tests/               API tests (pytest)
├── Dockerfile           ready for Hugging Face Spaces / Render / Railway / any Docker host
└── run.bat              one-click local run on Windows
```

## Run it

**Windows (one click):** double-click `run.bat` — it creates `.venv`, installs requirements, starts the server and opens the browser.

**Any OS:**
```bash
python -m venv .venv && source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
Open http://127.0.0.1:8000 (UI) or http://127.0.0.1:8000/docs (API).

**Docker:**
```bash
docker build -t payscope .
docker run -p 7860:7860 payscope
```

### Deploy live (Render, free)
[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/mohamediibrahim234/payscope-sf-salaries)

`render.yaml` runs the real FastAPI server from the Dockerfile on Render's free plan (health check on `/health`,
auto-deploy on every push). Free instances sleep after ~15 min without traffic; the first request then takes ~1 min.

The same image also runs on Hugging Face Docker Spaces (`python scripts/deploy_hf_space.py`, needs HF PRO),
Railway, Koyeb or any Docker host — it listens on `$PORT` (default 7860) as a non-root user.

## API

| Method | Path | Description |
|---|---|---|
| GET | `/health` | status + model name + test R² |
| GET | `/api/meta` | metrics vs baselines, city-wide stats, best-paid jobs |
| GET | `/api/jobs?q=nurse&limit=10` | job title search (substring + fuzzy) |
| POST | `/api/predict` | `{job_title, year}` → estimate, range, breakdown, trend, similar jobs (404 + suggestions for unknown titles) |

```bash
curl -X POST http://127.0.0.1:8000/api/predict -H "Content-Type: application/json" \
     -d '{"job_title": "Registered Nurse", "year": 2014}'
```

## Model

| Approach (job title + year) | Test R² | MAE |
|---|---|---|
| **TargetEncoder + HistGradientBoosting** | **0.696** | **$18,979** |
| Baseline: average pay of the job | 0.694 | $19,051 |
| Baseline: median pay of the job | 0.671 | $17,870 |
| Same model on log(pay) (rejected) | 0.629 | $22,669 |

Pay within one job varies a lot (part-time, partial years, overtime), so ~0.70 is close to the ceiling for these inputs —
which is why the UI always shows the job's real 25th–75th percentile range next to the estimate.

**Retrain:** `pip install -r requirements-dev.txt && python scripts/train.py`
**Tests:** `pytest`

## Cleaning steps
- Dropped `Notes`, `Status` (100% empty) and `Agency` (always "San Francisco").
- `OvertimePay` / `OtherPay` missing → 0; rows with no `BasePay` or with `TotalPay ≤ 0` removed (686 rows, 148,654 → 147,968).
- Job titles normalised (case, spacing, roman numerals) → 1,528 jobs.
- `Benefits` was not published for 2011 — kept as missing and not used as a feature.

---
Built with scikit-learn, FastAPI and three.js. Data: San Francisco employee compensation (public records, 2011–2014).
