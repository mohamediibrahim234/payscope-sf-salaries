"""Request / response models."""
from pydantic import BaseModel, ConfigDict, Field


class SalaryRequest(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={"example": {"job_title": "Registered Nurse", "year": 2014}},
    )

    job_title: str = Field(..., min_length=2, max_length=120, description="Job title (any spelling/case)")
    year: int = Field(2014, ge=2011, le=2014, description="Pay year covered by the data (2011-2014)")


class JobSummary(BaseModel):
    title: str
    median: int
    count: int


class SalaryResponse(BaseModel):
    job_title: str
    year: int
    predicted_total_pay: float
    range_p25: int
    range_p75: int
    p10: int
    p90: int
    job_median: int
    employees: int
    city_median: int
    vs_city_pct: float
    city_percentile: float
    breakdown: dict[str, int]
    by_year: dict[str, int]
    similar_jobs: list[JobSummary]


class HealthResponse(BaseModel):
    app: str
    status: str
    model_loaded: bool
    model: str | None = None
    test_r2: float | None = None
