# SerpApi Quota

Before setting a cron, calculate monthly searches and write the result in the workflow's header comment.

```
searches/month = destinations × windows × 2 × runs/month
                 (2 = outbound + return lookup, the maximum)

1 destination × 6 windows × 2 × ~15.5 runs (every other day) ≈ 186
```

- Free quota: 250/month, shared by **all** monitors using the same `SERPAPI_KEY`
- Adding a monitor: sum every active workflow, not just the new one
- Over quota: reduce cron frequency first, then cut destinations or windows
- Manual runs (`workflow_dispatch`) and local runs count too
