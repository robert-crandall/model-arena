use axum::Json;
use axum::extract::{Path, Query, State};
use rust_home_server::auth::{AuthenticatedUser, User};
use rust_home_server::routes::{ApiError, AppState, ErrorBody};
use serde::Deserialize;
use utoipa::{IntoParams, OpenApi};
use utoipa_axum::router::OpenApiRouter;
use utoipa_axum::routes;

use crate::arena::{
    CodingLeaderboard, CodingLeaderboardQuery, CodingRunInput, DecideTrialInput, Leaderboard,
    LeaderboardQuery, OverrideCandidateInput, OverrideCandidateResponse, OverrideCodingRunInput,
    OverrideCodingRunResponse, PanelSelection, RecordRunInput, RecordedCodingRunOutput,
    RecordedRunOutput, RecordedShadowBoutOutput, ReplaceRosterRequest, RosterListResponse,
    SelectPanelInput, ShadowBoutInput, ShadowLeaderboard, ShadowLeaderboardQuery, StartTrialInput,
    Trial, TrialsListResponse, decide_trial, get_coding_leaderboard, get_leaderboard,
    get_shadow_leaderboard, list_roster, list_trials, override_candidate, override_coding_run,
    record_coding_run, record_run, record_shadow_bout, replace_roster, select_panel, start_trial,
};

#[derive(OpenApi)]
#[openapi(tags(
    (name = "users", description = "Household member directory"),
    (name = "arena", description = "Model Arena rosters, challenger trials, and subagent panel selection")
))]
struct ArenaApiDoc;

pub fn app_routes() -> OpenApiRouter<AppState> {
    OpenApiRouter::with_openapi(ArenaApiDoc::openapi())
        .routes(routes!(list_users))
        .routes(routes!(list_roster_handler))
        .routes(routes!(replace_roster_handler))
        .routes(routes!(list_trials_handler, start_trial_handler))
        .routes(routes!(decide_trial_handler))
        .routes(routes!(select_panel_handler))
        .routes(routes!(record_run_handler))
        .routes(routes!(override_candidate_handler))
        .routes(routes!(get_leaderboard_handler))
        .routes(routes!(record_coding_run_handler))
        .routes(routes!(override_coding_run_handler))
        .routes(routes!(get_coding_leaderboard_handler))
        .routes(routes!(record_shadow_bout_handler))
        .routes(routes!(get_shadow_leaderboard_handler))
}

#[utoipa::path(
    get,
    path = "/api/users",
    tag = "users",
    security(
        ("sessionCookie" = []),
        ("bearerToken" = [])
    ),
    responses(
        (status = 200, description = "Household members in this workspace", body = [User]),
        (status = 401, description = "Not signed in", body = ErrorBody)
    )
)]
async fn list_users(
    State(state): State<AppState>,
    AuthenticatedUser(_user): AuthenticatedUser,
) -> Result<Json<Vec<User>>, ApiError> {
    let raw_users = sqlx::query_as::<_, User>(
        "SELECT id, email, name, timezone, created_at, updated_at
         FROM users
         ORDER BY created_at ASC, id ASC",
    )
    .fetch_all(&state.pool)
    .await
    .map_err(|err| {
        tracing::error!(?err, "failed to list household users");
        ApiError::internal("failed to load household users")
    })?;

    let mut users = Vec::with_capacity(raw_users.len());
    for user in raw_users {
        users.push(state.hydrate_user(user).await);
    }

    Ok(Json(users))
}

#[derive(Debug, Deserialize, IntoParams)]
pub struct ListRosterQuery {
    /// Optional filter: adversarial-review or plan-tournament
    pub skill: Option<String>,
}

#[utoipa::path(
    get,
    path = "/api/roster",
    tag = "arena",
    params(ListRosterQuery),
    security(
        ("sessionCookie" = []),
        ("bearerToken" = [])
    ),
    responses(
        (status = 200, description = "Configured lineage champions and backups", body = RosterListResponse),
        (status = 400, description = "Invalid skill filter", body = ErrorBody),
        (status = 401, description = "Not signed in", body = ErrorBody)
    )
)]
async fn list_roster_handler(
    State(state): State<AppState>,
    AuthenticatedUser(user): AuthenticatedUser,
    Query(query): Query<ListRosterQuery>,
) -> Result<Json<RosterListResponse>, ApiError> {
    let roster = list_roster(&state.pool, user.id, query.skill.as_deref()).await?;
    Ok(Json(RosterListResponse { roster }))
}

