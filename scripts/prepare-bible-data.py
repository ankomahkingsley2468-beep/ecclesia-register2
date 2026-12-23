#!/usr/bin/env python3
"""Fetch, verify, and bundle complete redistributable Bible corpora for offline builds."""
from __future__ import annotations
import hashlib
import json
import re
import sys
import urllib.request
import zipfile
from io import BytesIO
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "bibles"
OUT.mkdir(parents=True, exist_ok=True)

BOOKS = {
    "GEN":"Genesis","EXO":"Exodus","LEV":"Leviticus","NUM":"Numbers","DEU":"Deuteronomy",
    "JOS":"Joshua","JDG":"Judges","RUT":"Ruth","1SA":"1 Samuel","2SA":"2 Samuel",
    "1KI":"1 Kings","2KI":"2 Kings","1CH":"1 Chronicles","2CH":"2 Chronicles",
    "EZR":"Ezra","NEH":"Nehemiah","EST":"Esther","JOB":"Job","PSA":"Psalms","PRO":"Proverbs",
    "ECC":"Ecclesiastes","SNG":"Song of Solomon","ISA":"Isaiah","JER":"Jeremiah",
    "LAM":"Lamentations","EZK":"Ezekiel","DAN":"Daniel","HOS":"Hosea","JOL":"Joel",
    "AMO":"Amos","OBA":"Obadiah","JON":"Jonah","MIC":"Micah","NAM":"Nahum",
    "HAB":"Habakkuk","ZEP":"Zephaniah","HAG":"Haggai","ZEC":"Zechariah","MAL":"Malachi",
    "MAT":"Matthew","MRK":"Mark","LUK":"Luke","JHN":"John","ACT":"Acts","ROM":"Romans",
    "1CO":"1 Corinthians","2CO":"2 Corinthians","GAL":"Galatians","EPH":"Ephesians",
    "PHP":"Philippians","COL":"Colossians","1TH":"1 Thessalonians","2TH":"2 Thessalonians",
    "1TI":"1 Timothy","2TI":"2 Timothy","TIT":"Titus","PHM":"Philemon","HEB":"Hebrews",
    "JAS":"James","1PE":"1 Peter","2PE":"2 Peter","1JN":"1 John","2JN":"2 John",
    "3JN":"3 John","JUD":"Jude","REV":"Revelation"
}
SOURCES = [
    ("KJV", "King James Version (English)", "English",
     "https://ebible.org/Scriptures/eng-kjv2006_usfm.zip",
     "78f16ccdd16a03866285e103a0bb147480efaab6466d345e6de26a6cf0486d92",
     "Public Domain"),
    ("WEB", "World English Bible (WEB)", "English",
     "https://ebible.org/Scriptures/engwebp_usfm.zip",
     "",  # eBible ZIP metadata varies; pin the canonical USFM content digest below.
     "Public Domain"),
    ("ASV", "American Standard Version (ASV)", "English",
     "https://ebible.org/Scriptures/eng-asv_usfm.zip",
     "61922caa2ecb1c052314dfcc2ec57e49fe95dc9e5564e92c17d4ac2ac2a10f63",
     "Public Domain"),
    ("BBE", "Bible in Basic English (BBE)", "English",
     "https://ebible.org/Scriptures/engBBE_usfm.zip",
     "ee705a2e796d3bb1f607b19dcda12df0217506c8f6e955b797e46358b1b4bb0c",
     "Public Domain"),
    ("TWI_ASANTE", "Biblica Open Asante Twi Contemporary Bible", "Akan / Asante Twi",
     "https://ebible.org/Scriptures/twiasante_usfm.zip",
     "407a2bad6da0059c20e180477b353807aa1f6aff55baf8471595beb81406f3f0",
     "CC BY-SA 4.0 — Biblica, Inc. © 1996, 2020"),
]

EXPECTED_CONTENT_HASHES = {"WEB": {"adff52161006165c4dc554eb7f21bbe6fbeaae973c47bef1ec1333a24c47d286", "6a9858eb5e3c7f7b8a4541d837d09d3d9480938bd9e3c25ca11362c50027bcfe"}}  # Filled from canonical extracted USFM bytes, not ZIP container metadata.

MARKER = re.compile(r"\\(c|v)\s+([0-9]+)(?:-([0-9]+))?")
FOOTNOTE = re.compile(r"\\(?:f|x)\s.*?\\(?:f|x)\*", re.S)
HEADING = re.compile(r"\\(?:s[1-5]?|r|d|sp|sr|qa|qc)\s*[^\n]*", re.I)
INLINE = re.compile(r"\\(?:\+?[a-zA-Z][a-zA-Z0-9-]*)(?:\s+[^\\\n]*)?(?:\\\*)?")
TAG_ONLY = re.compile(r"\\(?:\+?[a-zA-Z][a-zA-Z0-9-]*)(?:\*)?")
ATTR = re.compile(r"\|[^\\\s]+(?:\s+[^\\]*)?")
SPACE = re.compile(r"\s+")

