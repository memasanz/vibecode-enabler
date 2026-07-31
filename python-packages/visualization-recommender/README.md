# Visualization Recommender

A dependency-free Python 3.12+ package that turns a generic dataset profile into
deterministic, ranked, and explainable visualization proposals.

It recommends KPI, time-series line, sorted bar, histogram, funnel, heatmap,
scatter, and table views. Every proposal includes confidence, rationale,
required transformations, warnings, rendering limits, an accessible equivalent
table, and declarative Apache ECharts options. Options contain JSON values only:
the package never emits JavaScript callbacks or executable formatters.

Each proposal also includes a declarative `composer` contract for React
frontends: component role and stable ID, structured title, data bindings,
filter and interaction capabilities, responsive grid hints, KPI number
formatting, and explicit chart/table pairing. The package emits metadata only;
it does not generate JSX or other executable frontend code.

## Profile contract

The input is a JSON object with `name`, `row_count`, and non-empty `columns`.
Each column requires `name` and `data_type`. Optional metadata improves
confidence and selection:

```json
{
  "name": "Sales",
  "row_count": 12000,
  "columns": [
    {
      "name": "closed_at",
      "data_type": "date",
      "semantic_type": "temporal",
      "distinct_count": 730,
      "null_count": 0
    },
    {
      "name": "revenue",
      "data_type": "number",
      "semantic_type": "measure",
      "minimum": 0,
      "maximum": 2500000
    }
  ]
}
```

Aliases `dataset_name`/`rows`/`fields` and `field`/`type`/`dtype`/`role` are
accepted for integration with generic profilers. Funnel proposals require both
a stage field (`semantic_type: "stage"`) and a separate order field
(`semantic_type: "order"`).

The ECharts `dataset.source` is intentionally empty. Apply each proposal's
`required_transformations`, insert the resulting rows into `dataset.source`,
and render the supplied options without evaluating code.

## Install and use

```powershell
cd python-packages\visualization-recommender
python -m pip install -e .
visualization-recommender tests\fixtures\sales_profile.json --top-k 5
```

Python API:

```python
from visualization_recommender import recommend

result = recommend(profile, top_k=5)
```

## Test

```powershell
python -m pip install -e ".[dev]"
python -m pytest
```
