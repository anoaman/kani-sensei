# Kani Sensei

A focused WaniKani recovery companion. Kani Sensei turns a large review pile
into one short recommended session, while still allowing deliberate practice by
level and subject type.

The product has four user-facing areas:

- **Today** — five items a day, drilled WaniKani-style on a once-a-day schedule. See `PHASE8.md`, `PHASE9.md` for the screens, and `PHASE10.md` for how a day starts.
- **Practice** — choose a single level or range, Kanji/Vocabulary/Radicals/Mixed,
  and a 10–40 question session.
- **Progress** — recovery summary and the levels under the most pressure.
- **Read** — level readings from WaniKani's example sentences, level-band stories, a daily read, a just-right feed, listening, recall, and a Kanji Web for each level.

Ghosts, leeches, due items, and prior misses remain part of the drill engine,
but are no longer separate destinations competing for attention.

## Endpoints

| Endpoint | Method | Auth | Description |
|---|---|---|---|
| `/` | GET | public | Today — the daily set and streak |
| `/api/course` | GET/POST | public | Levels, daily set, `?action=answer`, `?action=more` |
| `/practice` | GET | public | Focused-session builder |
| `/session` | GET | public | Unified typed-recall session |
| `/progress` | GET | public | Recovery summary and level pressure |
| Legacy practice URLs | GET | public | Redirect into the simplified Practice experience |
| `/api/overview` | GET | public | Decay + Runway + practice stats |
| `/api/quiz` | POST/GET | public | Start warm-up or fetch session |
| `/api/drill` | POST/GET | public | Typed/reverse/speed drills + grading |
| `/api/inspect` | GET | public | Teaching card: components, similar kanji, sentence, audio, sentences it appears in |
| `/api/tick` | POST | `X-Cron-Secret` header | Scheduler entry point — check window, fetch WK, nudge if needed |
| `/api/telegram_webhook` | POST | Telegram IP | `/status` command — on-demand snapshot |
| `/api/sync` | GET/POST | `Authorization: Bearer` or `X-Cron-Secret` | WK → Neon sync. `?scope=catalog` refreshes the catalog and rebuilds the sentence index |
| `/read` | GET | public | Level readings, stories, today's read, the just-right feed, pasted text |
| `/read/feed` | GET | public | One sentence with a single unknown word |
| `/read/story/N` | GET | public | One level-band story. N is the start of a band: 1, 4, 7, … 58 |
| `/level/N/web` | GET | public | Kanji Web for one level |
| `/api/read` | GET/POST | public | Readings, stories, feed, search, dictation, daily read, Kanji Web (`?action=`) |
| `/api/decay` | GET | public | Decay Map — what rotted (Phase 1) |
| `/api/runway` | GET | public | Burn-down plan + recovery date (Phase 3) |

The web UI and these APIs are public. Cron endpoints check `CRON_SECRET` themselves.


## Nudge windows (WIB)

- **Morning:** 06:00–09:00
- **Lunch:** 12:00–14:00
- Outside windows → 200 no-op, no message sent

## Env vars

| Var | Purpose |
|---|---|
| `WANIKANI_API_KEY` | Read-only WaniKani personal access token |
| `TELEGRAM_BOT_TOKEN` | From @BotFather |
| `TELEGRAM_CHAT_ID` | Your Telegram chat ID (5845243960) |
| `CRON_SECRET` | Shared secret — include in cron-job.org header |
| `MINER_ENABLED` | `false` — flip to `true` when v1.1 miner is ready |
| `ANTHROPIC_API_KEY` | Unset for v1 — only needed for miner |

## Operation without a WaniKani token

The web app reads from the last successful Neon snapshot, not directly from
WaniKani. If `WANIKANI_API_KEY` is missing, expired, or rejected, Today,
Practice, Progress, saved sessions, and answer history continue to work. The UI
labels cached data and warns once it is more than 72 hours old.

