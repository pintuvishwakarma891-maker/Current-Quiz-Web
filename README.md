# 5-Min Current & Quiz

A static, mobile-friendly current-affairs digest. The site reads `news.json` at
runtime; the checked-in JSON contains sample material until the daily workflow
successfully updates it.

## Publish the website

1. Create a GitHub repository and push the project files to its default branch.
2. In **Settings → Pages**, choose **Deploy from a branch**, select the default
   branch and `/ (root)`, then save. GitHub Pages serves the static site; no
   build command is required.
3. In **Settings → Secrets and variables → Actions → New repository secret**,
   add `GEMINI_API_KEY`.
4. Open **Actions → Daily News Update → Run workflow** to test the first update.
   The workflow also runs daily at 00:30 UTC (06:00 India Standard Time).

The workflow needs permission to write repository contents. It grants
`contents: write` and commits only `news.json`. Branch protection rules must
allow the GitHub Actions bot to push to the default branch. GitHub scheduled
workflows can start later than their scheduled time.

## Daily digest automation

`update_news.py` collects up to ten stories published in the last 24 hours from
The Hindu and The Indian Express RSS feeds, asks Gemini to prepare Hindi or
Hinglish exam notes, and validates the output before atomically updating
`news.json`. It requires at least five recent stories and leaves the existing
file untouched if collection, generation, or validation fails.

Install dependencies and run locally:

```bash
python -m pip install -r requirements.txt
```

PowerShell:

```powershell
$env:GEMINI_API_KEY = "your-key"
python update_news.py
```

Optional: set `GEMINI_MODEL` to a Gemini model enabled for your API key. The
default is `gemini-2.5-flash`. For Actions, configure it as the repository
Actions variable `GEMINI_MODEL`; locally, set it in the shell environment.

The separate `fetch_current_affairs.py` command saves raw RSS records for
inspection:

```bash
python fetch_current_affairs.py --output raw_current_affairs.json
```

Generated study notes are AI-assisted; verify important facts against the
linked original sources before relying on them for exam preparation.