#[utoipa::path(
    put,
    path = "/api/roster/{skill}",
    tag = "arena",
    params(
        ("skill" = String, Path, description = "Skill whose roster slots are replaced (adversarial-review or plan-tournament)")
    ),
    request_body = ReplaceRosterRequest,
    security(
        ("sessionCookie" = []),
        ("bearerToken" = [])
    ),
    responses(
        (status = 200, description = "Updated roster for the skill", body = RosterListResponse),
        (status = 400, description = "Invalid skill or slot payload", body = ErrorBody),
        (status = 401, description = "Not signed in", body = ErrorBody),
        (status = 409, description = "Open trial blocks changing or disabling an active champion slot", body = ErrorBody)
    )
)]
async fn replace_roster_handler(
    State(state): State<AppState>,
    AuthenticatedUser(user): AuthenticatedUser,
    Path(skill): Path<String>,
    Json(payload): Json<ReplaceRosterRequest>,
) -> Result<Json<RosterListResponse>, ApiError> {
    let roster = replace_roster(&state.pool, user.id, &skill, payload.slots).await?;
    Ok(Json(RosterListResponse { roster }))
}

#[derive(Debug, Deserialize, IntoParams)]
pub struct ListTrialsQuery {
    /// Optional status filter: active, completed, promoted, retired
    pub status: Option<String>,
}

#[utoipa::path(
    get,
    path = "/api/trials",
    tag = "arena",
    params(ListTrialsQuery),
    security(
        ("sessionCookie" = []),
        ("bearerToken" = [])
    ),
    responses(
        (status = 200, description = "Challenger trials with live completed run counts", body = TrialsListResponse),
        (status = 400, description = "Invalid status filter", body = ErrorBody),
        (status = 401, description = "Not signed in", body = ErrorBody)
    )
)]
async fn list_trials_handler(
    State(state): State<AppState>,
    AuthenticatedUser(user): AuthenticatedUser,
    Query(query): Query<ListTrialsQuery>,
) -> Result<Json<TrialsListResponse>, ApiError> {
    let trials = list_trials(&state.pool, user.id, query.status.as_deref()).await?;
    Ok(Json(TrialsListResponse { trials }))
}

#[utoipa::path(
    post,
    path = "/api/trials",
    tag = "arena",
    request_body = StartTrialInput,
    security(
        ("sessionCookie" = []),
        ("bearerToken" = [])
    ),
    responses(
        (status = 200, description = "Started challenger trial", body = Trial),
        (status = 400, description = "Invalid trial parameters", body = ErrorBody),
        (status = 401, description = "Not signed in", body = ErrorBody),
        (status = 404, description = "Lineage slot not found in roster", body = ErrorBody),
        (status = 409, description = "Open trial already exists on this slot", body = ErrorBody)
    )
)]
async fn start_trial_handler(
    State(state): State<AppState>,
    AuthenticatedUser(user): AuthenticatedUser,
    Json(payload): Json<StartTrialInput>,
) -> Result<Json<Trial>, ApiError> {
    let trial = start_trial(&state.pool, user.id, payload).await?;
    Ok(Json(trial))
}

#[utoipa::path(
    post,
    path = "/api/trials/{id}/decide",
    tag = "arena",
    params(
        ("id" = i64, Path, description = "Trial ID")
    ),
    request_body = DecideTrialInput,
    security(
        ("sessionCookie" = []),
        ("bearerToken" = [])
    ),
    responses(
        (status = 200, description = "Resolved challenger trial", body = Trial),
        (status = 400, description = "Invalid decision", body = ErrorBody),
        (status = 401, description = "Not signed in", body = ErrorBody),
        (status = 404, description = "Trial not found", body = ErrorBody),
        (status = 409, description = "Trial already decided or roster incumbent changed", body = ErrorBody)
    )
)]
async fn decide_trial_handler(
    State(state): State<AppState>,
    AuthenticatedUser(user): AuthenticatedUser,
    Path(id): Path<i64>,
    Json(payload): Json<DecideTrialInput>,
) -> Result<Json<Trial>, ApiError> {
    let trial = decide_trial(&state.pool, user.id, id, payload).await?;
    Ok(Json(trial))
}

