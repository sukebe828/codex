#!/usr/bin/env python3
"""Trend Finder MVP.

Fetches Google Trends RSS (and optional YouTube mostPopular) and outputs JSON/CSV.
"""
from __future__ import annotations

import argparse
import csv
import json
import os
import time
from datetime import datetime, timezone
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen
import xml.etree.ElementTree as ET

HT_NAMESPACE = "http://www.google.com/trends/hottrends"


class TrendFinderError(Exception):
    """Base error for Trend Finder."""


def fetch_url(url: str, timeout: int = 10, retries: int = 3) -> str:
    """Fetch URL with timeout and simple exponential backoff."""
    last_error: Optional[Exception] = None
    backoffs = [1, 2, 4]
    for attempt in range(retries):
        try:
            req = Request(url, headers={"User-Agent": "TrendFinder/1.0"})
            with urlopen(req, timeout=timeout) as response:
                return response.read().decode("utf-8")
        except (HTTPError, URLError, TimeoutError) as exc:
            last_error = exc
            if attempt < retries - 1:
                time.sleep(backoffs[attempt])
            continue
    raise TrendFinderError(f"Failed to fetch {url}: {last_error}")


def parse_traffic(traffic_text: str) -> Optional[int]:
    """Parse traffic strings like '200K+' or '1M+' into integers."""
    if not traffic_text:
        return None
    cleaned = traffic_text.strip().replace(",", "").replace("+", "")
    if not cleaned:
        return None
    multiplier = 1
    if cleaned[-1].lower() == "k":
        multiplier = 1000
        cleaned = cleaned[:-1]
    elif cleaned[-1].lower() == "m":
        multiplier = 1000000
        cleaned = cleaned[:-1]
    try:
        return int(float(cleaned) * multiplier)
    except ValueError:
        return None


def parse_google_trends_xml(xml_text: str) -> List[Dict[str, Any]]:
    """Parse Google Trends RSS XML into a list of items."""
    items: List[Dict[str, Any]] = []
    ns = {"ht": HT_NAMESPACE}
    root = ET.fromstring(xml_text)
    for item in root.findall(".//item"):
        title = _get_text(item, "title")
        pub_date = _get_text(item, "pubDate")
        link = _get_text(item, "link")
        approx_text = _get_text(item, "ht:approx_traffic", ns)
        approx_value = parse_traffic(approx_text) if approx_text else None
        news_items = []
        for news_item in item.findall("ht:news_item", ns)[:3]:
            news_items.append(
                {
                    "title": _get_text(news_item, "ht:news_item_title", ns),
                    "snippet": _get_text(news_item, "ht:news_item_snippet", ns),
                    "url": _get_text(news_item, "ht:news_item_url", ns),
                    "source": _get_text(news_item, "ht:news_item_source", ns),
                }
            )
        items.append(
            {
                "query": title,
                "pubDate": pub_date,
                "link": link,
                "approxTraffic": approx_value,
                "approxTrafficText": approx_text,
                "newsItems": news_items,
            }
        )
    return items


def _get_text(node: ET.Element, tag: str, namespaces: Optional[Dict[str, str]] = None) -> str:
    found = node.find(tag, namespaces or {})
    return found.text.strip() if found is not None and found.text else ""


def parse_youtube_json(data: Dict[str, Any], now: Optional[datetime] = None) -> List[Dict[str, Any]]:
    """Parse YouTube API response into structured list."""
    if now is None:
        now = datetime.now(timezone.utc)
    results: List[Dict[str, Any]] = []
    for item in data.get("items", []):
        snippet = item.get("snippet", {})
        stats = item.get("statistics", {})
        published_at = snippet.get("publishedAt", "")
        published_dt = _parse_iso_datetime(published_at)
        age_hours = None
        if published_dt is not None:
            age_seconds = (now - published_dt).total_seconds()
            age_hours = age_seconds / 3600 if age_seconds >= 0 else None
        view_count = _safe_int(stats.get("viewCount"))
        views_per_hour = None
        if view_count is not None and age_hours and age_hours > 0:
            views_per_hour = view_count / age_hours
        results.append(
            {
                "videoId": item.get("id", ""),
                "title": snippet.get("title", ""),
                "channelTitle": snippet.get("channelTitle", ""),
                "publishedAt": published_at,
                "viewCount": view_count,
                "url": f"https://www.youtube.com/watch?v={item.get('id', '')}",
                "ageHours": age_hours,
                "viewsPerHour": views_per_hour,
            }
        )
    return results


def _safe_int(value: Any) -> Optional[int]:
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _parse_iso_datetime(value: str) -> Optional[datetime]:
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            return dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except ValueError:
        return None


def filter_by_keywords(items: Iterable[Dict[str, Any]], keywords: Sequence[str], field: str) -> List[Dict[str, Any]]:
    if not keywords:
        return list(items)
    lowered = [kw.lower() for kw in keywords if kw]
    if not lowered:
        return list(items)
    filtered = []
    for item in items:
        text = str(item.get(field, "")).lower()
        if any(kw in text for kw in lowered):
            filtered.append(item)
    return filtered


def filter_by_min_traffic(items: Iterable[Dict[str, Any]], min_traffic: Optional[int]) -> List[Dict[str, Any]]:
    if min_traffic is None:
        return list(items)
    filtered = []
    for item in items:
        traffic = item.get("approxTraffic")
        if traffic is not None and traffic >= min_traffic:
            filtered.append(item)
    return filtered


