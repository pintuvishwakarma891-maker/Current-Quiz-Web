#!/usr/bin/env python3
"""Collect the latest Indian news headlines from RSS feeds into JSON.

Install dependencies with ``python -m pip install -r requirements.txt``, then run:
``python fetch_current_affairs.py --output raw_current_affairs.json``
"""

import argparse
import html
import json
import logging
import re
import sys
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from typing import Any, Dict, List, Mapping, Optional, Tuple
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

import feedparser
from bs4 import BeautifulSoup


FEEDS: Tuple[Tuple[str, str], ...] = (
    ("The Hindu", "https://www.thehindu.com/news/national/feeder/default.rss"),
    ("The Indian Express", "https://indianexpress.com/section/india/feed/"),
)
USER_AGENT = "CurrentAffairsDigest/1.0 (RSS reader)"
LOGGER = logging.getLogger("current_affairs")


def clean_text(value: Optional[str]) -> str:
    """Remove markup and normalize whitespace from an RSS text field."""
    if not value:
        return ""
    text = (
        BeautifulSoup(value, "html.parser").get_text(" ", strip=True)
        if "<" in value
        else value
    )
    return re.sub(r"\s+", " ", html.unescape(text)).strip()


def published_datetime(entry: Mapping[str, Any]) -> Optional[datetime]:
    """Return an entry's publication time as UTC, if the feed provides one."""
    parsed = entry.get("published_parsed") or entry.get("updated_parsed")
    if parsed:
        return datetime(*parsed[:6], tzinfo=timezone.utc)

    raw_date = entry.get("published") or entry.get("updated")
    if raw_date:
        try:
            parsed_date = parsedate_to_datetime(raw_date)
            if parsed_date.tzinfo is None:
                parsed_date = parsed_date.replace(tzinfo=timezone.utc)
            return parsed_date.astimezone(timezone.utc)
        except (TypeError, ValueError, OverflowError):
            LOGGER.warning("Could not parse publication date %r", raw_date)
    return None


def fetch_feed(source: str, url: str, timeout: float) -> List[Dict[str, object]]:
    """Fetch and normalize one RSS feed; report failures without stopping others."""
    request = Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml",
        },
    )
    try:
        with urlopen(request, timeout=timeout) as response:
            feed_content = response.read()
    except HTTPError as error:
        LOGGER.error("%s feed returned HTTP %s: %s", source, error.code, error.reason)
        return []
    except (URLError, TimeoutError, OSError) as error:
        LOGGER.error("%s feed could not be reached: %s", source, error)
        return []

    feed = feedparser.parse(feed_content)
    if getattr(feed, "bozo", False):
        LOGGER.warning("%s feed contains malformed data: %s", source, feed.bozo_exception)
    if not feed.entries:
        LOGGER.error("%s feed returned no readable entries", source)
        return []

    records: List[Dict[str, object]] = []
    for entry in feed.entries:
        title = clean_text(entry.get("title"))
        link = clean_text(entry.get("link") or entry.get("id"))
        if not title or not link:
            LOGGER.warning("Skipping an incomplete entry from %s", source)
            continue

        published = published_datetime(entry)
        summary = clean_text(entry.get("summary") or entry.get("description"))
        records.append(
            {
                "title": title,
                "summary": summary,
                "published_date": published.isoformat() if published else None,
                "source": source,
                "source_link": link,
                "_published_at": published,
            }
        )
    return records


def collect_news(hours: float = 24, limit: int = 10, timeout: float = 15) -> List[Dict[str, object]]:
    """Return up to ``limit`` recent feed entries, newest first."""
    cutoff = datetime.now(timezone.utc) - timedelta(hours=hours)
    collected: List[Dict[str, object]] = []
    for source, url in FEEDS:
        for item in fetch_feed(source, url, timeout):
            published = item["_published_at"]
            if published is None or published >= cutoff:
                collected.append(item)

    unique: Dict[str, Dict[str, object]] = {}
    for item in collected:
        normalized_link = str(item["source_link"]).rstrip("/").lower()
        unique.setdefault(normalized_link, item)

    newest_first = sorted(
        unique.values(),
        key=lambda item: item["_published_at"] or datetime.min.replace(tzinfo=timezone.utc),
        reverse=True,
    )[:limit]
    for item in newest_first:
        del item["_published_at"]
    return newest_first


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Fetch the latest Indian current affairs headlines from RSS feeds."
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=Path("raw_current_affairs.json"),
        help="JSON output path (default: raw_current_affairs.json)",
    )
    parser.add_argument(
        "--hours",
        type=float,
        default=24,
        help="Include entries published within this many hours (default: 24)",
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=10,
        help="Maximum number of stories to save (default: 10)",
    )
    parser.add_argument(
        "--timeout",
        type=float,
        default=15,
        help="Per-feed network timeout in seconds (default: 15)",
    )
    return parser.parse_args()


def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
    args = parse_args()
    if args.hours <= 0 or args.limit <= 0 or args.timeout <= 0:
        LOGGER.error("--hours, --limit and --timeout must all be greater than zero")
        return 2

    # Each record is a plain dictionary, ready for downstream digest generation.
    news_items = collect_news(hours=args.hours, limit=args.limit, timeout=args.timeout)
    if not news_items:
        LOGGER.error("No recent news items were collected; no output file was written")
        return 1

    try:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        with args.output.open("w", encoding="utf-8") as output_file:
            json.dump(news_items, output_file, ensure_ascii=False, indent=2)
            output_file.write("\n")
    except OSError as error:
        LOGGER.error("Could not write %s: %s", args.output, error)
        return 1

    LOGGER.info("Saved %d news items to %s", len(news_items), args.output)
    return 0


if __name__ == "__main__":
    sys.exit(main())