#[utoipa::path(
    post,
    path = "/api/panel/select",
    tag = "arena",
    request_body = SelectPanelInput,
    security(
        ("sessionCookie" = []),
        ("bearerToken" = [])
    ),
    responses(
        (status = 200, description = "Selected subagent panel and prompt lenses", body = PanelSelection),
        (status = 400, description = "Invalid skill or artifactKind", body = ErrorBody),
        (status = 401, description = "Not signed in", body = ErrorBody)
    )
)]
async fn select_panel_handler(
    State(state): State<AppState>,
    AuthenticatedUser(user): AuthenticatedUser,
    Json(payload): Json<SelectPanelInput>,
) -> Result<Json<PanelSelection>, ApiError> {
    let selection = select_panel(&state.pool, user.id, payload).await?;
    Ok(Json(selection))
}

#[utoipa::path(
    post,
    path = "/api/runs",
    tag = "arena",
    request_body = RecordRunInput,
    security(
        ("sessionCookie" = []),
        ("bearerToken" = [])
    ),
    responses(
        (status = 200, description = "Recorded skill run idempotently by runKey", body = RecordedRunOutput),
        (status = 400, description = "Invalid run payload", body = ErrorBody),
        (status = 401, description = "Not signed in", body = ErrorBody)
    )
)]
async fn record_run_handler(
    State(state): State<AppState>,
    AuthenticatedUser(user): AuthenticatedUser,
    Json(payload): Json<RecordRunInput>,
) -> Result<Json<RecordedRunOutput>, ApiError> {
    let out = record_run(&state.pool, user.id, payload).await?;
    Ok(Json(out))
}

#[utoipa::path(
    post,
    path = "/api/candidates/{id}/override",
    tag = "arena",
    params(
        ("id" = i64, Path, description = "Candidate ID")
    ),
    request_body = OverrideCandidateInput,
    security(
        ("sessionCookie" = []),
        ("bearerToken" = [])
    ),
    responses(
        (status = 200, description = "Updated candidate override", body = OverrideCandidateResponse),
        (status = 400, description = "Invalid humanOverride value", body = ErrorBody),
        (status = 401, description = "Not signed in", body = ErrorBody),
        (status = 404, description = "Candidate not found", body = ErrorBody)
    )
)]
async fn override_candidate_handler(
    State(state): State<AppState>,
    AuthenticatedUser(user): AuthenticatedUser,
    Path(id): Path<i64>,
    Json(payload): Json<OverrideCandidateInput>,
) -> Result<Json<OverrideCandidateResponse>, ApiError> {
    let out = override_candidate(&state.pool, user.id, id, payload).await?;
    Ok(Json(out))
}

#[utoipa::path(
    get,
    path = "/api/leaderboard",
    tag = "arena",
    params(LeaderboardQuery),
    security(
        ("sessionCookie" = []),
        ("bearerToken" = [])
    ),
    responses(
        (status = 200, description = "Empirical model scorecards, timing percentiles, matrices, and trial comparisons", body = Leaderboard),
        (status = 400, description = "Invalid filter parameters", body = ErrorBody),
        (status = 401, description = "Not signed in", body = ErrorBody)
    )
)]
async fn get_leaderboard_handler(
    State(state): State<AppState>,
    AuthenticatedUser(user): AuthenticatedUser,
    Query(query): Query<LeaderboardQuery>,
) -> Result<Json<Leaderboard>, ApiError> {
    let lb = get_leaderboard(&state.pool, user.id, query).await?;
    Ok(Json(lb))
}

#[utoipa::path(
    post,
    path = "/api/coding-runs",
    tag = "arena",
    request_body = CodingRunInput,
    security(
        ("sessionCookie" = []),
        ("bearerToken" = [])
    ),
    responses(
        (status = 200, description = "Recorded single-model coding run idempotently by runKey", body = RecordedCodingRunOutput),
        (status = 400, description = "Invalid coding run payload", body = ErrorBody),
        (status = 401, description = "Not signed in", body = ErrorBody)
    )
)]
async fn record_coding_run_handler(
    State(state): State<AppState>,
    AuthenticatedUser(user): AuthenticatedUser,
    Json(payload): Json<CodingRunInput>,
) -> Result<Json<RecordedCodingRunOutput>, ApiError> {
    let out = record_coding_run(&state.pool, user.id, payload).await?;
    Ok(Json(out))
}

