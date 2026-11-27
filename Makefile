# All targets delegate to run.py so Windows users without `make` can run: python run.py <target>
PY ?= python

.PHONY: setup download audit features baselines models intervals analysis final report explain export webdata web serve all test

setup:     ; $(PY) -m pip install -r requirements.txt
download:  ; $(PY) run.py download
audit:     ; $(PY) run.py audit
features:  ; $(PY) run.py features
baselines: ; $(PY) run.py baselines
models:    ; $(PY) run.py models
intervals: ; $(PY) run.py intervals
analysis:  ; $(PY) run.py analysis
final:     ; $(PY) run.py final
report:    ; $(PY) run.py report
explain:   ; $(PY) run.py explain
export:    ; $(PY) run.py export
webdata:   ; $(PY) run.py webdata
web:       ; cd web && npm ci && npm run build
serve:     ; $(PY) -m uvicorn app.main:app --port 8000
test:      ; $(PY) -m pytest -q
all: download audit features baselines models intervals analysis
