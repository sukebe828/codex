# Trend Finder (MVP)

Trend Finder is a single-file Python tool that fetches daily trends from **Google Trends RSS** and (optionally) **YouTube mostPopular**. It supports keyword filtering, minimum traffic filtering, and outputs JSON/CSV with clean error messages.

## Requirements

- Python **3.9+** (recommended 3.10+)
- No third-party dependencies (standard library only)

## Quick Start (Google only)

```bash
python trend_finder.py --geo US --limit 10
```

## Configuration Example

A sample config file is provided in `config.example.json` for reference (not auto-loaded by the script).

## YouTube API Key

Set `YOUTUBE_API_KEY` in your shell before using `--yt`.

**Windows PowerShell**
```powershell
$env:YOUTUBE_API_KEY="YOUR_KEY_HERE"
```

**macOS/Linux (bash/zsh)**
```bash
export YOUTUBE_API_KEY="YOUR_KEY_HERE"
```

## Common Commands (examples)

1) Google Trends only (default US)
```bash
python trend_finder.py
```

2) Google Trends with keywords
```bash
python trend_finder.py --keywords ai,openai,chatgpt
```

3) Google Trends with min traffic threshold
```bash
python trend_finder.py --min-traffic 50000
```

4) Output JSON + CSV
```bash
python trend_finder.py --out output.json --csv output.csv
```

5) YouTube mostPopular (with same region as geo)
```bash
python trend_finder.py --yt
```

6) YouTube with filters and category
```bash
python trend_finder.py --yt --yt-region TW --yt-max 50 --yt-hours 24 --yt-category 28 --keywords ai,robot
```

7) Offline demo using sample data
```bash
python trend_finder.py --google-file sample_data/google_trends_sample.xml --yt --youtube-file sample_data/youtube_sample.json
```

## Output

- JSON (default): printed to stdout unless `--out` is provided.
- CSV (optional): combined list of Google + YouTube rows with a `source` column.

JSON structure:
```json
{
  "generatedAtUtc": "2024-03-01T12:00:00+00:00",
  "geo": "US",
  "googleTrends": ["..."],
  "youtubeMostPopular": ["..."]
}
```

## Scheduling

### Windows Task Scheduler

Example action:
```
Program/script:  C:\Python39\python.exe
Add arguments:   C:\path\to\trend_finder.py --geo US --out C:\path\to\daily.json
Start in:        C:\path\to
```

### macOS/Linux (cron)

Run daily at 08:30:
```
30 8 * * * /usr/bin/python3 /path/to/trend_finder.py --geo US --out /path/to/daily.json
```

## Troubleshooting

- **403 / quota errors (YouTube):** The API key may be invalid or quota exhausted. Check Google Cloud Console.
- **Timeouts:** Network hiccups can happen. The script retries up to 3 times with backoff.
- **Missing traffic values:** Some RSS items do not include `ht:approx_traffic`, so `min-traffic` filtering may exclude them.
- **No YouTube key:** If `--yt` is used without `YOUTUBE_API_KEY`, the output will include a `youtubeError` message instead of crashing.

## Tests

Run tests locally:
```bash
python -m unittest -v
```
