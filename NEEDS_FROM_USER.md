# Needs from user

## 1. OpenAQ API key (optional for now, needed only to list low-cost sensors / licence metadata)
Not blocking: the ground-truth station was downloaded from OpenAQ's public S3 archive without a key.
1. Go to https://explore.openaq.org/register and create a free account (verify email).
2. Open https://explore.openaq.org/account and copy your API key.
3. In the project folder, copy `.env.example` to `.env` and set `OPENAQ_API_KEY=<your key>`. Do not paste the key in chat; `.env` is gitignored.
Free limits (docs.openaq.org/using-the-api/rate-limits): 60 requests/min, 2,000/hour.

## 2. Gate 1 decisions (see STATUS.md)
- Confirm GO / NARROW.
- Confirm test window 2024-07-01 → 2025-02-18.
- Confirm suspect low-value days (reports/audit/openaq8664_usdp_lahore_suspect_low_days.csv) are marked invalid in Stage 2.
