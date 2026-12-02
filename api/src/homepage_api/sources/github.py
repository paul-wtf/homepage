import re
from datetime import datetime
from typing import Literal
from urllib.parse import quote

import httpx

from homepage_api.models import ChangelogEntry, ChangelogRelease, RepoMeta
from homepage_api.settings import Settings

API = "https://api.github.com"
RELEASES = 8
CHANGE_TYPES: tuple[Literal["feat", "perf", "fix"], ...] = ("feat", "perf", "fix")
SEMVER = re.compile(r"^v?(\d+)\.(\d+)\.(\d+)$")
CONVENTIONAL = re.compile(r"^(feat|fix|perf)(?:\(([^()]+)\))?!?: *(\S.*)$")
SLUG = re.compile(r"^[\w.-]+/[\w.-]+$")


def _headers(token: str | None) -> dict[str, str]:
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "homepage-api",
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


def _valid_iso(value: object) -> str | None:
    if not isinstance(value, str) or not value:
        return None
    try:
        datetime.fromisoformat(value)
    except ValueError:
        return None
    return value


def _parse_subject(message: str) -> ChangelogEntry | None:
    first_line = message.split("\n", 1)[0].strip()
    match = CONVENTIONAL.match(first_line)
    if not match:
        return None
    kind = match.group(1)
    assert kind in ("feat", "fix", "perf")
    scope = match.group(2).strip() if match.group(2) else None
    return ChangelogEntry(type=kind, scope=scope or None, subject=match.group(3).strip())


def _order_changes(changes: list[ChangelogEntry]) -> list[ChangelogEntry]:
    return [c for kind in CHANGE_TYPES for c in changes if c.type == kind]


def _version(tag: str) -> tuple[int, int, int] | None:
    match = SEMVER.match(tag)
    if not match:
        return None
    return int(match.group(1)), int(match.group(2)), int(match.group(3))


async def _get(
    client: httpx.AsyncClient, url: str, headers: dict[str, str]
) -> tuple[object | None, bool]:
    try:
        resp = await client.get(url, headers=headers)
    except httpx.HTTPError:
        return None, False
    exhausted = resp.headers.get("x-ratelimit-remaining") == "0" or resp.status_code in (403, 429)
    if resp.status_code != 200:
        return None, exhausted
    try:
        return resp.json(), exhausted
    except ValueError:
        return None, exhausted


async def fetch_repos(client: httpx.AsyncClient, settings: Settings) -> dict[str, RepoMeta] | None:
    if not settings.github_repos:
        return None
    headers = _headers(settings.github_token)
    out: dict[str, RepoMeta] = {}
    for name, slug in settings.github_repos.items():
        if not SLUG.match(slug):
            continue
        release_body, exhausted = await _get(client, f"{API}/repos/{slug}/releases/latest", headers)
        release = (
            release_body.get("tag_name")
            if isinstance(release_body, dict)
            and isinstance(release_body.get("tag_name"), str)
            and release_body["tag_name"]
            else None
        )
        last_commit: str | None = None
        if not exhausted:
            commits_body, exhausted = await _get(
                client, f"{API}/repos/{slug}/commits?per_page=1", headers
            )
            if (
                isinstance(commits_body, list)
                and commits_body
                and isinstance(commits_body[0], dict)
            ):
                commit = commits_body[0].get("commit")
                committer = commit.get("committer") if isinstance(commit, dict) else None
                last_commit = (
                    _valid_iso(committer.get("date")) if isinstance(committer, dict) else None
                )
        if release or last_commit:
            out[name] = RepoMeta(release=release, last_commit=last_commit)
        if exhausted:
            break
    if not out:
        raise RuntimeError("GitHub returned no repo metadata")
    return out


async def fetch_changelog(
    client: httpx.AsyncClient, settings: Settings
) -> list[ChangelogRelease] | None:
    repo = settings.github_changelog_repo
    if not repo or not SLUG.match(repo):
        return None
    headers = _headers(settings.github_token)
    tags_body, exhausted = await _get(client, f"{API}/repos/{repo}/tags?per_page=100", headers)
    if not isinstance(tags_body, list):
        raise RuntimeError("GitHub returned no tags")

    tags: list[tuple[tuple[int, int, int], str, str | None]] = []
    for item in tags_body:
        if not isinstance(item, dict):
            continue
        name = item.get("name")
        if not isinstance(name, str):
            continue
        ver = _version(name)
        if ver is None:
            continue
        commit = item.get("commit")
        sha = (
            commit.get("sha")
            if isinstance(commit, dict) and isinstance(commit.get("sha"), str)
            else None
        )
        tags.append((ver, name, sha))
    tags.sort(key=lambda t: t[0], reverse=True)

    releases: list[ChangelogRelease] = []
    for i in range(min(RELEASES, max(0, len(tags) - 1))):
        if exhausted:
            break
        _, head_tag, head_sha = tags[i]
        _, base_tag, _ = tags[i + 1]
        url = f"{API}/repos/{repo}/compare/{quote(base_tag, safe='')}...{quote(head_tag, safe='')}"
        body, exhausted = await _get(client, url, headers)
        if not isinstance(body, dict) or not isinstance(body.get("commits"), list):
            break
        commits = [c for c in body["commits"] if isinstance(c, dict)]
        head = next(
            (c for c in commits if c.get("sha") == head_sha), commits[-1] if commits else None
        )
        date: str | None = None
        if isinstance(head, dict):
            commit = head.get("commit")
            committer = commit.get("committer") if isinstance(commit, dict) else None
            if isinstance(committer, dict):
                date = _valid_iso(committer.get("date"))
        parsed: list[ChangelogEntry] = []
        for c in reversed(commits):
            commit = c.get("commit")
            msg = commit.get("message") if isinstance(commit, dict) else None
            if isinstance(msg, str):
                entry = _parse_subject(msg)
                if entry is not None:
                    parsed.append(entry)
        releases.append(
            ChangelogRelease(
                tag=head_tag,
                base=base_tag,
                date=date,
                changes=_order_changes(parsed),
            )
        )
    if not releases:
        raise RuntimeError("GitHub returned no changelog releases")
    return releases
