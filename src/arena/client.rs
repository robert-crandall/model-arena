use std::time::Duration;

use reqwest::Method;
use rust_home_server::apiclient::{ApiClient, ClientConfig};
use rust_home_server::auth::User;
use rust_home_server::routes::ErrorBody;
use serde::de::DeserializeOwned;

use crate::arena::{
    CodingLeaderboard, CodingLeaderboardQuery, CodingRunInput, DecideTrialInput, Leaderboard,
    LeaderboardQuery, OverrideCandidateInput, OverrideCandidateResponse, OverrideCodingRunInput,
    OverrideCodingRunResponse, PanelSelection, RecordRunInput, RecordedCodingRunOutput,
    RecordedRunOutput, RecordedShadowBoutOutput, ReplaceRosterRequest, RosterListResponse,
    RosterSlotInput, SelectPanelInput, ShadowBoutInput, ShadowLeaderboard, ShadowLeaderboardQuery,
    StartTrialInput, Trial, TrialsListResponse,
};

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ApiClientError {
    Status { status: u16, message: String },
    Transport(String),
}

impl ApiClientError {
    pub fn is_transient_spoolable(&self) -> bool {
        match self {
            Self::Transport(_) => true,
            Self::Status { status, .. } => {
                *status >= 500 || *status == 429 || *status == 408 || (300..400).contains(status)
            }
        }
    }

    pub fn is_permanent_client_rejection(&self) -> bool {
        match self {
            Self::Status { status, .. } => {
                if *status == 401 || *status == 403 || *status == 408 || *status == 429 {
                    return false;
                }
                (400..500).contains(status)
            }
            Self::Transport(_) => false,
        }
    }
}

impl std::fmt::Display for ApiClientError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Status { status, message } => write!(f, "HTTP {status}: {message}"),
            Self::Transport(msg) => write!(f, "{msg}"),
        }
    }
}

impl std::error::Error for ApiClientError {}

#[derive(Clone)]
pub struct ArenaClient {
    inner: ApiClient,
}

impl ArenaClient {
    pub fn new(cfg: &ClientConfig) -> Result<Self, String> {
        Ok(Self {
            inner: ApiClient::new(cfg)?,
        })
    }

    pub fn base_url(&self) -> &str {
        self.inner.base_url()
    }

    fn request(
        &self,
        method: Method,
        path: &str,
    ) -> Result<reqwest::RequestBuilder, ApiClientError> {
        self.inner
            .request(method, path)
            .map_err(ApiClientError::Transport)
    }

    async fn send_json<T: DeserializeOwned>(
        &self,
        req: reqwest::RequestBuilder,
        context: &str,
    ) -> Result<T, ApiClientError> {
        let resp = req.send().await.map_err(|err| {
            ApiClientError::Transport(format!("request to {context} failed: {err}"))
        })?;
        if !resp.status().is_success() {
            return Err(read_api_client_error(resp).await);
        }
        resp.json::<T>()
            .await
            .map_err(|err| ApiClientError::Transport(format!("invalid {context} response: {err}")))
    }

    pub async fn me_typed(&self, timeout: Option<Duration>) -> Result<User, ApiClientError> {
        let mut req = self.request(Method::GET, "/api/auth/me")?;
        if let Some(t) = timeout {
            req = req.timeout(t);
        }
        self.send_json(req, "/api/auth/me").await
    }

    pub async fn me(&self) -> Result<User, String> {
        self.inner.me().await
    }

    pub async fn list_users(&self) -> Result<Vec<User>, String> {
        let req = self
            .request(Method::GET, "/api/users")
            .map_err(|e| e.to_string())?;
        self.send_json(req, "/api/users")
            .await
            .map_err(|e| e.to_string())
    }

    pub async fn select_panel(
        &self,
        input: &SelectPanelInput,
        timeout: Option<Duration>,
    ) -> Result<PanelSelection, ApiClientError> {
        let mut req = self.request(Method::POST, "/api/panel/select")?.json(input);
        if let Some(t) = timeout {
            req = req.timeout(t);
        }
        self.send_json(req, "/api/panel/select").await
    }

