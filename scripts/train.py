"""Train the San Francisco salary model and export everything the app needs.

    python scripts/train.py

Why not the original features?
  The first version of the notebook predicted TotalPay from BasePay + OvertimePay + OtherPay.
  TotalPay is literally the sum of those three columns, so every model scored R2 = 1.00 - it
  learned an addition, not a salary. This version predicts pay from what you actually know
  *before* you are paid: the job title and the year.

Writes:
  model/salary_model.joblib - fitted scikit-learn pipeline (predicts TotalPay in USD)
  model/metadata.json       - metrics, baseline comparison, city-wide stats
  model/jobs.json           - per-job stats (percentiles, pay breakdown, yearly medians)
"""
from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import sklearn
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.metrics import mean_absolute_error, median_absolute_error, r2_score
from sklearn.model_selection import KFold, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import TargetEncoder

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "Salaries.csv"
MODEL_DIR = ROOT / "model"
SEED = 42
FEATURES = ["JobKey", "Year"]
TARGET = "TotalPay"
PAY_PARTS = ["BasePay", "OvertimePay", "OtherPay", "Benefits"]

_ROMAN = {"i": "1", "ii": "2", "iii": "3", "iv": "4", "v": "5", "vi": "6"}


def normalize_title(title: str) -> str:
    """'POLICE OFFICER III' and 'Police Officer 3' -> 'police officer 3'."""
    t = re.sub(r"[^a-z0-9&/,\-() ]+", " ", str(title).lower())
    t = re.sub(r"\s+", " ", t).strip()
    return " ".join(_ROMAN.get(w, w) for w in t.split(" "))


def load_data(path: Path = DATA) -> pd.DataFrame:
    df = pd.read_csv(path, low_memory=False)
    df = df.drop(columns=["Notes", "Status", "Agency"], errors="ignore")
    for col in PAY_PARTS + ["TotalPay", "TotalPayBenefits"]:
        df[col] = pd.to_numeric(df[col], errors="coerce")
    df[["OvertimePay", "OtherPay"]] = df[["OvertimePay", "OtherPay"]].fillna(0)
    df = df.dropna(subset=["BasePay"])  # 609 rows with no base pay at all
    df = df[df["TotalPay"] > 0].copy()  # zero / negative pay rows are corrections, not salaries
    df["JobKey"] = df["JobTitle"].map(normalize_title)
    return df.reset_index(drop=True)


def build_model() -> Pipeline:
    # TargetEncoder turns each of the ~1.5k job titles into a (cross-fitted) pay level;
    # the boosted trees then learn how that level moves across years.
    # (A log-target variant was tested in the notebook: it scored lower, R2 ~0.63.)
    pre = ColumnTransformer(
        [("job", TargetEncoder(target_type="continuous", cv=KFold(5, shuffle=True, random_state=SEED)),
          ["JobKey"])],
        remainder="passthrough",  # Year
    )
    return Pipeline([
        ("pre", pre),
        ("hgb", HistGradientBoostingRegressor(max_iter=300, learning_rate=0.08, random_state=SEED)),
    ])


def display_name(titles: pd.Series) -> str:
    """Pick a readable title: prefer the mixed-case spelling over ALL CAPS."""
    counts = titles.value_counts()
    mixed = [t for t in counts.index if not t.isupper()]
    if mixed:
        return mixed[0].strip()
    title = counts.index[0].title()  # ALL CAPS -> Title Case, but keep roman numerals upper
    return re.sub(r"\b(Ii|Iii|Iv|Vi|Vii|Viii|Ix|Xi)\b", lambda m: m.group(0).upper(), title).strip()


