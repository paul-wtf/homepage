from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(case_sensitive=False, extra="ignore")

    lastfm_api_key: str | None = None
    lastfm_user: str = "SpotifyNutzeer"
    prometheus_url: str = "http://monitoring-kube-prometheus-prometheus.monitoring:9090"
    weather_lat: float | None = 48.1271
    weather_lon: float | None = 12.3827
    project_urls: dict[str, str] = {
        "linkhop": "https://linkhop.paul.wtf",
        "tidalwave": "https://tidalwave.paul.wtf",
        "studyrun": "https://studyrun.paul.wtf",
    }
    tidalwave_url: str = "https://tidalwave.paul.wtf"
    tidalwave_share_token: str | None = None
    github_token: str | None = None
    github_repos: dict[str, str] = {
        "linkhop": "paul-wtf/linkhop",
        "tidalwave": "paul-wtf/tidalwave",
        "studyrun": "paul-wtf/studyrun",
        "luna-plugins": "paul-wtf/luna-plugins",
        "streamcontroller-tidal": "paul-wtf/streamcontroller-tidal",
        "rodecaster-volume-bridge": "paul-wtf/rodecaster-volume-bridge",
        "System-Setup": "paul-wtf/nixos",
    }
    github_changelog_repo: str | None = "paul-wtf/homepage"