#[utoipa::path(
    post,
    path = "/api/coding-runs/{id}/override",
    tag = "arena",
    params(
        ("id" = i64, Path, description = "Coding run ID")
    ),
    request_body = OverrideCodingRunInput,
    security(
        ("sessionCookie" = []),
        ("bearerToken" = [])
    ),
    responses(
        (status = 200, description = "Updated coding run override", body = OverrideCodingRunResponse),
        (status = 400, description = "Invalid humanOverride value", body = ErrorBody),
        (status = 401, description = "Not signed in", body = ErrorBody),
        (status = 404, description = "Coding run not found", body = ErrorBody)
    )
)]
async fn override_coding_run_handler(
    State(state): State<AppState>,
    AuthenticatedUser(user): AuthenticatedUser,
    Path(id): Path<i64>,
    Json(payload): Json<OverrideCodingRunInput>,
) -> Result<Json<OverrideCodingRunResponse>, ApiError> {
    let out = override_coding_run(&state.pool, user.id, id, payload).await?;
    Ok(Json(out))
}

#[utoipa::path(
    get,
    path = "/api/coding-leaderboard",
    tag = "arena",
    params(CodingLeaderboardQuery),
    security(
        ("sessionCookie" = []),
        ("bearerToken" = [])
    ),
    responses(
        (status = 200, description = "Multi-axis coding model profiles and diff-size / task-kind slice cells", body = CodingLeaderboard),
        (status = 400, description = "Invalid filter parameters", body = ErrorBody),
        (status = 401, description = "Not signed in", body = ErrorBody)
    )
)]
async fn get_coding_leaderboard_handler(
    State(state): State<AppState>,
    AuthenticatedUser(user): AuthenticatedUser,
    Query(query): Query<CodingLeaderboardQuery>,
) -> Result<Json<CodingLeaderboard>, ApiError> {
    let lb = get_coding_leaderboard(&state.pool, user.id, query).await?;
    Ok(Json(lb))
}

#[utoipa::path(
    post,
    path = "/api/shadow-bouts",
    tag = "arena",
    request_body = ShadowBoutInput,
    security(
        ("sessionCookie" = []),
        ("bearerToken" = [])
    ),
    responses(
        (status = 200, description = "Recorded paired Champion vs Challenger shadow bout idempotently by boutKey", body = RecordedShadowBoutOutput),
        (status = 400, description = "Invalid shadow bout payload", body = ErrorBody),
        (status = 401, description = "Not signed in", body = ErrorBody)
    )
)]
async fn record_shadow_bout_handler(
    State(state): State<AppState>,
    AuthenticatedUser(user): AuthenticatedUser,
    Json(payload): Json<ShadowBoutInput>,
) -> Result<Json<RecordedShadowBoutOutput>, ApiError> {
    let out = record_shadow_bout(&state.pool, user.id, payload).await?;
    Ok(Json(out))
}

#[utoipa::path(
    get,
    path = "/api/shadow-leaderboard",
    tag = "arena",
    params(ShadowLeaderboardQuery),
    security(
        ("sessionCookie" = []),
        ("bearerToken" = [])
    ),
    responses(
        (status = 200, description = "Paired coding and orchestration shadow bout scorecards, head-to-head pairs, and recent bouts", body = ShadowLeaderboard),
        (status = 400, description = "Invalid filter parameters", body = ErrorBody),
        (status = 401, description = "Not signed in", body = ErrorBody)
    )
)]
async fn get_shadow_leaderboard_handler(
    State(state): State<AppState>,
    AuthenticatedUser(user): AuthenticatedUser,
    Query(query): Query<ShadowLeaderboardQuery>,
) -> Result<Json<ShadowLeaderboard>, ApiError> {
    let lb = get_shadow_leaderboard(&state.pool, user.id, query).await?;
    Ok(Json(lb))
}
