import json
import unittest
from datetime import datetime, timezone
from pathlib import Path

import trend_finder


class TrendFinderTests(unittest.TestCase):
    def test_parse_traffic(self):
        self.assertEqual(trend_finder.parse_traffic("200K+"), 200000)
        self.assertEqual(trend_finder.parse_traffic("1M+"), 1000000)

    def test_parse_google_trends_sample(self):
        xml_path = Path(__file__).parent.parent / "sample_data" / "google_trends_sample.xml"
        xml_text = xml_path.read_text(encoding="utf-8")
        items = trend_finder.parse_google_trends_xml(xml_text)
        self.assertGreaterEqual(len(items), 2)
        self.assertEqual(items[0]["query"], "OpenAI ChatGPT updates")

    def test_keyword_filter_case_insensitive(self):
        items = [
            {"query": "OpenAI launches"},
            {"query": "Sports news"},
        ]
        filtered = trend_finder.filter_by_keywords(items, ["openai"], "query")
        self.assertEqual(len(filtered), 1)
        self.assertEqual(filtered[0]["query"], "OpenAI launches")

    def test_min_traffic_filter(self):
        items = [
            {"query": "High", "approxTraffic": 150000},
            {"query": "Low", "approxTraffic": 10000},
            {"query": "Missing", "approxTraffic": None},
        ]
        filtered = trend_finder.filter_by_min_traffic(items, 50000)
        self.assertEqual(len(filtered), 1)
        self.assertEqual(filtered[0]["query"], "High")

    def test_parse_youtube_sample_views_per_hour(self):
        json_path = Path(__file__).parent.parent / "sample_data" / "youtube_sample.json"
        data = json.loads(json_path.read_text(encoding="utf-8"))
        now = datetime(2024, 3, 1, 12, 0, 0, tzinfo=timezone.utc)
        items = trend_finder.parse_youtube_json(data, now=now)
        self.assertAlmostEqual(items[0]["viewsPerHour"], 9000)
        self.assertAlmostEqual(items[1]["viewsPerHour"], 6000)

    def test_youtube_sorting(self):
        items = [
            {"title": "A", "viewsPerHour": 100},
            {"title": "B", "viewsPerHour": None},
            {"title": "C", "viewsPerHour": 200},
        ]
        sorted_items = trend_finder.sort_youtube(items)
        self.assertEqual([item["title"] for item in sorted_items], ["C", "A", "B"])


if __name__ == "__main__":
    unittest.main()
