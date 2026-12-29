# Date Window Matrix

To check several date ranges for one trip, use an Actions matrix. Don't add date-range support to the agent; it takes one `DEPART_DATE`/`RETURN_DATE` pair.

```yaml
strategy:
  fail-fast: false # one failed window doesn't cancel the rest
  max-parallel: 1  # don't hit SerpApi in parallel
  matrix:
    window:
      - { depart: "2027-08-28", ret: "2027-09-19" }
      - { depart: "2027-09-01", ret: "2027-09-23" }
# in the agent step's env:
DEPART_DATE: ${{ matrix.window.depart }}
RETURN_DATE: ${{ matrix.window.ret }}
```

- Each window is a separate job: its own searches and its own Telegram message
- Default, not absolute: reconsider if windows must be compared in one message

Why: no new code, windows are isolated, adding one is a single line.