def job_table(df: pd.DataFrame) -> list[dict]:
    rows = []
    for key, g in df.groupby("JobKey"):
        pay = g["TotalPay"]
        parts = g[PAY_PARTS].mean()
        rows.append({
            "key": key,
            "title": display_name(g["JobTitle"]),
            "count": int(len(g)),
            "p10": round(float(pay.quantile(0.10))),
            "p25": round(float(pay.quantile(0.25))),
            "median": round(float(pay.median())),
            "p75": round(float(pay.quantile(0.75))),
            "p90": round(float(pay.quantile(0.90))),
            "mean": round(float(pay.mean())),
            "breakdown": {k: round(float(v)) if pd.notna(v) else 0 for k, v in parts.items()},
            "by_year": {int(y): round(float(v)) for y, v in g.groupby("Year")["TotalPay"].median().items()},
        })
    rows.sort(key=lambda r: r["count"], reverse=True)
    return rows


def main() -> None:
    df = load_data()
    print(f"Rows after cleaning: {len(df):,}  |  unique job titles: {df['JobKey'].nunique():,} "
          f"(from {df['JobTitle'].nunique():,} raw spellings)")

    X, y = df[FEATURES], df[TARGET]
    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=SEED)

    # Baselines: "average / median pay of that job title in the training set"
    baselines = {}
    for name, agg in (("job_mean", "mean"), ("job_median", "median")):
        lookup = y_train.groupby(X_train["JobKey"]).agg(agg)
        base_pred = X_test["JobKey"].map(lookup).fillna(y_train.agg(agg))
        baselines[name] = {
            "r2": round(float(r2_score(y_test, base_pred)), 4),
            "mae": round(float(mean_absolute_error(y_test, base_pred)), 2),
            "median_ae": round(float(median_absolute_error(y_test, base_pred)), 2),
        }

    model = build_model().fit(X_train, y_train)
    pred = model.predict(X_test)
    test = {
        "r2": round(float(r2_score(y_test, pred)), 4),
        "mae": round(float(mean_absolute_error(y_test, pred)), 2),
        "median_ae": round(float(median_absolute_error(y_test, pred)), 2),
    }
    for name, b in baselines.items():
        print(f"Baseline ({name:<10}) R2={b['r2']}  MAE=${b['mae']:,.0f}")
    print(f"HistGradientBoosting   R2={test['r2']}  MAE=${test['mae']:,.0f}  MedAE=${test['median_ae']:,.0f}")

    final = build_model().fit(X, y)
    MODEL_DIR.mkdir(exist_ok=True)
    joblib.dump(final, MODEL_DIR / "salary_model.joblib", compress=3)

    jobs = job_table(df)
    (MODEL_DIR / "jobs.json").write_text(json.dumps(jobs, ensure_ascii=False), encoding="utf-8")

    by_year = df.groupby("Year")["TotalPay"].agg(["median", "mean", "count"]).round(0)
    metadata = {
        "project": "PayScope - San Francisco Salary Estimator",
        "model": "HistGradientBoostingRegressor + TargetEncoder",
        "target": TARGET,
        "features": FEATURES,
        "years": sorted(int(v) for v in df["Year"].unique()),
        "test_metrics": test,
        "baselines": baselines,
        "n_rows": int(len(df)),
        "n_jobs": int(df["JobKey"].nunique()),
        "city": {
            "median_total_pay": round(float(df["TotalPay"].median())),
            "mean_total_pay": round(float(df["TotalPay"].mean())),
            "by_year": {int(k): {kk: int(vv) for kk, vv in v.items()} for k, v in by_year.to_dict("index").items()},
        },
        "top_paid_jobs": [  # only titles with enough people to be meaningful
            {"title": j["title"], "median": j["median"], "count": j["count"]}
            for j in sorted((j for j in jobs if j["count"] >= 20), key=lambda j: j["median"], reverse=True)[:10]
        ],
        "sklearn_version": sklearn.__version__,
        "trained_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }
    (MODEL_DIR / "metadata.json").write_text(json.dumps(metadata, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Saved model + metadata + {len(jobs):,} jobs to {MODEL_DIR}")


if __name__ == "__main__":
    main()
