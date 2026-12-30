# Progress

Updated: 2026-12-30. Specification: [spec.md](spec.md)

Times are rough. "Build" is Claude's working time, including tests. "Owner" is hands-on time.

| # | Step | Status | Build | Owner |
| --- | --- | --- | --- | --- |
| **0** | **Base** | | | |
| 0.1 | Honeymoon monitor on GitHub | ✅ Done | | |
| 0.2 | Shekel prices, friendlier messages, matching return flight | ✅ Done | | |
| 0.3 | SerpApi allowance and real response checked | ✅ Done | | |
| 0.4 | Cloudflare account | ✅ Done | | |
| 0.5 | Honeymoon messages arrive in Telegram | ✅ Done | | |
| **1** | **Bot** | | | |
| 1.1 | Project security: logs, workflow access, packages (layer 1) | ⏳ Code done. Owner: secret scanning, two-step login | | 10 min |
| 1.2 | Search code takes settings as arguments ([details](step-1.2-search-code.md)) | ✅ Done | | |
| 1.3 | Commands, and source folders by role | ✅ Done | | |
| 1.4 | Database and Worker, with bot security (layer 2) | ✅ Done | | |
| 1.5 | Deploy: login, secrets, connect Telegram, honeymoon monitor back to weekly | ⬜ Next | ~10 min | 30 min |
| 1.6 | Live test with a second person | ⬜ | ~10 min | 20 min |
| 1.7 | Docs | ⬜ | ~5 min | |
| 1.8 | Honeymoon monitor moves from GitHub Actions to Cloudflare | ⬜ | ~10 min | 5 min |
| 1.9 | Flexible trip length: find the cheapest number of days | ⬜ | ~15 min | 5 min |
| **2** | **Flight page** | | | |
| 2.1 | Ranking and `/style` | ⬜ | ~10 min | |
| 2.2 | Page security middleware (layer 3) | ⬜ | ~10 min | |
| 2.3 | Page: mock-up for approval, then build | ⬜ | ~15 min | 10 min |
| 2.4 | Link in messages, live test, docs | ⬜ | ~10 min | 10 min |
| **Later** | **Only when needed** | | | |
| 3.1 | Sign-in and permissions (layer 4), if the page allows changes | ⬜ | Not estimated | |

**Total left for phases 1 and 2:** about 2 hours of build and 1.5 hours from the owner, plus time to review before each push.

**Waiting that can't be shortened:**

- 3 to 4 days to see an automatic search arrive
- 2 to 3 weeks before the price graph shows anything useful
