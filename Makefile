# All targets delegate to run.py so Windows users without `make` can run: python run.py <target>
PY ?= python

.PHONY: setup download audit features baselines models intervals analysis final report all test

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
test:      ; $(PY) -m pytest -q
all: download audit features baselines models intervals analysis
