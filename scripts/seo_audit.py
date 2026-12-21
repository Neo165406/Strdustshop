#!/usr/bin/env python3
"""Read-only technical SEO audit for the StrDustShop public storefront.

This tool never writes to the store, Firestore, product catalogue, or production.
It checks public crawl signals and writes JSON + Markdown reports locally.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
import xml.etree.ElementTree as ET
from collections import defaultdict
from datetime import datetime, timezone
from html.parser import HTMLParser
from urllib.error import HTTPError, URLError
from urllib.parse import urljoin, urlsplit, urlunsplit
from urllib.request import Request, urlopen


USER_AGENT = "StrDustshop-SEO-Agent/1.0 (+read-only technical audit)"
TIMEOUT = 18


class PageParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.title_parts = []
        self.h1_values = []
        self.description = ""
        self.robots = ""
        self.canonical = ""
        self.base_href = ""
        self.images = 0
        self.images_without_alt = 0
        self.internal_links = set()
        self._in_title = False
        self._in_h1 = False
        self._title_current = []
        self._h1_current = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "title":
            self._in_title = True
            self._title_current = []
        elif tag == "h1":
            self._in_h1 = True
            self._h1_current = []
        elif tag == "meta":
            name = (attrs.get("name") or attrs.get("property") or "").lower()
            value = (attrs.get("content") or "").strip()
            if name == "description":
                self.description = value
            elif name in ("robots", "googlebot"):
                self.robots = value
        elif tag == "base" and attrs.get("href"):
            self.base_href = attrs.get("href", "").strip()
        elif tag == "link" and "canonical" in (attrs.get("rel") or "").lower().split():
            self.canonical = (attrs.get("href") or "").strip()
        elif tag == "img":
            self.images += 1
            decorative = (attrs.get("aria-hidden") or "").lower() == "true" or (attrs.get("role") or "").lower() == "presentation"
            if not decorative and ("alt" not in attrs or not (attrs.get("alt") or "").strip()):
                self.images_without_alt += 1
        elif tag == "a":
            href = (attrs.get("href") or "").strip()
            if href and not href.startswith(("mailto:", "tel:", "javascript:", "#")):
                self.internal_links.add(href)

    def handle_endtag(self, tag):
        if tag == "title" and self._in_title:
            value = " ".join(" ".join(self._title_current).split())
            if value:
                self.title_parts.append(value)
            self._in_title = False
        elif tag == "h1" and self._in_h1:
            value = " ".join(" ".join(self._h1_current).split())
            if value:
                self.h1_values.append(value)
            self._in_h1 = False

    def handle_data(self, data):
        if self._in_title:
            self._title_current.append(data)
        if self._in_h1:
            self._h1_current.append(data)

    @property
    def title(self):
        return " ".join(self.title_parts).strip()


def clean_url(url):
    parts = urlsplit(url)
    return urlunsplit((parts.scheme.lower(), parts.netloc.lower(), parts.path or "/", parts.query, ""))


def fetch(url):
    request = Request(url, headers={"User-Agent": USER_AGENT, "Accept": "text/html,application/xml,text/plain,*/*"})
    try:
        with urlopen(request, timeout=TIMEOUT) as response:
            body = response.read(2_500_000).decode("utf-8", "replace")
            return {
                "status": response.status,
                "url": response.geturl(),
                "content_type": response.headers.get("Content-Type", ""),
                "x_robots_tag": response.headers.get("X-Robots-Tag", ""),
                "body": body,
            }
    except HTTPError as exc:
        return {"status": exc.code, "url": url, "error": f"HTTP {exc.code}"}
    except (URLError, TimeoutError, OSError) as exc:
        return {"status": None, "url": url, "error": str(exc)[:300]}


def parse_sitemap(base_url, issues):
    sitemap_url = urljoin(base_url, "/sitemap.xml")
    result = fetch(sitemap_url)
    if result.get("status") != 200:
        issues.append(("CRITICAL", "Sitemap unavailable", f"{sitemap_url}: {result.get('error', result.get('status'))}"))
        return [], result
    urls = []
    queue = [result["url"]]
    seen_maps = set()
    while queue and len(seen_maps) < 10:
        current = queue.pop(0)
        if current in seen_maps:
            continue
        seen_maps.add(current)
        data = result if current == result["url"] else fetch(current)
        if data.get("status") != 200:
            issues.append(("HIGH", "Nested sitemap unavailable", f"{current}: {data.get('error', data.get('status'))}"))
            continue
        try:
            root = ET.fromstring(data.get("body", ""))
        except ET.ParseError as exc:
            issues.append(("CRITICAL", "Invalid sitemap XML", f"{current}: {exc}"))
            continue
        root_name = root.tag.rsplit("}", 1)[-1].lower()
        if root_name == "sitemapindex":
            for loc in root.findall(".//{*}loc"):
                if loc.text:
                    queue.append(loc.text.strip())
        else:
            for loc in root.findall(".//{*}loc"):
                if loc.text:
                    urls.append(loc.text.strip())
    unique = list(dict.fromkeys(urls))
    if not unique:
        issues.append(("HIGH", "Sitemap contains no URLs", "No <loc> entries were discovered."))
    return unique, result


def add_issue(issues, severity, title, detail):
    issues.append((severity, title, detail))


def audit(base_url, output_dir, max_pages, max_links):
    base_url = base_url.rstrip("/")
    base_host = urlsplit(base_url).netloc.lower()
    issues = []
    robots_url = urljoin(base_url + "/", "robots.txt")
    robots = fetch(robots_url)
    if robots.get("status") != 200:
        add_issue(issues, "HIGH", "robots.txt unavailable", f"{robots_url}: {robots.get('error', robots.get('status'))}")
    elif re.search(r"(?im)^Disallow:\s*/\s*$", robots.get("body", "")):
        add_issue(issues, "CRITICAL", "Robots may block the entire site", "robots.txt contains a site-wide Disallow: / directive; verify user-agent scope.")

    sitemap_urls, sitemap_result = parse_sitemap(base_url, issues)
    allowed_urls = []
    for url in sitemap_urls:
        parts = urlsplit(url)
        if parts.scheme not in ("http", "https") or parts.netloc.lower() != base_host:
            add_issue(issues, "MEDIUM", "External or non-canonical URL in sitemap", url)
            continue
        allowed_urls.append(clean_url(url))
    if len(allowed_urls) > max_pages:
        add_issue(issues, "INFO", "Sitemap crawl capped", f"Found {len(allowed_urls)} URLs; checked first {max_pages}. Increase MAX_PAGES to inspect more.")
    urls_to_check = allowed_urls[:max_pages]

    pages = []
    discovered_links = set()
    for url in urls_to_check:
        result = fetch(url)
        page = {"url": url, "status": result.get("status"), "final_url": result.get("url"),
                "content_type": result.get("content_type", ""), "x_robots_tag": result.get("x_robots_tag", "")}
        if result.get("status") != 200:
            add_issue(issues, "CRITICAL" if result.get("status") in (404, 410) else "HIGH",
                      "Sitemap URL not returning HTTP 200", f"{url}: {result.get('error', result.get('status'))}")
            pages.append(page)
            continue
        if "html" not in page["content_type"].lower():
            add_issue(issues, "MEDIUM", "Sitemap URL is not HTML", f"{url}: {page['content_type']}")
            pages.append(page)
            continue
        parser = PageParser()
        try:
            parser.feed(result.get("body", ""))
        except Exception as exc:
            add_issue(issues, "MEDIUM", "HTML parsing issue", f"{url}: {exc}")
        page.update({
            "title": parser.title,
            "title_length": len(parser.title),
            "description": parser.description,
            "description_length": len(parser.description),
            "h1": parser.h1_values,
            "canonical": urljoin(url, parser.canonical) if parser.canonical else "",
            "robots": parser.robots,
            "images": parser.images,
            "images_without_alt": parser.images_without_alt,
        })
        link_base = urljoin(url, parser.base_href) if parser.base_href else url
        discovered_links.update(urljoin(link_base, link) for link in parser.internal_links)
        if not parser.title:
            add_issue(issues, "HIGH", "Missing title tag", url)
        elif len(parser.title) > 65:
            add_issue(issues, "LOW", "Long title tag", f"{url}: {len(parser.title)} characters.")
        if not parser.description:
            add_issue(issues, "MEDIUM", "Missing meta description", url)
        elif len(parser.description) > 170 or len(parser.description) < 70:
            add_issue(issues, "LOW", "Meta description length outside review range", f"{url}: {len(parser.description)} characters; review manually.")
        if not parser.h1_values:
            add_issue(issues, "MEDIUM", "Missing H1", url)
        elif len(parser.h1_values) > 1:
            add_issue(issues, "LOW", "Multiple H1 elements", f"{url}: {len(parser.h1_values)} H1 elements.")
        if not parser.canonical:
            add_issue(issues, "MEDIUM", "Missing canonical URL", url)
        elif clean_url(page["canonical"]) != clean_url(url):
            add_issue(issues, "HIGH", "Canonical differs from sitemap URL", f"{url} declares {page['canonical']}")
        robots_text = (parser.robots + " " + page["x_robots_tag"]).lower()
        if "noindex" in robots_text:
            add_issue(issues, "HIGH", "Noindex URL included in sitemap", url)
        if parser.images_without_alt:
            add_issue(issues, "LOW", "Images missing alt text", f"{url}: {parser.images_without_alt} of {parser.images} images have no non-empty alt attribute.")
        pages.append(page)

    for field, label in (("title", "Duplicate title"), ("description", "Duplicate meta description")):
        groups = defaultdict(list)
        for page in pages:
            value = (page.get(field) or "").strip().lower()
            if value:
                groups[value].append(page["url"])
        for value, matches in groups.items():
            if len(matches) > 1:
                add_issue(issues, "MEDIUM", label, f"{len(matches)} URLs share the same value: {value[:160]} | " + ", ".join(matches[:6]))

    checked_links = []
    candidates = sorted(link for link in discovered_links if urlsplit(link).netloc.lower() == base_host)
    for link in candidates[:max_links]:
        # Skip query-string links: they may be valid filtered/search states and can be session-dependent.
        if urlsplit(link).query:
            continue
        result = fetch(link)
        checked_links.append({"url": link, "status": result.get("status"), "final_url": result.get("url")})
        if result.get("status") in (404, 410):
            add_issue(issues, "HIGH", "Broken internal link", f"{link}: HTTP {result['status']}")
        elif result.get("status") is None or (result.get("status") and result["status"] >= 500):
            add_issue(issues, "MEDIUM", "Internal link could not be verified", f"{link}: {result.get('error', result.get('status'))}")

    severity_order = {"CRITICAL": 0, "HIGH": 1, "MEDIUM": 2, "LOW": 3, "INFO": 4}
    issues.sort(key=lambda item: (severity_order.get(item[0], 9), item[1]))
    summary = {level: sum(1 for issue in issues if issue[0] == level) for level in severity_order}
    report = {
        "site": base_url,
        "checked_at_utc": datetime.now(timezone.utc).isoformat(),
        "scope": {"sitemap_urls_found": len(sitemap_urls), "sitemap_urls_checked": len(urls_to_check),
                  "internal_links_discovered": len(candidates), "internal_links_checked": len(checked_links),
                  "max_pages": max_pages, "max_links": max_links},
        "robots": {k: v for k, v in robots.items() if k != "body"},
        "sitemap": {k: v for k, v in sitemap_result.items() if k != "body"},
        "summary": summary,
        "issues": [{"severity": s, "title": t, "detail": d} for s, t, d in issues],
        "pages": pages,
        "internal_links": checked_links,
        "limitations": [
            "This is a public technical crawl, not Google Search Console data.",
            "It cannot verify rankings, indexing decisions, backlinks, conversions, or Core Web Vitals.",
            "Length ranges are review hints, not Google ranking rules.",
            "Query-string internal links are skipped to avoid false positives.",
            "No website, database, product, price, or inventory data is modified."
        ]
    }

    os.makedirs(output_dir, exist_ok=True)
    json_path = os.path.join(output_dir, "seo-audit.json")
    md_path = os.path.join(output_dir, "SEO-AUDIT-REPORT.md")
    with open(json_path, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)

    lines = [
        "# StrDustShop — Technical SEO Audit",
        "",
        f"- Checked: {report['checked_at_utc']}",
        f"- Site: {base_url}",
        f"- Sitemap URLs: {len(sitemap_urls)} found / {len(urls_to_check)} checked",
        f"- Internal links: {len(checked_links)} checked",
        "",
        "## Findings summary",
        ""
    ]
    lines.extend(f"- **{level}:** {count}" for level, count in summary.items())
    lines += ["", "## Findings", ""]
    if issues:
        lines.extend(f"- **{s} — {t}:** {d}" for s, t, d in issues)
    else:
        lines.append("No issues were detected within this crawl scope.")
    lines += ["", "## Page checks", "", "| URL | HTTP | Title | Description | H1 | Canonical |", "|---|---:|---|---|---:|---|"]
    for page in pages:
        lines.append("| {url} | {status} | {title} | {desc} | {h1} | {canonical} |".format(
            url=page["url"], status=page.get("status", ""),
            title=(page.get("title") or "—").replace("|", "\\|")[:55],
            desc=page.get("description_length", "—"),
            h1=len(page.get("h1", [])), canonical="OK" if page.get("canonical") and clean_url(page["canonical"]) == clean_url(page["url"]) else "Review"))
    lines += ["", "## Limitations", ""] + [f"- {item}" for item in report["limitations"]]
    with open(md_path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    print(json.dumps({"summary": summary, "scope": report["scope"], "json": json_path, "markdown": md_path}, indent=2))
    # SEO findings belong in the report; only execution/runtime errors should fail the workflow.
    return 0


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--base-url", default=os.environ.get("SEO_BASE_URL", "https://strdustshop.vercel.app"))
    parser.add_argument("--output-dir", default="audit-output")
    parser.add_argument("--max-pages", type=int, default=int(os.environ.get("MAX_PAGES", "100")))
    parser.add_argument("--max-links", type=int, default=int(os.environ.get("MAX_LINKS", "80")))
    args = parser.parse_args()
    if args.max_pages < 1 or args.max_links < 0:
        parser.error("--max-pages must be positive and --max-links cannot be negative")
    return audit(args.base_url, args.output_dir, args.max_pages, args.max_links)


if __name__ == "__main__":
    sys.exit(main())
