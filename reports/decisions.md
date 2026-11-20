# Decisions log

One line per decision: date | decision | reason.

- 2026-11-20 | Python 3.14.8 venv instead of 3.11 | Only 3.14 installed; all pinned deps install and import cleanly. Owner approved.
- 2026-11-20 | Makefile targets delegate to `run.py` | `make` is not installed on the owner's Windows machine; `python run.py <target>` is the equivalent.
- 2026-11-20 | Timezone = Asia/Karachi (UTC+5, no DST) for all series | One zone avoids silent UTC/local misalignment; sources are converted on load.
- 2026-11-20 | Local git only; no remote push | Owner will create the GitHub repo later.