Daily sync preserves the last-good snapshot instead of replacing it. Scheduled
nudges and Telegram `/status` also fall back to that snapshot. No new WaniKani
progress can appear until a valid token is restored; a brand-new installation
still needs one successful sync before personalized practice is available.

## cron-job.org setup

1. Go to [cron-job.org](https://cron-job.org) → Create cronjob
2. **URL:** `https://kani-sensei.vercel.app/api/tick`
3. **Method:** POST
4. **Schedule:** Every 30 minutes (custom: `*/30 * * * *`)
5. **Headers:** Add header `X-Cron-Secret` = `<your CRON_SECRET value>`
6. **Body:** (empty — no body needed)
7. Save and enable

The bot will only send messages during nudge windows. Outside windows it returns 200 silently.

### Vercel Cron

`vercel.json` schedules the sync. Vercel calls **GET** and sends `Authorization: Bearer $CRON_SECRET`. POST with `X-Cron-Secret` still works, so a cron-job.org job can keep calling the same URLs.

| Job | Path | Schedule | When (WIB) |
|---|---|---|---|
| Unlocked snapshot | `/api/sync` | `0 21 * * *` | every day at 04:00 |
| Full catalog and sentence index | `/api/sync?scope=catalog` | `0 22 * * 0` | Monday at 05:00 |

`api/sync.py` is allowed 300 seconds. The other functions stay at 60. The catalog run rebuilds `reading_sentences` when it finishes. Until that index has rows, `/api/read` answers `409 {"error": "index_missing"}`. An empty catalog is `409 {"error": "catalog_missing"}`.

`GET /api/read?action=story&band=1` is the levels 1–3 story. The other bands are 4, 7, 10, and so on up to 58. Pages open through the existing `action=passage`.

### Full catalog (weekly)

Readings and Kanji Web need every level, stored in `wk_catalog`. That table is separate from the unlocked `wk_subjects` snapshot, so locked items stay out of drills and courses. The daily sync does not fill it.

1. Create a second cronjob on [cron-job.org](https://cron-job.org)
2. **URL:** `https://kani-sensei.vercel.app/api/sync?scope=catalog`
3. **Method:** POST
4. **Schedule:** once a week (custom: `0 3 * * 0`)
5. **Headers:** `X-Cron-Secret` = `<your CRON_SECRET value>`
6. **Body:** empty

The Monday Vercel cron is the job that keeps the catalog fresh. The cron-job.org one above is the same request, if you want a second caller. Run it once by hand after deploying if the index is still empty.

## Telegram /status command (optional setup)

To enable the `/status` command from your Telegram chat:

```bash
# Register webhook with Telegram (replace with your deployed URL)
curl -X POST "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{"url": "https://kani-sensei.vercel.app/api/telegram_webhook"}'
```

Then send `/status` in your bot chat to get a live WaniKani snapshot.

## Token rotation (do this after first deploy)

Both tokens transited Discord during setup. Rotate them:

1. **Bot token:** BotFather → `/mybots` → select bot → API Token → Revoke & regenerate
2. **WaniKani key:** wanikani.com → Settings → API Tokens → Generate new token (read-only)
3. Update both in Vercel: Dashboard → kani-sensei → Settings → Environment Variables

## Verdict rules

| Condition | Verdict |
|---|---|
| Apprentice > 150 | circuit breaker: pause lessons |
| Reviews > 150 | queue's on fire. Clear it now |
| Apprentice > 100 | heavy load. Grind it down |
| Reviews > 50 | solid queue. Let's go |
| Otherwise | clear to lift |

## v1.1 Miner (scaffolded, not active)

The sentence miner fires during the 08:00–08:30 WIB tick when `MINER_ENABLED=true` and `ANTHROPIC_API_KEY` is set. It fetches burned/guru vocab from WaniKani and sends 3 Japanese sentences via Claude Haiku, with translations wrapped in Telegram spoiler tags.

To activate: set `MINER_ENABLED=true` and add `ANTHROPIC_API_KEY` in Vercel env vars.