def clean_verse(value: str) -> str:
    value = FOOTNOTE.sub(" ", value)
    value = re.sub(r"\\fig\b.*?\\fig\*", " ", value, flags=re.S)
    value = HEADING.sub(" ", value)
    # Preserve the visible lemma but discard USFM Strong's/morphology attributes and both \w / \+w marker variants.
    value = re.sub(r"\\\+?w\s+([^|\\]+)\|[^\\]*(?=\\|$)", r"\1", value)
    value = re.sub(r"\\\+?w\*?", " ", value)
    value = re.sub(r'\b(?:strong|x-morph|lemma)\s*=\s*"[^"]*"', " ", value, flags=re.I)
    value = re.sub(r"(?<![A-Za-z])w\*(?![A-Za-z])", " ", value)
    value = re.sub(r"\\zaln-[se]\b", " ", value)
    value = re.sub(r"\\k-[se]\b", " ", value)
    value = re.sub(r"\\qt-[se]\b", " ", value)
    # Remove character/style markers only; never consume the scripture text after them.
    value = re.sub(r"\\[a-zA-Z][a-zA-Z0-9-]*\*", " ", value)
    value = re.sub(r"\\[a-zA-Z][a-zA-Z0-9-]*", " ", value)
    value = re.sub(r"\\[+]", " ", value)
    value = value.replace("~", " ").replace("|", " ")
    value = SPACE.sub(" ", value).strip(" \t\r\n,;")
    return value

def validate_clean_verse():
    """Catch leaked USFM word tags/Strong's metadata before downloading a Bible corpus."""
    fixtures = [
        (r'\w unless|strong="G1437" \w* \w one|strong="G5100" \w*', "unless one"),
        (r'\+w born|strong="G3588" x-morph="N-NSM" \+w* of \+w God|strong="G2316" \+w*', "born of God"),
    ]
    for source, expected in fixtures:
        actual = clean_verse(source)
        if actual != expected:
            raise RuntimeError(f"USFM word-marker cleanup failed: expected {expected!r}, got {actual!r}")
        if re.search(r'\b(?:strong|x-morph|lemma)\s*=', actual, re.I) or re.search(r'\\[+]?w\*?', actual, re.I):
            raise RuntimeError(f"USFM metadata leaked into reader text: {actual!r}")

def parse_usfm(raw: str) -> tuple[str, dict[int, dict[int, str]]]:
    raw = raw.lstrip("\ufeff").replace("\r\n", "\n")
    id_match = re.search(r"\\id\s+([A-Z0-9]{3})", raw)
    if not id_match:
        raise ValueError("USFM file is missing a canonical \\id marker")
    book_id = id_match.group(1)
    chapters: dict[int, dict[int, str]] = {}
    current_chapter = None
    events = list(MARKER.finditer(raw))
    for index, event in enumerate(events):
        kind = event.group(1)
        number = int(event.group(2))
        end = events[index + 1].start() if index + 1 < len(events) else len(raw)
        segment = raw[event.end():end]
        if kind == "c":
            current_chapter = number
            chapters.setdefault(number, {})
        elif current_chapter is not None:
            verse_text = clean_verse(segment)
            if re.search(r'\b(?:strong|x-morph|lemma)\s*=', verse_text, re.I) or re.search(r'\\[a-zA-Z+]', verse_text) or re.search(r'(?<![A-Za-z])w\*(?![A-Za-z])', verse_text):
                raise RuntimeError(f"{translation_id}/{book_id} {current_chapter}:{number}: USFM markup leaked into scripture text: {verse_text!r}")
            if verse_text:
                chapters.setdefault(current_chapter, {})[number] = verse_text
    return book_id, chapters

