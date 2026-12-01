import httpx
import pytest

from homepage_api.main import create_app
from homepage_api.settings import Settings
from homepage_api.sources.github import fetch_changelog, fetch_repos

API = "https://api.github.com"


@pytest.fixture
def github_settings() -> Settings:
    return Settings(
        project_urls={},
        github_repos={"linkhop": "paul-wtf/linkhop", "tidalwave": "paul-wtf/tidalwave"},
        github_changelog_repo="paul-wtf/homepage",
    )


async def test_fetch_repos_returns_release_and_commit(respx_mock, github_settings):
    respx_mock.get(f"{API}/repos/paul-wtf/linkhop/releases/latest").mock(
        return_value=httpx.Response(200, json={"tag_name": "v0.3.2"})
    )
    respx_mock.get(f"{API}/repos/paul-wtf/linkhop/commits").mock(
        return_value=httpx.Response(
            200, json=[{"commit": {"committer": {"date": "2026-12-01T10:00:00Z"}}}]
        )
    )
    respx_mock.get(f"{API}/repos/paul-wtf/tidalwave/releases/latest").mock(
        return_value=httpx.Response(404, json={"message": "Not Found"})
    )
    respx_mock.get(f"{API}/repos/paul-wtf/tidalwave/commits").mock(
        return_value=httpx.Response(
            200, json=[{"commit": {"committer": {"date": "2026-12-01T12:30:00Z"}}}]
        )
    )

    async with httpx.AsyncClient(timeout=3.0) as client:
        data = await fetch_repos(client, github_settings)

    assert data is not None
    assert data["linkhop"].release == "v0.3.2"
    assert data["linkhop"].last_commit == "2026-12-01T10:00:00Z"
    assert data["tidalwave"].release is None
    assert data["tidalwave"].last_commit == "2026-12-01T12:30:00Z"


async def test_fetch_repos_sends_token_when_configured(respx_mock):
    settings = Settings(github_token="secret-tok", github_repos={"linkhop": "paul-wtf/linkhop"})
    rel = respx_mock.get(f"{API}/repos/paul-wtf/linkhop/releases/latest").mock(
        return_value=httpx.Response(200, json={"tag_name": "v1.0.0"})
    )
    respx_mock.get(f"{API}/repos/paul-wtf/linkhop/commits").mock(return_value=httpx.Response(404))

    async with httpx.AsyncClient(timeout=3.0) as client:
        await fetch_repos(client, settings)

    assert rel.calls.last.request.headers["authorization"] == "Bearer secret-tok"


async def test_fetch_repos_stops_on_rate_limit(respx_mock, github_settings):
    respx_mock.get(f"{API}/repos/paul-wtf/linkhop/releases/latest").mock(
        return_value=httpx.Response(
            200, json={"tag_name": "v1.0.0"}, headers={"x-ratelimit-remaining": "0"}
        )
    )
    tidal_route = respx_mock.get(f"{API}/repos/paul-wtf/tidalwave/releases/latest").mock(
        return_value=httpx.Response(200, json={"tag_name": "v2.0.0"})
    )

    async with httpx.AsyncClient(timeout=3.0) as client:
        data = await fetch_repos(client, github_settings)

    assert data is not None
    assert list(data) == ["linkhop"]
    assert tidal_route.call_count == 0


async def test_fetch_repos_raises_when_nothing_returned(respx_mock, github_settings):
    respx_mock.get(url__startswith=f"{API}/repos/").mock(return_value=httpx.Response(403))
    async with httpx.AsyncClient(timeout=3.0) as client:
        with pytest.raises(RuntimeError, match="no repo metadata"):
            await fetch_repos(client, github_settings)


async def test_fetch_changelog_parses_and_orders_releases(respx_mock, github_settings):
    respx_mock.get(f"{API}/repos/paul-wtf/homepage/tags").mock(
        return_value=httpx.Response(
            200,
            json=[
                {"name": "not-semver", "commit": {"sha": "zzz"}},
                {"name": "v0.1.0", "commit": {"sha": "aaa"}},
                {"name": "v0.2.0", "commit": {"sha": "bbb"}},
            ],
        )
    )
    respx_mock.get(f"{API}/repos/paul-wtf/homepage/compare/v0.1.0...v0.2.0").mock(
        return_value=httpx.Response(
            200,
            json={
                "commits": [
                    {
                        "sha": "c1",
                        "commit": {
                            "message": "fix(bar): tighten overflow",
                            "committer": {"date": "2026-11-30T10:00:00Z"},
                        },
                    },
                    {
                        "sha": "c2",
                        "commit": {
                            "message": "chore: bump deps",
                            "committer": {"date": "2026-11-30T11:00:00Z"},
                        },
                    },
                    {
                        "sha": "bbb",
                        "commit": {
                            "message": "feat(nav): add theme switcher\n\nbody line",
                            "committer": {"date": "2026-12-01T09:00:00Z"},
                        },
                    },
                ]
            },
        )
    )

    async with httpx.AsyncClient(timeout=3.0) as client:
        releases = await fetch_changelog(client, github_settings)

    assert releases is not None
    assert len(releases) == 1
    r = releases[0]
    assert r.tag == "v0.2.0"
    assert r.base == "v0.1.0"
    assert r.date == "2026-12-01T09:00:00Z"
    assert [(c.type, c.scope, c.subject) for c in r.changes] == [
        ("feat", "nav", "add theme switcher"),
        ("fix", "bar", "tighten overflow"),
    ]


async def test_github_endpoint_caches_and_sets_cache_control(respx_mock, github_settings):
    rel_route = respx_mock.get(f"{API}/repos/paul-wtf/linkhop/releases/latest").mock(
        return_value=httpx.Response(200, json={"tag_name": "v0.3.2"})
    )
    respx_mock.get(f"{API}/repos/paul-wtf/linkhop/commits").mock(
        return_value=httpx.Response(
            200, json=[{"commit": {"committer": {"date": "2026-12-01T10:00:00Z"}}}]
        )
    )
    respx_mock.get(f"{API}/repos/paul-wtf/tidalwave/releases/latest").mock(
        return_value=httpx.Response(404)
    )
    respx_mock.get(f"{API}/repos/paul-wtf/tidalwave/commits").mock(return_value=httpx.Response(404))
    respx_mock.get(f"{API}/repos/paul-wtf/homepage/tags").mock(return_value=httpx.Response(503))

    app = create_app(github_settings)
    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://testserver"
        ) as client,
    ):
        first = await client.get("/api/github")
        second = await client.get("/api/github")

    assert first.status_code == 200
    assert first.headers["cache-control"] == "public, max-age=3600"
    body = first.json()
    assert body["repos"] == {
        "linkhop": {"release": "v0.3.2", "last_commit": "2026-12-01T10:00:00Z"}
    }
    assert body["changelog"] is None
    assert second.status_code == 200
    assert rel_route.call_count == 1
