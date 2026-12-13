import os
import json
import urllib.request
import feedparser
from bs4 import BeautifulSoup
from datetime import datetime
from google import genai
from google.genai import types
from pydantic import BaseModel

feeds = [
    ("PIB India", "https://pib.gov.in"),
    ("The Hindu National", "https://thehindu.com"),
    ("LiveMint Economy", "https://livemint.com")
]

# 1. Exact JSON structure for your website
class NewsItem(BaseModel):
    id: str
    category: str  # Polity, Economy, Science & Tech, Environment, International, Schemes & Awards
    exam: str      # UPSC, SSC, or Both
    title: str
    bullets: list[str]
    takeaway: str

class QuizQuestion(BaseModel):
    id: str
    question: str
    options: list[str]
    answer: int    # Index of correct option (0, 1, 2, or 3)
    explanation: str

class OneLiner(BaseModel):
    id: str
    text: str

class DailyDigest(BaseModel):
    date: str
    isSample: bool
    items: list[NewsItem]
    quiz: list[QuizQuestion]
    oneLiners: list[OneLiner]

# 2. Fetch news with browser headers & automatic fallback
def fetch_single_feed(url, headers):
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=15) as response:
        if response.status != 200:
            raise Exception(f"HTTP {response.status}")
        raw_xml = response.read()
        return feedparser.parse(raw_xml)

def fetch_raw_news():
    # Browser User-Agent prevents 403 Forbidden blocks on many sites
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Accept": "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8"
    }

    primary_feeds = [
        ("PIB India", "https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3"),
        ("The Hindu National", "https://www.thehindu.com/news/national/feeder/default.rss"),
        ("Indian Express", "https://indianexpress.com/section/india/feed/")
    ]

    fallback_feeds = [
        ("LiveMint Economy", "https://www.livemint.com/rss/news"),
        ("Business Standard", "https://www.business-standard.com/rss/latest.rss"),
        ("DD News National", "https://ddnews.gov.in/rss")
    ]

    raw_items = []
    failed_sources = 0

    # Try primary feeds first
    for name, url in primary_feeds:
        try:
            feed = fetch_single_feed(url, headers)
            if not feed.entries:
                raise Exception("Empty feed returned")
            for entry in feed.entries[:4]:
                soup = BeautifulSoup(entry.get("summary", ""), "html.parser")
                clean_summary = soup.get_text(strip=True)
                raw_items.append({
                    "source": name,
                    "title": entry.get("title", ""),
                    "summary": clean_summary[:600]
                })
            print(f"SUCCESS: Fetched articles from {name}")
        except Exception as e:
            failed_sources += 1
            print(f"WARNING: {name} failed ({e}). Switching to fallback...")

    # Trigger fallback feeds if any primary source failed or items are low
    if failed_sources > 0 or len(raw_items) < 6:
        for name, url in fallback_feeds:
            if len(raw_items) >= 12:
                break
            try:
                feed = fetch_single_feed(url, headers)
                for entry in feed.entries[:4]:
                    soup = BeautifulSoup(entry.get("summary", ""), "html.parser")
                    clean_summary = soup.get_text(strip=True)
                    raw_items.append({
                        "source": name,
                        "title": entry.get("title", ""),
                        "summary": clean_summary[:600]
                    })
                print(f"FALLBACK SUCCESS: Fetched articles from {name}")
            except Exception as e:
                print(f"WARNING: Fallback {name} also failed ({e})")

    return raw_items[:10]

# 3. Generate Hindi Digest via Gemini API
def generate_digest(raw_news):
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise ValueError("GEMINI_API_KEY is missing or empty in GitHub Secrets!")

    client = genai.Client(api_key=api_key, vertexai=True)
    today_date = datetime.now().strftime("%Y-%m-%d")

    prompt = f"""
    आप UPSC और SSC परीक्षाओं के विशेषज्ञ शिक्षक हैं। नीचे दी गई ताज़ा खबरों को पढ़कर छात्रों के लिए सरल और शुद्ध हिंदी में आज का करंट अफेयर्स डाइजेस्ट तैयार करें।

    सख्त नियम:
    1. 'date' में '{today_date}' रखें और 'isSample' को हमेशा false रखें।
    2. 'items': कुल 6 मुख्य खबरें चुनें। प्रत्येक खबर में:
       - 'id': अंग्रेजी में छोटा स्लग (जैसे 'economy-rbi-policy')।
       - 'category': इनमें से कोई एक चुनें - 'Polity', 'Economy', 'Science & Tech', 'Environment', 'International', 'Schemes & Awards' (ताकि वेबसाइट के फ़िल्टर सही काम करें)।
       - 'exam': 'UPSC', 'SSC', या 'Both' चुनें।
       - 'title': हिंदी में सटीक शीर्षक।
       - 'bullets': हिंदी में 3 छोटे और तथ्यात्मक बुलेट पॉइंट्स।
       - 'takeaway': हिंदी में परीक्षा के लिए 1 मुख्य बिंदु (Exam Takeaway)।
    3. 'quiz': इन्हीं खबरों पर आधारित 5 MCQ प्रश्न हिंदी में बनाएं:
       - 'id': 'q1', 'q2', 'q3', 'q4', 'q5'।
       - 'options': हिंदी में 4 विकल्प।
       - 'answer': सही विकल्प का नंबर (0 से 3 के बीच, जैसे पहले विकल्प के लिए 0 और दूसरे के लिए 1)।
       - 'explanation': हिंदी में 1-2 लाइन की व्याख्या।
    4. 'oneLiners': 4 महत्वपूर्ण वन-लाइनर तथ्य हिंदी में ('ol1' से 'ol4' तक)।

    कच्ची खबरें:
    {json.dumps(raw_news, ensure_ascii=False)}
    """

    model = os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite").strip()
    fallback_model = "gemini-3.5-flash-lite"
    config = types.GenerateContentConfig(
        response_mime_type="application/json",
        response_schema=DailyDigest,
        temperature=0.3
    )

    try:
        response = client.models.generate_content(
            model=model,
            contents=prompt,
            config=config
        )
    except Exception as error:
        if model == fallback_model or "404" not in str(error).lower():
            raise
        print(f"WARNING: Model {model} unavailable ({error}). Retrying with {fallback_model}.")
        response = client.models.generate_content(
            model=fallback_model,
            contents=prompt,
            config=config
        )

    return response.text

if __name__ == "__main__":
    print("Fetching daily news with fallback protection...")
    news_list = fetch_raw_news()
    
    if not news_list:
        raise RuntimeError("All primary and fallback news feeds failed. Aborting update to preserve existing news.json.")

    print(f"Collected {len(news_list)} articles. Generating Hindi digest via Gemini AI...")
    final_json = generate_digest(news_list)
    
    with open("news.json", "w", encoding="utf-8") as f:
        f.write(final_json)
    print("SUCCESS: news.json has been updated!")