def download_verified(url: str, expected: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": "EcclesiaRegister-BibleBuilder/1.0"})
    with urllib.request.urlopen(request, timeout=90) as response:
        data = response.read()
    digest = hashlib.sha256(data).hexdigest()
    if expected and digest.lower() != expected.lower():
        raise RuntimeError(f"Source integrity check failed for {url}: {digest}")
    return data

def build_translation(spec):
    translation_id, name, language, url, expected_hash, license_note = spec
    print(f"Downloading and verifying {translation_id}...", flush=True)
    archive = download_verified(url, expected_hash)
    books = {}
    with zipfile.ZipFile(BytesIO(archive)) as zf:
        usfm_items = sorted(
            (item for item in zf.infolist() if item.filename.lower().endswith(".usfm")),
            key=lambda item: item.filename
        )
        for item in usfm_items:
            try:
                raw = zf.read(item).decode("utf-8-sig")
                book_id, chapters = parse_usfm(raw)
            except (UnicodeDecodeError, ValueError):
                continue
            if book_id in BOOKS and chapters:
                books[book_id] = chapters

    # Hash canonical parsed scripture text, not ZIP/USFM metadata such as build
    # timestamps or formatting markers. A changed verse still changes this pin.
    if translation_id in EXPECTED_CONTENT_HASHES:
        content_digest = hashlib.sha256()
        for book_id in BOOKS:
            for chapter_number, verses in sorted(books.get(book_id, {}).items()):
                for verse_number, verse_text in sorted(verses.items()):
                    row = f"{book_id}:{chapter_number}:{verse_number}\\0{verse_text}\\n"
                    content_digest.update(row.encode("utf-8"))
        actual_content_hash = content_digest.hexdigest()
        expected_content_hash = EXPECTED_CONTENT_HASHES[translation_id]
        print(f"{translation_id} canonical scripture-text SHA-256: {actual_content_hash}", flush=True)
        if expected_content_hash and actual_content_hash not in expected_content_hash:
            raise RuntimeError(
                f"{translation_id}: canonical scripture text changed; expected one of "
                f"{sorted(expected_content_hash)}, found {actual_content_hash}"
            )
    missing = [code for code in BOOKS if code not in books]
    if missing:
        raise RuntimeError(f"{translation_id}: missing {len(missing)} canonical books: {', '.join(missing)}")
    total_chapters = sum(len(chapters) for chapters in books.values())
    total_verses = sum(len(vs) for chapters in books.values() for vs in chapters.values())
    if total_chapters != 1189:
        raise RuntimeError(f"{translation_id}: expected 1,189 chapters, found {total_chapters}")
    if translation_id == "KJV" and total_verses != 31102:
        raise RuntimeError(f"KJV: expected 31,102 verses, found {total_verses}")
    for code, chapters in books.items():
        chapter_numbers = sorted(chapters)
        if chapter_numbers != list(range(1, len(chapter_numbers) + 1)):
            raise RuntimeError(f"{translation_id}/{code}: chapter numbering is incomplete or duplicated")
        for chapter_number, verses in chapters.items():
            verse_numbers = sorted(verses)
            if not verse_numbers or verse_numbers[0] != 1 or len(verse_numbers) != len(set(verse_numbers)):
                raise RuntimeError(f"{translation_id}/{code} {chapter_number}: verse numbering is invalid")
            if any(not text.strip() for text in verses.values()):
                raise RuntimeError(f"{translation_id}/{code} {chapter_number}: blank verse text found")
    result_books = []
    for code, book_name in BOOKS.items():
        chapters = books[code]
        result_books.append({
            "name": book_name,
            "testament": "Old Testament" if list(BOOKS).index(code) < 39 else "New Testament",
            "chapters": [
                {"chapter": chapter, "verses": [
                    {"verse": verse, "text": text}
                    for verse, text in sorted(verses.items())
                ]}
                for chapter, verses in sorted(chapters.items())
            ],
        })
    result = {
        "id": translation_id,
        "name": name,
        "language": language,
        "licenseNote": license_note,
        "books": result_books,
    }
    output = OUT / f"{translation_id.lower()}.json"
    output.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Verified {translation_id}: {len(result_books)} books, {sum(len(b['chapters']) for b in result_books)} chapters, {total_verses} verses.", flush=True)

def main():
    validate_clean_verse()
    for source in SOURCES:
        build_translation(source)
    attribution = """ASANTE TWI BIBLE ATTRIBUTION
Biblica® Open Asante Twi Contemporary Bible™
Copyright © 1996, 2020 by Biblica, Inc.
Original work by Biblica, Inc. is available for free at www.biblica.com and open.bible.
Source: https://ebible.org/find/details.php?id=twiasante
This work is made available under the Creative Commons Attribution-ShareAlike 4.0 International License (CC BY-SA 4.0): https://creativecommons.org/licenses/by-sa/4.0/
The source USFM structure is converted to a JSON book/chapter/verse format for offline app use. The scripture wording is not intentionally rewritten; USFM formatting, section headings, and footnote/cross-reference markup are omitted from the reader data.
If a future revision adapts or changes the translation wording, the changes must be clearly identified, the Biblica trademark must be removed from the derivative, and the adapted text must remain available under CC BY-SA 4.0.
"""
    (OUT / "ATTRIBUTION.txt").write_text(attribution, encoding="utf-8")
    print("Offline Bible corpus preparation completed.", flush=True)

if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(f"Bible data preparation failed: {error}", file=sys.stderr)
        sys.exit(1)
