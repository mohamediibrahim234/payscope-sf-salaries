"""Loads the trained pipeline + per-job table, resolves job titles and builds a full estimate."""
import bisect
import difflib
import json
import re
from pathlib import Path

import joblib
import pandas as pd

_ROMAN = {"i": "1", "ii": "2", "iii": "3", "iv": "4", "v": "5", "vi": "6"}


def normalize_title(title: str) -> str:
    """Must match scripts/train.py: 'POLICE OFFICER III' -> 'police officer 3'."""
    t = re.sub(r"[^a-z0-9&/,\-() ]+", " ", str(title).lower())
    t = re.sub(r"\s+", " ", t).strip()
    return " ".join(_ROMAN.get(w, w) for w in t.split(" "))


class UnknownJobError(LookupError):
    def __init__(self, title: str, suggestions: list[str]):
        super().__init__(title)
        self.title = title
        self.suggestions = suggestions


class SalaryModel:
    def __init__(self, model_path: Path, metadata_path: Path, jobs_path: Path):
        self.pipeline = joblib.load(model_path)
        self.metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
        self.jobs: list[dict] = json.loads(jobs_path.read_text(encoding="utf-8"))  # sorted by headcount
        self.by_key = {j["key"]: j for j in self.jobs}
        self._keys = list(self.by_key)
        # every employee's job median, weighted by headcount -> city percentile of a pay value
        self._city_curve = sorted((j["median"], j["count"]) for j in self.jobs)
        self._city_total = sum(c for _, c in self._city_curve)
        self._city_vals = [m for m, _ in self._city_curve]
        self._city_cum = []
        running = 0
        for _, c in self._city_curve:
            running += c
            self._city_cum.append(running)

    # ---------- lookup ----------
    def search(self, query: str, limit: int = 12) -> list[dict]:
        q = normalize_title(query)
        if not q:
            hits = self.jobs[:limit]
        else:
            words = q.split()
            hits = [j for j in self.jobs if all(w in j["key"] for w in words)]
            if len(hits) < limit:
                extra = difflib.get_close_matches(q, self._keys, n=limit, cutoff=0.55)
                seen = {j["key"] for j in hits}
                hits += [self.by_key[k] for k in extra if k not in seen]
        return [{"title": j["title"], "median": j["median"], "count": j["count"]} for j in hits[:limit]]

    def resolve(self, title: str) -> dict:
        key = normalize_title(title)
        if key in self.by_key:
            return self.by_key[key]
        suggestions = [self.by_key[k]["title"] for k in difflib.get_close_matches(key, self._keys, n=5, cutoff=0.5)]
        raise UnknownJobError(title, suggestions)

    def _city_percentile(self, value: float) -> float:
        i = bisect.bisect_right(self._city_vals, value)
        below = self._city_cum[i - 1] if i else 0
        return round(100.0 * below / self._city_total, 1)

    def _similar(self, job: dict, n: int = 5) -> list[dict]:
        pool = [j for j in self.jobs if j["count"] >= 20 and j["key"] != job["key"]]
        pool.sort(key=lambda j: abs(j["median"] - job["median"]))
        return [{"title": j["title"], "median": j["median"], "count": j["count"]} for j in pool[:n]]

    # ---------- prediction ----------
    def predict(self, title: str, year: int) -> dict:
        job = self.resolve(title)
        frame = pd.DataFrame([{"JobKey": job["key"], "Year": year}])
        pred = max(0.0, float(self.pipeline.predict(frame)[0]))
        city_median = self.metadata["city"]["median_total_pay"]
        return {
            "job_title": job["title"],
            "year": year,
            "predicted_total_pay": round(pred, 2),
            "range_p25": job["p25"],
            "range_p75": job["p75"],
            "p10": job["p10"],
            "p90": job["p90"],
            "job_median": job["median"],
            "employees": job["count"],
            "city_median": city_median,
            "vs_city_pct": round(100.0 * (pred - city_median) / city_median, 1),
            "city_percentile": self._city_percentile(pred),
            "breakdown": job["breakdown"],
            "by_year": {str(k): v for k, v in job["by_year"].items()},
            "similar_jobs": self._similar(job),
        }