def filter_youtube_age(items: Iterable[Dict[str, Any]], max_hours: float) -> List[Dict[str, Any]]:
    filtered = []
    for item in items:
        age_hours = item.get("ageHours")
        if age_hours is not None and age_hours <= max_hours:
            filtered.append(item)
    return filtered


def sort_youtube(items: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    return sorted(
        items,
        key=lambda item: (item.get("viewsPerHour") is None, -(item.get("viewsPerHour") or 0)),
    )


def build_google_url(geo: str) -> str:
    return f"https://trends.google.com/trending/rss?geo={geo}"


def build_youtube_url(region: str, max_results: int, api_key: str, category: Optional[str]) -> str:
    params = {
        "part": "snippet,statistics",
        "chart": "mostPopular",
        "regionCode": region,
        "maxResults": str(max_results),
        "key": api_key,
    }
    if category:
        params["videoCategoryId"] = category
    return f"https://www.googleapis.com/youtube/v3/videos?{urlencode(params)}"


def write_json_output(data: Dict[str, Any], out_path: Optional[str]) -> None:
    payload = json.dumps(data, ensure_ascii=False, indent=2)
    if out_path:
        with open(out_path, "w", encoding="utf-8") as handle:
            handle.write(payload)
    else:
        print(payload)


def write_csv_output(
    path: str,
    google_items: List[Dict[str, Any]],
    youtube_items: List[Dict[str, Any]],
) -> None:
    fieldnames = [
        "source",
        "rank",
        "query_or_title",
        "traffic",
        "pubDate",
        "url",
        "viewsPerHour",
    ]
    rows = []
    for idx, item in enumerate(google_items, start=1):
        rows.append(
            {
                "source": "google",
                "rank": idx,
                "query_or_title": item.get("query"),
                "traffic": item.get("approxTraffic"),
                "pubDate": item.get("pubDate"),
                "url": item.get("link"),
                "viewsPerHour": "",
            }
        )
    for idx, item in enumerate(youtube_items, start=1):
        rows.append(
            {
                "source": "youtube",
                "rank": idx,
                "query_or_title": item.get("title"),
                "traffic": "",
                "pubDate": item.get("publishedAt"),
                "url": item.get("url"),
                "viewsPerHour": item.get("viewsPerHour"),
            }
        )
    with open(path, "w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Trend Finder MVP")
    parser.add_argument("--geo", default="US", help="Google Trends geo code")
    parser.add_argument("--limit", type=int, default=20, help="Max Google Trends items")
    parser.add_argument("--keywords", default="", help="Comma-separated keyword filter")
    parser.add_argument("--out", help="Output JSON file path")
    parser.add_argument("--csv", help="Output CSV file path")
    parser.add_argument("--min-traffic", type=int, help="Minimum approx traffic threshold")
    parser.add_argument("--no-google", action="store_true", help="Skip Google Trends")
    parser.add_argument("--yt", action="store_true", help="Enable YouTube mostPopular")
    parser.add_argument("--yt-region", help="YouTube region code (default geo)")
    parser.add_argument("--yt-max", type=int, default=25, help="YouTube max results (max 50)")
    parser.add_argument("--yt-hours", type=float, default=72, help="Max age in hours")
    parser.add_argument("--yt-category", help="YouTube videoCategoryId")
    parser.add_argument("--google-file", help="Use local Google Trends XML file")
    parser.add_argument("--youtube-file", help="Use local YouTube JSON file")
    return parser


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    keywords = [kw.strip() for kw in args.keywords.split(",") if kw.strip()]
    data: Dict[str, Any] = {
        "generatedAtUtc": datetime.now(timezone.utc).isoformat(),
        "geo": args.geo,
        "googleTrends": [],
    }

    google_items: List[Dict[str, Any]] = []
    if not args.no_google:
        try:
            if args.google_file:
                with open(args.google_file, "r", encoding="utf-8") as handle:
                    xml_text = handle.read()
            else:
                xml_text = fetch_url(build_google_url(args.geo))
            google_items = parse_google_trends_xml(xml_text)
            google_items = filter_by_keywords(google_items, keywords, "query")
            google_items = filter_by_min_traffic(google_items, args.min_traffic)
            google_items = google_items[: max(args.limit, 0)]
            data["googleTrends"] = google_items
        except Exception as exc:  # noqa: BLE001 - user-friendly output
            data["googleTrendsError"] = str(exc)

    youtube_items: List[Dict[str, Any]] = []
    if args.yt:
        data["youtubeMostPopular"] = []
        try:
            yt_region = args.yt_region or args.geo
            max_results = min(max(args.yt_max, 1), 50)
            if args.youtube_file:
                with open(args.youtube_file, "r", encoding="utf-8") as handle:
                    youtube_data = json.load(handle)
            else:
                api_key = os.environ.get("YOUTUBE_API_KEY")
                if not api_key:
                    raise TrendFinderError("Missing YOUTUBE_API_KEY environment variable")
                url = build_youtube_url(yt_region, max_results, api_key, args.yt_category)
                youtube_data = json.loads(fetch_url(url))
            youtube_items = parse_youtube_json(youtube_data)
            youtube_items = filter_by_keywords(youtube_items, keywords, "title")
            youtube_items = filter_youtube_age(youtube_items, args.yt_hours)
            youtube_items = sort_youtube(youtube_items)
            data["youtubeMostPopular"] = youtube_items
        except Exception as exc:  # noqa: BLE001 - user-friendly output
            data["youtubeError"] = str(exc)

    if args.csv:
        write_csv_output(args.csv, google_items, youtube_items)

    write_json_output(data, args.out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