    pub async fn record_run(
        &self,
        input: &RecordRunInput,
    ) -> Result<RecordedRunOutput, ApiClientError> {
        let req = self.request(Method::POST, "/api/runs")?.json(input);
        self.send_json(req, "/api/runs").await
    }

    pub async fn get_leaderboard(
        &self,
        query: &LeaderboardQuery,
    ) -> Result<Leaderboard, ApiClientError> {
        let mut pairs: Vec<(&str, String)> = Vec::new();
        if let Some(days) = query.days {
            pairs.push(("days", days.to_string()));
        }
        if let Some(skill) = query
            .skill
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            pairs.push(("skill", skill.to_string()));
        }
        if let Some(repo) = query
            .repo
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            pairs.push(("repo", repo.to_string()));
        }
        if let Some(from) = query.from {
            pairs.push(("from", from.to_rfc3339()));
        }
        if let Some(to) = query.to {
            pairs.push(("to", to.to_rfc3339()));
        }
        let req = self.request(Method::GET, "/api/leaderboard")?.query(&pairs);
        self.send_json(req, "/api/leaderboard").await
    }

    pub async fn list_roster(
        &self,
        skill: Option<&str>,
    ) -> Result<RosterListResponse, ApiClientError> {
        let mut req = self.request(Method::GET, "/api/roster")?;
        if let Some(s) = skill.map(str::trim).filter(|s| !s.is_empty()) {
            req = req.query(&[("skill", s)]);
        }
        self.send_json(req, "/api/roster").await
    }

    pub async fn set_roster(
        &self,
        skill: &str,
        slots: Vec<RosterSlotInput>,
    ) -> Result<RosterListResponse, ApiClientError> {
        let trimmed = skill.trim();
        if trimmed.is_empty() {
            return Err(ApiClientError::Status {
                status: 400,
                message: "skill is required".to_string(),
            });
        }
        if trimmed.contains(['/', '\\', '?', '#']) {
            return Err(ApiClientError::Status {
                status: 400,
                message: format!("invalid skill '{trimmed}'"),
            });
        }
        let req = self
            .request(Method::PUT, &format!("/api/roster/{trimmed}"))?
            .json(&ReplaceRosterRequest { slots });
        self.send_json(req, "/api/roster/{skill}").await
    }

    pub async fn list_trials(
        &self,
        skill: Option<&str>,
        status: Option<&str>,
    ) -> Result<TrialsListResponse, ApiClientError> {
        let mut pairs: Vec<(&str, &str)> = Vec::new();
        if let Some(s) = skill.map(str::trim).filter(|s| !s.is_empty()) {
            pairs.push(("skill", s));
        }
        if let Some(st) = status.map(str::trim).filter(|s| !s.is_empty()) {
            pairs.push(("status", st));
        }
        let req = self.request(Method::GET, "/api/trials")?.query(&pairs);
        self.send_json(req, "/api/trials").await
    }

    pub async fn start_trial(&self, input: &StartTrialInput) -> Result<Trial, ApiClientError> {
        let req = self.request(Method::POST, "/api/trials")?.json(input);
        self.send_json(req, "/api/trials").await
    }

    pub async fn decide_trial(
        &self,
        trial_id: i64,
        decision: &str,
    ) -> Result<Trial, ApiClientError> {
        let req = self
            .request(Method::POST, &format!("/api/trials/{trial_id}/decide"))?
            .json(&DecideTrialInput {
                decision: decision.to_string(),
            });
        self.send_json(req, "/api/trials/{id}/decide").await
    }

    pub async fn override_candidate(
        &self,
        candidate_id: i64,
        input: &OverrideCandidateInput,
    ) -> Result<OverrideCandidateResponse, ApiClientError> {
        let req = self
            .request(
                Method::POST,
                &format!("/api/candidates/{candidate_id}/override"),
            )?
            .json(input);
        self.send_json(req, "/api/candidates/{id}/override").await
    }

    pub async fn record_coding_run(
        &self,
        input: &CodingRunInput,
    ) -> Result<RecordedCodingRunOutput, ApiClientError> {
        let req = self.request(Method::POST, "/api/coding-runs")?.json(input);
        self.send_json(req, "/api/coding-runs").await
    }

    pub async fn override_coding_run(
        &self,
        coding_run_id: i64,
        input: &OverrideCodingRunInput,
    ) -> Result<OverrideCodingRunResponse, ApiClientError> {
        let req = self
            .request(
                Method::POST,
                &format!("/api/coding-runs/{coding_run_id}/override"),
            )?
            .json(input);
        self.send_json(req, "/api/coding-runs/{id}/override").await
    }

    pub async fn get_coding_leaderboard(
        &self,
        query: &CodingLeaderboardQuery,
    ) -> Result<CodingLeaderboard, ApiClientError> {
        let mut pairs: Vec<(&str, String)> = Vec::new();
        if let Some(days) = query.days {
            pairs.push(("days", days.to_string()));
        }
        if let Some(repo) = query
            .repo
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            pairs.push(("repo", repo.to_string()));
        }
        if let Some(tk) = query
            .task_kind
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            pairs.push(("taskKind", tk.to_string()));
        }
        if let Some(sb) = query
            .size_bucket
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            pairs.push(("sizeBucket", sb.to_string()));
        }
        if let Some(from) = query.from {
            pairs.push(("from", from.to_rfc3339()));
        }
        if let Some(to) = query.to {
            pairs.push(("to", to.to_rfc3339()));
        }
        let req = self
            .request(Method::GET, "/api/coding-leaderboard")?
            .query(&pairs);
        self.send_json(req, "/api/coding-leaderboard").await
    }

    pub async fn record_shadow_bout(
        &self,
        input: &ShadowBoutInput,
    ) -> Result<RecordedShadowBoutOutput, ApiClientError> {
        let req = self.request(Method::POST, "/api/shadow-bouts")?.json(input);
        self.send_json(req, "/api/shadow-bouts").await
    }

    pub async fn get_shadow_leaderboard(
        &self,
        query: &ShadowLeaderboardQuery,
    ) -> Result<ShadowLeaderboard, ApiClientError> {
        let mut pairs: Vec<(&str, String)> = Vec::new();
        if let Some(days) = query.days {
            pairs.push(("days", days.to_string()));
        }
        if let Some(track) = query
            .track
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            pairs.push(("track", track.to_string()));
        }
        if let Some(source) = query
            .champion_source
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            pairs.push(("championSource", source.to_string()));
        }
        if let Some(repo) = query
            .repo
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            pairs.push(("repo", repo.to_string()));
        }
        if let Some(from) = query.from {
            pairs.push(("from", from.to_rfc3339()));
        }
        if let Some(to) = query.to {
            pairs.push(("to", to.to_rfc3339()));
        }
        let req = self
            .request(Method::GET, "/api/shadow-leaderboard")?
            .query(&pairs);
        self.send_json(req, "/api/shadow-leaderboard").await
    }
}

async fn read_api_client_error(resp: reqwest::Response) -> ApiClientError {
    let status = resp.status();
    let code = status.as_u16();
    if status.is_redirection() {
        return ApiClientError::Status {
            status: code,
            message: format!(
                "HTTP {code} redirect (if behind Cloudflare Access, verify your Service Auth policy and cfAccessClientId/cfAccessClientSecret)"
            ),
        };
    }
    if let Ok(err_body) = resp.json::<ErrorBody>().await {
        return ApiClientError::Status {
            status: code,
            message: err_body.error,
        };
    }
    ApiClientError::Status {
        status: code,
        message: format!("HTTP {code}"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn redirects_are_transient_spoolable_and_not_permanently_rejected() {
        let redirect = ApiClientError::Status {
            status: 302,
            message: "HTTP 302 redirect".to_string(),
        };
        assert!(redirect.is_transient_spoolable());
        assert!(!redirect.is_permanent_client_rejection());
    }
}
