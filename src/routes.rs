//! HTTP API (DESIGN.md §6 "API"). See docs/API.md for response shapes.

use crate::accounts;
use crate::auth::{
    self, CurrentProfile, CurrentUser, PARENT_COOKIE, PROFILE_COOKIE, ParentAccess, Profile,
    find_profile,
};
use crate::content::{Content, ProblemEntry, ProblemOrigin, stage_for_level};
use crate::error::{ApiError, ApiJson, ApiResult};
use crate::progress::{self, ReviewTransition};
use crate::state::AppState;
use axum::{
    Json, Router,
    extract::{Path, State},
    http::StatusCode,
    response::IntoResponse,
    routing::{delete, get, post},
};
use axum_extra::extract::CookieJar;
use chrono::{DateTime, Duration, NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::{FromRow, PgPool};
use std::collections::{HashMap, HashSet};
use uuid::Uuid;

/// `/api`: auth endpoints are public; everything else needs an account
/// session (`auth::require_session`, 401 `unauthenticated`).
pub fn api_router(state: AppState) -> Router<AppState> {
    let protected = Router::new()
        .merge(accounts::session_router())
        .route("/profiles", get(list_profiles).post(create_profile))
        .route(
            "/profiles/{id}",
            axum::routing::patch(update_profile).delete(delete_profile),
        )
        .route("/session", post(create_session).delete(delete_session))
        .route("/me", get(me))
        .route("/stickers", get(stickers))
        .route("/curriculum", get(curriculum))
        .route("/units/{id}", get(unit_detail))
        .route("/lessons/{id}", get(lesson_detail))
        .route("/lessons/{id}/complete", post(complete_lesson))
        .route("/challenges/{id}", get(challenge_detail))
        .route("/challenges/{id}/complete", post(complete_challenge))
        .route("/simulasi", get(simulasi_list))
        .route("/simulasi/{id}", get(simulasi_detail))
        .route("/simulasi/{id}/complete", post(complete_simulasi))
        .route("/daily", get(daily))
        .route("/attempts", post(create_attempt))
        .route("/reports", post(create_student_report))
        .route("/parent/status", get(parent_status))
        .route("/parent/pin", post(set_pin))
        .route("/parent/unlock", post(unlock))
        .route("/parent/lock", post(lock))
        .route("/parent/report/{profile_id}", get(report))
        .route("/parent/challenges", get(parent_challenges))
        .route("/parent/challenges/{id}", get(parent_challenge_detail))
        .route(
            "/parent/reports",
            get(list_parent_reports).post(create_parent_report),
        )
        .route("/parent/reports/{id}", delete(delete_parent_report))
        .route_layer(axum::middleware::from_fn_with_state(
            state.clone(),
            auth::require_session,
        ));
    Router::new()
        .merge(accounts::public_router())
        .merge(protected)
        .fallback(api_not_found)
        .method_not_allowed_fallback(api_method_not_allowed)
        .layer(axum::middleware::from_fn_with_state(
            state,
            auth::check_origin,
        ))
}

async fn api_not_found() -> ApiError {
    ApiError::not_found("Endpoint tidak ditemukan.")
}

/// Liveness: the process is up and serving.
pub async fn healthz() -> Json<Value> {
    Json(json!({ "status": "ok" }))
}

/// Readiness: the database answers. Used by deploy/deploy.sh as health gate.
pub async fn readyz(State(state): State<AppState>) -> impl IntoResponse {
    match sqlx::query("SELECT 1").execute(&state.pool).await {
        Ok(_) => (StatusCode::OK, Json(json!({ "status": "ok" }))),
        Err(e) => {
            tracing::error!(error = %e, "readyz database check failed");
            (
                StatusCode::SERVICE_UNAVAILABLE,
                Json(json!({ "status": "error" })),
            )
        }
    }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

fn parse_profile_id(s: &str) -> ApiResult<Uuid> {
    Uuid::parse_str(s).map_err(|_| ApiError::not_found("Profil tidak ditemukan."))
}

fn local_date_sql(col: &str) -> String {
    format!("(({col} AT TIME ZONE 'UTC') + make_interval(mins => $2))::date")
}

#[derive(Debug, Clone, FromRow)]
struct LessonProgressRow {
    lesson_id: String,
    stars: i32,
    best_correct: i32,
    total: i32,
    completed_at: DateTime<Utc>,
}

#[derive(Debug, Clone, FromRow)]
struct ChallengeProgressRow {
    challenge_id: String,
    stars: i32,
    best_score: i32,
    max_score: i32,
    completed_at: DateTime<Utc>,
}

async fn lesson_progress_map(
    pool: &PgPool,
    profile_id: Uuid,
) -> ApiResult<HashMap<String, LessonProgressRow>> {
    let rows = sqlx::query_as::<_, LessonProgressRow>(
        "SELECT lesson_id, stars, best_correct, total, completed_at
         FROM lesson_progress WHERE profile_id = $1",
    )
    .bind(profile_id)
    .fetch_all(pool)
    .await?;
    Ok(rows.into_iter().map(|r| (r.lesson_id.clone(), r)).collect())
}

async fn challenge_progress_map(
    pool: &PgPool,
    profile_id: Uuid,
) -> ApiResult<HashMap<String, ChallengeProgressRow>> {
    let rows = sqlx::query_as::<_, ChallengeProgressRow>(
        "SELECT challenge_id, stars, best_score, max_score, completed_at
         FROM challenge_progress WHERE profile_id = $1",
    )
    .bind(profile_id)
    .fetch_all(pool)
    .await?;
    Ok(rows
        .into_iter()
        .map(|r| (r.challenge_id.clone(), r))
        .collect())
}

fn lesson_stars(map: &HashMap<String, LessonProgressRow>, id: &str) -> i32 {
    map.get(id).map(|r| r.stars).unwrap_or(0)
}

fn unit_stats(
    content: &Content,
    unit_id: &str,
    lp: &HashMap<String, LessonProgressRow>,
) -> (f64, i32, usize) {
    let Some(unit) = content.units.get(unit_id) else {
        return (0.0, 0, 0);
    };
    let stars: Vec<i32> = unit.lessons.iter().map(|l| lesson_stars(lp, l)).collect();
    let completed = unit.lessons.iter().filter(|l| lp.contains_key(*l)).count();
    (progress::mastery(&stars), stars.iter().sum(), completed)
}

async fn streak_for(state: &AppState, profile_id: Uuid) -> ApiResult<(i32, bool)> {
    let days = sqlx::query_scalar::<_, NaiveDate>(
        "SELECT day FROM activity_days WHERE profile_id = $1 ORDER BY day DESC LIMIT 1000",
    )
    .bind(profile_id)
    .fetch_all(&state.pool)
    .await?;
    let today = state.today();
    Ok((progress::streak(&days, today), days.first() == Some(&today)))
}

fn stars_total(
    content: &Content,
    lp: &HashMap<String, LessonProgressRow>,
    cp: &HashMap<String, ChallengeProgressRow>,
) -> i32 {
    let l: i32 = lp
        .values()
        .filter(|r| content.lessons.contains_key(&r.lesson_id))
        .map(|r| r.stars)
        .sum();
    let c: i32 = cp
        .values()
        .filter(|r| {
            content.challenges.contains_key(&r.challenge_id)
                || content.simulasi.contains_key(&r.challenge_id)
        })
        .map(|r| r.stars)
        .sum();
    l + c
}

/// Lessons with any activity, most recent first.
async fn started_lessons(state: &AppState, profile_id: Uuid) -> ApiResult<Vec<String>> {
    let ids = sqlx::query_scalar::<_, String>(
        "SELECT lesson_id FROM (
             SELECT lesson_id, created_at AS ts FROM attempts
              WHERE profile_id = $1 AND lesson_id IS NOT NULL
             UNION ALL
             SELECT lesson_id, completed_at AS ts FROM lesson_progress WHERE profile_id = $1
         ) x GROUP BY lesson_id ORDER BY MAX(ts) DESC, lesson_id",
    )
    .bind(profile_id)
    .fetch_all(&state.pool)
    .await?;
    Ok(ids
        .into_iter()
        .filter(|id| state.content.lessons.contains_key(id))
        .collect())
}

async fn record_activity<'e, E: sqlx::PgExecutor<'e>>(
    ex: E,
    profile_id: Uuid,
    day: NaiveDate,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO activity_days (profile_id, day) VALUES ($1, $2) ON CONFLICT DO NOTHING",
    )
    .bind(profile_id)
    .bind(day)
    .execute(ex)
    .await?;
    Ok(())
}

fn with_fields(mut v: Value, extra: Value) -> Value {
    if let (Value::Object(map), Value::Object(extra)) = (&mut v, extra) {
        map.extend(extra);
    }
    v
}

fn lesson_ref(
    content: &Content,
    lesson_id: &str,
    lp: &HashMap<String, LessonProgressRow>,
) -> Value {
    let lesson = &content.lessons[lesson_id];
    let unit = content.units.get(&lesson.unit);
    let level = unit.map(|u| u.level).unwrap_or(1);
    json!({
        "id": lesson.id,
        "title": lesson.title,
        "unit_id": lesson.unit,
        "unit_title": unit.map(|u| u.title.clone()),
        "domain": unit.map(|u| u.domain.clone()),
        "level": level,
        "stage": stage_for_level(level),
        "stars": lesson_stars(lp, lesson_id),
        "completed": lp.contains_key(lesson_id),
    })
}

// ---------------------------------------------------------------------------
// Profiles & session
// ---------------------------------------------------------------------------

async fn list_profiles(
    State(state): State<AppState>,
    current: CurrentUser,
) -> ApiResult<Json<Vec<Profile>>> {
    let rows = sqlx::query_as::<_, Profile>(
        "SELECT id, name, avatar, grade FROM profiles WHERE user_id = $1
         ORDER BY created_at, name",
    )
    .bind(current.user.id)
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(rows))
}

#[derive(Deserialize)]
struct CreateProfile {
    name: String,
    avatar: String,
    grade: i32,
}

#[derive(Deserialize)]
struct UpdateProfile {
    name: Option<String>,
    avatar: Option<String>,
    grade: Option<i32>,
}

fn clean_name(name: &str) -> ApiResult<String> {
    let n = name.trim();
    if n.is_empty() || n.chars().count() > 40 {
        return Err(ApiError::bad_request("Nama harus 1–40 karakter."));
    }
    Ok(n.to_string())
}

fn clean_avatar(avatar: &str) -> ApiResult<String> {
    let a = avatar.trim();
    if a.is_empty() || a.chars().count() > 64 {
        return Err(ApiError::bad_request("Avatar harus 1–64 karakter."));
    }
    Ok(a.to_string())
}

fn check_grade(grade: i32) -> ApiResult<i32> {
    if !(1..=6).contains(&grade) {
        return Err(ApiError::bad_request("Kelas harus antara 1 dan 6 (SD)."));
    }
    Ok(grade)
}

async fn create_profile(
    State(state): State<AppState>,
    current: CurrentUser,
    _parent: ParentAccess,
    ApiJson(body): ApiJson<CreateProfile>,
) -> ApiResult<(StatusCode, Json<Profile>)> {
    let name = clean_name(&body.name)?;
    let avatar = clean_avatar(&body.avatar)?;
    let grade = check_grade(body.grade)?;
    let p = sqlx::query_as::<_, Profile>(
        "INSERT INTO profiles (user_id, name, avatar, grade) VALUES ($1, $2, $3, $4)
         RETURNING id, name, avatar, grade",
    )
    .bind(current.user.id)
    .bind(name)
    .bind(avatar)
    .bind(grade)
    .fetch_one(&state.pool)
    .await?;
    Ok((StatusCode::CREATED, Json(p)))
}

async fn update_profile(
    State(state): State<AppState>,
    user: CurrentUser,
    _parent: ParentAccess,
    Path(id): Path<String>,
    ApiJson(body): ApiJson<UpdateProfile>,
) -> ApiResult<Json<Profile>> {
    let id = parse_profile_id(&id)?;
    let current = find_profile(&state.pool, user.user.id, id)
        .await?
        .ok_or_else(|| ApiError::not_found("Profil tidak ditemukan."))?;
    let name = match body.name {
        Some(n) => clean_name(&n)?,
        None => current.name,
    };
    let avatar = match body.avatar {
        Some(a) => clean_avatar(&a)?,
        None => current.avatar,
    };
    let grade = match body.grade {
        Some(g) => check_grade(g)?,
        None => current.grade,
    };
    let p = sqlx::query_as::<_, Profile>(
        "UPDATE profiles SET name = $2, avatar = $3, grade = $4 WHERE id = $1 AND user_id = $5
         RETURNING id, name, avatar, grade",
    )
    .bind(id)
    .bind(name)
    .bind(avatar)
    .bind(grade)
    .bind(user.user.id)
    .fetch_one(&state.pool)
    .await?;
    Ok(Json(p))
}

async fn delete_profile(
    State(state): State<AppState>,
    current: CurrentUser,
    _parent: ParentAccess,
    Path(id): Path<String>,
) -> ApiResult<StatusCode> {
    let id = parse_profile_id(&id)?;
    let res = sqlx::query("DELETE FROM profiles WHERE id = $1 AND user_id = $2")
        .bind(id)
        .bind(current.user.id)
        .execute(&state.pool)
        .await?;
    if res.rows_affected() == 0 {
        return Err(ApiError::not_found("Profil tidak ditemukan."));
    }
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
struct SessionBody {
    profile_id: Uuid,
}

async fn create_session(
    State(state): State<AppState>,
    current: CurrentUser,
    jar: CookieJar,
    ApiJson(body): ApiJson<SessionBody>,
) -> ApiResult<(CookieJar, Json<Profile>)> {
    let p = find_profile(&state.pool, current.user.id, body.profile_id)
        .await?
        .ok_or_else(|| ApiError::not_found("Profil tidak ditemukan."))?;
    let jar = jar.add(auth::profile_cookie(&state, p.id));
    Ok((jar, Json(p)))
}

async fn delete_session(jar: CookieJar) -> (CookieJar, StatusCode) {
    (
        jar.remove(auth::removal_cookie(PROFILE_COOKIE)),
        StatusCode::NO_CONTENT,
    )
}

// ---------------------------------------------------------------------------
// Student endpoints
// ---------------------------------------------------------------------------

#[derive(Debug, FromRow)]
struct AttemptStickerCounts {
    total_attempts: i64,
    comebacks: i64,
    hint_assisted_solves: i64,
}

fn clamp_u32(v: i64) -> u32 {
    u32::try_from(v.max(0)).unwrap_or(u32::MAX)
}

async fn compute_stickers(
    pool: &PgPool,
    content: &Content,
    profile_id: Uuid,
    lp: &HashMap<String, LessonProgressRow>,
    cp: &HashMap<String, ChallengeProgressRow>,
) -> ApiResult<Vec<progress::StickerStatus>> {
    let counts = sqlx::query_as::<_, AttemptStickerCounts>(
        "WITH ordered AS (
             SELECT
                 problem_id,
                 result,
                 first_try,
                 hints_used,
                 LAG(result) OVER (PARTITION BY problem_id ORDER BY created_at, id) AS prev_result
             FROM attempts
             WHERE profile_id = $1
         )
         SELECT
             COUNT(*)::bigint AS total_attempts,
             COUNT(DISTINCT problem_id) FILTER (
                 WHERE result = 'correct' AND (NOT first_try OR prev_result = 'incorrect')
             )::bigint AS comebacks,
             COUNT(*) FILTER (
                 WHERE result = 'correct' AND hints_used > 0
             )::bigint AS hint_assisted_solves
         FROM ordered",
    )
    .bind(profile_id)
    .fetch_one(pool)
    .await?;

    let mut lessons_completed: u32 = 0;
    let mut three_star_lessons: u32 = 0;
    let mut explored_domains: HashSet<&str> = HashSet::new();

    for (lesson_id, row) in lp {
        let Some(lesson) = content.lessons.get(lesson_id) else {
            continue;
        };
        lessons_completed = lessons_completed.saturating_add(1);
        if row.stars >= 3 {
            three_star_lessons = three_star_lessons.saturating_add(1);
        }
        if let Some(unit) = content.units.get(&lesson.unit)
            && content.domains.iter().any(|d| d.id == unit.domain)
        {
            explored_domains.insert(unit.domain.as_str());
        }
    }

    let units_mastered = content
        .units
        .values()
        .filter(|unit| {
            let stars: Vec<i32> = unit.lessons.iter().map(|l| lesson_stars(lp, l)).collect();
            progress::is_unit_mastered(&stars)
        })
        .count() as u32;

    let challenges_completed = cp
        .keys()
        .filter(|id| content.challenges.contains_key(*id))
        .count() as u32;

    let simulasi_completed = cp
        .keys()
        .filter(|id| content.simulasi.contains_key(*id))
        .count() as u32;

    let stats = progress::StickerStats {
        total_attempts: clamp_u32(counts.total_attempts),
        comebacks: clamp_u32(counts.comebacks),
        hint_assisted_solves: clamp_u32(counts.hint_assisted_solves),
        lessons_completed,
        three_star_lessons,
        units_mastered,
        domains_explored: explored_domains.len() as u32,
        total_domains: (content.domains.len() as u32).max(1),
        challenges_completed,
        simulasi_completed,
    };

    Ok(progress::evaluate_stickers(&stats))
}

async fn me(
    State(state): State<AppState>,
    CurrentProfile(profile): CurrentProfile,
) -> ApiResult<Json<Value>> {
    let content = &state.content;
    let lp = lesson_progress_map(&state.pool, profile.id).await?;
    let cp = challenge_progress_map(&state.pool, profile.id).await?;
    let (streak, active_today) = streak_for(&state, profile.id).await?;
    let stickers = compute_stickers(&state.pool, content, profile.id, &lp, &cp).await?;
    let stickers_earned = stickers.iter().filter(|s| s.earned).count();
    let stickers_total = stickers.len();
    let due = sqlx::query_scalar::<_, String>(
        "SELECT problem_id FROM review_items WHERE profile_id = $1 AND due_on <= $2",
    )
    .bind(profile.id)
    .bind(state.today())
    .fetch_all(&state.pool)
    .await?;
    let due_reviews = due
        .iter()
        .filter(|p| content.problems.contains_key(*p))
        .count();
    let last_lesson = started_lessons(&state, profile.id)
        .await?
        .first()
        .map(|id| lesson_ref(content, id, &lp));
    Ok(Json(json!({
        "stage": stage_for_level(profile.grade),
        "profile": profile,
        "streak": streak,
        "active_today": active_today,
        "stars_total": stars_total(content, &lp, &cp),
        "due_reviews": due_reviews,
        "stickers_earned": stickers_earned,
        "stickers_total": stickers_total,
        "last_lesson": last_lesson,
    })))
}

async fn stickers(
    State(state): State<AppState>,
    CurrentProfile(profile): CurrentProfile,
) -> ApiResult<Json<Value>> {
    let content = &state.content;
    let lp = lesson_progress_map(&state.pool, profile.id).await?;
    let cp = challenge_progress_map(&state.pool, profile.id).await?;
    let items = compute_stickers(&state.pool, content, profile.id, &lp, &cp).await?;
    let earned_count = items.iter().filter(|s| s.earned).count();
    let total_count = items.len();
    Ok(Json(json!({
        "stickers": items,
        "earned_count": earned_count,
        "total_count": total_count,
    })))
}

async fn curriculum(
    State(state): State<AppState>,
    CurrentProfile(profile): CurrentProfile,
) -> ApiResult<Json<Value>> {
    let content = &state.content;
    let lp = lesson_progress_map(&state.pool, profile.id).await?;
    let units: Vec<Value> = content
        .ordered_units()
        .map(|u| {
            let (mastery, stars, completed) = unit_stats(content, &u.id, &lp);
            json!({
                "id": u.id,
                "domain": u.domain,
                "level": u.level,
                "stage": stage_for_level(u.level),
                "title": u.title,
                "description": u.description,
                "competitions": u.competitions,
                "lesson_count": u.lessons.len(),
                "challenge_count": u.challenges.len(),
                "lessons_completed": completed,
                "mastery": mastery,
                "stars": stars,
                "max_stars": u.lessons.len() * 3,
            })
        })
        .collect();
    Ok(Json(json!({ "domains": content.domains, "units": units })))
}

async fn unit_detail(
    State(state): State<AppState>,
    CurrentProfile(profile): CurrentProfile,
    Path(id): Path<String>,
) -> ApiResult<Json<Value>> {
    let content = &state.content;
    let unit = content
        .units
        .get(&id)
        .ok_or_else(|| ApiError::not_found("Unit tidak ditemukan."))?;
    let lp = lesson_progress_map(&state.pool, profile.id).await?;
    let cp = challenge_progress_map(&state.pool, profile.id).await?;
    let (mastery, stars, completed) = unit_stats(content, &unit.id, &lp);
    let domain = content.domains.iter().find(|d| d.id == unit.domain);
    let lessons: Vec<Value> = unit
        .lessons
        .iter()
        .filter_map(|lid| content.lessons.get(lid))
        .map(|l| {
            let row = lp.get(&l.id);
            json!({
                "id": l.id,
                "title": l.title,
                "summary": l.summary,
                "skills": l.skills,
                "step_count": l.steps.len(),
                "practice_count": l.practice.len(),
                "stars": row.map(|r| r.stars).unwrap_or(0),
                "completed": row.is_some(),
                "best_correct": row.map(|r| r.best_correct),
                "total": row.map(|r| r.total),
            })
        })
        .collect();
    let challenges: Vec<Value> = unit
        .challenges
        .iter()
        .filter_map(|cid| content.challenges.get(cid))
        .map(|c| {
            let row = cp.get(&c.id);
            json!({
                "id": c.id,
                "title": c.title,
                "level": c.level,
                "time_limit_minutes": c.time_limit_minutes,
                "problem_count": c.problems.len(),
                "max_score": c.max_score(),
                "stars": row.map(|r| r.stars).unwrap_or(0),
                "completed": row.is_some(),
                "best_score": row.map(|r| r.best_score),
            })
        })
        .collect();
    Ok(Json(json!({
        "id": unit.id,
        "domain": unit.domain,
        "domain_title": domain.map(|d| d.title.clone()),
        "color": domain.map(|d| d.color.clone()),
        "level": unit.level,
        "stage": stage_for_level(unit.level),
        "title": unit.title,
        "description": unit.description,
        "competitions": unit.competitions,
        "mastery": mastery,
        "stars": stars,
        "max_stars": unit.lessons.len() * 3,
        "lessons_completed": completed,
        "lessons": lessons,
        "challenges": challenges,
    })))
}

async fn lesson_detail(
    State(state): State<AppState>,
    CurrentProfile(profile): CurrentProfile,
    Path(id): Path<String>,
) -> ApiResult<Json<Value>> {
    let content = &state.content;
    let lesson = content
        .lessons
        .get(&id)
        .ok_or_else(|| ApiError::not_found("Pelajaran tidak ditemukan."))?;
    let unit = content.units.get(&lesson.unit);
    let level = unit.map(|u| u.level).unwrap_or(1);
    let row = sqlx::query_as::<_, LessonProgressRow>(
        "SELECT lesson_id, stars, best_correct, total, completed_at
         FROM lesson_progress WHERE profile_id = $1 AND lesson_id = $2",
    )
    .bind(profile.id)
    .bind(&lesson.id)
    .fetch_optional(&state.pool)
    .await?;
    let v = serde_json::to_value(lesson).map_err(anyhow::Error::from)?;
    Ok(Json(with_fields(
        v,
        json!({
            "level": level,
            "stage": stage_for_level(level),
            "domain": unit.map(|u| u.domain.clone()),
            "unit_title": unit.map(|u| u.title.clone()),
            "stars": row.as_ref().map(|r| r.stars).unwrap_or(0),
            "completed": row.is_some(),
        }),
    )))
}

async fn challenge_detail(
    State(state): State<AppState>,
    CurrentProfile(profile): CurrentProfile,
    Path(id): Path<String>,
) -> ApiResult<Json<Value>> {
    let content = &state.content;
    let ch = content
        .challenges
        .get(&id)
        .ok_or_else(|| ApiError::not_found("Tantangan tidak ditemukan."))?;
    let unit = content.units.get(&ch.unit);
    let row = sqlx::query_as::<_, ChallengeProgressRow>(
        "SELECT challenge_id, stars, best_score, max_score, completed_at
         FROM challenge_progress WHERE profile_id = $1 AND challenge_id = $2",
    )
    .bind(profile.id)
    .bind(&ch.id)
    .fetch_optional(&state.pool)
    .await?;
    let v = serde_json::to_value(ch).map_err(anyhow::Error::from)?;
    Ok(Json(with_fields(
        v,
        json!({
            "stage": stage_for_level(ch.level),
            "domain": unit.map(|u| u.domain.clone()),
            "unit_title": unit.map(|u| u.title.clone()),
            "max_score": ch.max_score(),
            "stars": row.as_ref().map(|r| r.stars).unwrap_or(0),
            "completed": row.is_some(),
            "best_score": row.as_ref().map(|r| r.best_score),
        }),
    )))
}

/// Parent Area: every challenge in curriculum order, for the worksheet picker.
/// Content only (no progress), so no profile is needed.
async fn parent_challenges(
    State(state): State<AppState>,
    _current: CurrentUser,
    _parent: ParentAccess,
) -> ApiResult<Json<Value>> {
    let content = &state.content;
    let items: Vec<Value> = content
        .ordered_units()
        .flat_map(|unit| {
            let domain = content.domains.iter().find(|d| d.id == unit.domain);
            unit.challenges
                .iter()
                .filter_map(|cid| content.challenges.get(cid))
                .map(move |ch| {
                    json!({
                        "id": ch.id,
                        "title": ch.title,
                        "level": ch.level,
                        "stage": stage_for_level(ch.level),
                        "domain": unit.domain,
                        "domain_title": domain.map(|d| d.title.clone()),
                        "unit_id": unit.id,
                        "unit_title": unit.title,
                        "problem_count": ch.problems.len(),
                        "max_score": ch.max_score(),
                    })
                })
        })
        .collect();
    Ok(Json(Value::Array(items)))
}

/// Parent Area: full challenge content (with answers) for printing.
async fn parent_challenge_detail(
    State(state): State<AppState>,
    _current: CurrentUser,
    _parent: ParentAccess,
    Path(id): Path<String>,
) -> ApiResult<Json<Value>> {
    let content = &state.content;
    let ch = content
        .challenges
        .get(&id)
        .ok_or_else(|| ApiError::not_found("Tantangan tidak ditemukan."))?;
    let unit = content.units.get(&ch.unit);
    let domain = unit.and_then(|u| content.domains.iter().find(|d| d.id == u.domain));
    let v = serde_json::to_value(ch).map_err(anyhow::Error::from)?;
    Ok(Json(with_fields(
        v,
        json!({
            "stage": stage_for_level(ch.level),
            "domain": unit.map(|u| u.domain.clone()),
            "domain_title": domain.map(|d| d.title.clone()),
            "unit_title": unit.map(|u| u.title.clone()),
            "max_score": ch.max_score(),
        }),
    )))
}

fn simulasi_problem_item(entry: &ProblemEntry, points: i32) -> Value {
    let v = serde_json::to_value(&entry.problem).unwrap_or(Value::Null);
    with_fields(
        v,
        json!({
            "points": points,
            "lesson_id": entry.lesson_id,
            "challenge_id": entry.challenge_id,
            "unit_id": entry.unit_id,
            "domain": entry.domain,
            "level": entry.level,
            "stage": stage_for_level(entry.level),
        }),
    )
}

async fn simulasi_list(
    State(state): State<AppState>,
    CurrentProfile(profile): CurrentProfile,
) -> ApiResult<Json<Value>> {
    let content = &state.content;
    let cp = challenge_progress_map(&state.pool, profile.id).await?;
    let items: Vec<Value> = content
        .ordered_simulasi()
        .map(|sim| {
            let row = cp.get(&sim.id);
            let sections: Vec<Value> = sim
                .sections
                .iter()
                .map(|s| {
                    json!({
                        "title": s.title,
                        "points": s.points,
                        "problem_count": s.problem_ids.len(),
                    })
                })
                .collect();
            let max_points = sim.max_points();
            let best_total = row.map(|r| r.max_score.min(max_points));
            let best_score = row.map(|r| r.best_score.min(r.max_score.min(max_points)));
            json!({
                "id": sim.id,
                "title": sim.title,
                "description": sim.description,
                "levels": sim.levels,
                "stage": sim.stage(),
                "time_limit_minutes": sim.time_limit_minutes,
                "problem_count": sim.problem_count(),
                "max_points": max_points,
                "sections": sections,
                "stars": row.map(|r| r.stars).unwrap_or(0),
                "completed": row.is_some(),
                "best_score": best_score,
                "best_total": best_total,
                "completed_at": row.map(|r| r.completed_at),
            })
        })
        .collect();
    Ok(Json(Value::Array(items)))
}

async fn simulasi_detail(
    State(state): State<AppState>,
    CurrentProfile(profile): CurrentProfile,
    Path(id): Path<String>,
) -> ApiResult<Json<Value>> {
    let content = &state.content;
    let sim = content
        .simulasi
        .get(&id)
        .ok_or_else(|| ApiError::not_found("Simulasi tidak ditemukan."))?;
    let row = sqlx::query_as::<_, ChallengeProgressRow>(
        "SELECT challenge_id, stars, best_score, max_score, completed_at
         FROM challenge_progress WHERE profile_id = $1 AND challenge_id = $2",
    )
    .bind(profile.id)
    .bind(&sim.id)
    .fetch_optional(&state.pool)
    .await?;
    let sections: Vec<Value> = sim
        .sections
        .iter()
        .map(|s| {
            let problems: Vec<Value> = s
                .problem_ids
                .iter()
                .filter_map(|pid| content.problems.get(pid))
                .map(|entry| simulasi_problem_item(entry, s.points))
                .collect();
            json!({
                "title": s.title,
                "points": s.points,
                "problems": problems,
            })
        })
        .collect();
    let max_points = sim.max_points();
    let best_total = row.as_ref().map(|r| r.max_score.min(max_points));
    let best_score = row
        .as_ref()
        .map(|r| r.best_score.min(r.max_score.min(max_points)));
    Ok(Json(json!({
        "id": sim.id,
        "title": sim.title,
        "description": sim.description,
        "levels": sim.levels,
        "stage": sim.stage(),
        "time_limit_minutes": sim.time_limit_minutes,
        "problem_count": sim.problem_count(),
        "max_points": max_points,
        "stars": row.as_ref().map(|r| r.stars).unwrap_or(0),
        "completed": row.is_some(),
        "best_score": best_score,
        "best_total": best_total,
        "completed_at": row.as_ref().map(|r| r.completed_at),
        "sections": sections,
    })))
}

fn daily_item(
    entry: &ProblemEntry,
    reason: &str,
    review_box: Option<i32>,
    review_problem_id: Option<&str>,
) -> Value {
    let v = serde_json::to_value(&entry.problem).unwrap_or(Value::Null);
    with_fields(
        v,
        json!({
            "lesson_id": entry.lesson_id,
            "challenge_id": entry.challenge_id,
            "unit_id": entry.unit_id,
            "domain": entry.domain,
            "level": entry.level,
            "stage": stage_for_level(entry.level),
            "reason": reason,
            "box": review_box,
            "review_problem_id": review_problem_id,
        }),
    )
}

fn pick_review_sibling<'a>(
    content: &'a Content,
    orig_pid: &str,
    started_set: &HashSet<&str>,
    in_review: &HashSet<&str>,
    chosen: &HashSet<String>,
    last_attempt: &HashMap<&str, DateTime<Utc>>,
    local_date: impl Fn(DateTime<Utc>) -> NaiveDate,
) -> Option<&'a ProblemEntry> {
    let orig = content.problems.get(orig_pid)?;
    content
        .review_sibling_candidates(orig_pid, started_set)
        .into_iter()
        .filter(|(cand, _)| {
            let pid = cand.problem.id.as_str();
            !in_review.contains(pid) && !chosen.contains(pid)
        })
        .min_by_key(|(cand, tier)| {
            let ts = last_attempt.get(cand.problem.id.as_str()).copied();
            (
                *tier,
                (cand.problem.difficulty - orig.problem.difficulty).abs(),
                ts.map(&local_date),
                ts,
                cand.index,
                cand.problem.id.as_str(),
            )
        })
        .map(|(cand, _)| cand)
}

const DAILY_SIZE: usize = 10;

async fn daily(
    State(state): State<AppState>,
    CurrentProfile(profile): CurrentProfile,
) -> ApiResult<Json<Value>> {
    let content = &state.content;
    let size = DAILY_SIZE;
    let today = state.today();

    let reviews = sqlx::query_as::<_, (String, i32, NaiveDate)>(
        "SELECT problem_id, box, due_on FROM review_items WHERE profile_id = $1",
    )
    .bind(profile.id)
    .fetch_all(&state.pool)
    .await?;
    let in_review: HashSet<&str> = reviews.iter().map(|r| r.0.as_str()).collect();
    let mut due: Vec<&(String, i32, NaiveDate)> = reviews
        .iter()
        .filter(|r| r.2 <= today && content.problems.contains_key(&r.0))
        .collect();
    due.sort_by(|a, b| (a.2, a.1, &a.0).cmp(&(b.2, b.1, &b.0)));

    let needs_history = due
        .iter()
        .take(size)
        .any(|(_, b, _)| progress::should_substitute_review(*b))
        || due.len() < size;

    let (started, last_attempt) = if needs_history {
        let started = started_lessons(&state, profile.id).await?;
        let last_attempt = sqlx::query_as::<_, (String, DateTime<Utc>)>(
            "SELECT problem_id, MAX(created_at) FROM attempts WHERE profile_id = $1
             GROUP BY problem_id ORDER BY MAX(created_at) ASC, problem_id",
        )
        .bind(profile.id)
        .fetch_all(&state.pool)
        .await?;
        (started, last_attempt)
    } else {
        (Vec::new(), Vec::new())
    };
    let started_set: HashSet<&str> = started.iter().map(|s| s.as_str()).collect();
    let last_attempt_map: HashMap<&str, DateTime<Utc>> = last_attempt
        .iter()
        .map(|(pid, ts)| (pid.as_str(), *ts))
        .collect();

    let mut chosen: HashSet<String> = HashSet::new();
    let mut items: Vec<Value> = Vec::new();
    for (pid, b, _) in due.into_iter().take(size) {
        if progress::should_substitute_review(*b)
            && let Some(sub) = pick_review_sibling(
                content,
                pid,
                &started_set,
                &in_review,
                &chosen,
                &last_attempt_map,
                |ts| state.local_date(ts),
            )
        {
            items.push(daily_item(sub, "review", Some(*b), Some(pid.as_str())));
            chosen.insert(sub.problem.id.clone());
        } else {
            items.push(daily_item(&content.problems[pid], "review", Some(*b), None));
            chosen.insert(pid.clone());
        }
    }
    let review_count = items.len();

    // New problems: unattempted practice problems from started lessons,
    // round-robin across lessons (most recently active first).
    let mut new_count = 0;
    let mut refresh_count = 0;
    if items.len() < size {
        let attempted: HashSet<&str> = last_attempt.iter().map(|r| r.0.as_str()).collect();

        let mut queues: Vec<std::collections::VecDeque<&str>> = started
            .iter()
            .map(|lid| {
                content.lessons[lid]
                    .practice
                    .iter()
                    .map(|p| p.id.as_str())
                    .filter(|pid| {
                        !attempted.contains(pid)
                            && !in_review.contains(pid)
                            && !chosen.contains(*pid)
                    })
                    .collect()
            })
            .collect();
        'outer: loop {
            let mut progressed = false;
            for q in queues.iter_mut() {
                if items.len() >= size {
                    break 'outer;
                }
                if let Some(pid) = q.pop_front() {
                    items.push(daily_item(&content.problems[pid], "new", None, None));
                    chosen.insert(pid.to_string());
                    new_count += 1;
                    progressed = true;
                }
            }
            if !progressed {
                break;
            }
        }

        // Refresh: least-recently attempted practice problems from started
        // lessons that are not scheduled in Leitner.
        for (pid, _) in &last_attempt {
            if items.len() >= size {
                break;
            }
            let Some(entry) = content.problems.get(pid) else {
                continue;
            };
            let in_started = entry
                .lesson_id
                .as_deref()
                .is_some_and(|l| started_set.contains(l));
            if entry.origin == ProblemOrigin::Practice
                && in_started
                && !in_review.contains(pid.as_str())
                && !chosen.contains(pid)
            {
                items.push(daily_item(entry, "refresh", None, None));
                chosen.insert(pid.clone());
                refresh_count += 1;
            }
        }
    }

    Ok(Json(json!({
        "size": size,
        "review_count": review_count,
        "new_count": new_count,
        "refresh_count": refresh_count,
        "problems": items,
    })))
}

const MAX_RESPONSE_BYTES: usize = 2048;
const MAX_RESPONSE_TRIES: usize = 5;
const MAX_RESPONSE_STR_CHARS: usize = 128;

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct AttemptResponsePayload {
    tries: Vec<StoredResponsePayload>,
}

#[derive(Deserialize, Serialize)]
#[serde(tag = "type", rename_all = "snake_case", deny_unknown_fields)]
enum StoredResponsePayload {
    Choice {
        index: usize,
    },
    Number {
        value: String,
    },
    Fraction {
        numerator: String,
        denominator: String,
    },
    Text {
        value: String,
    },
}

impl StoredResponsePayload {
    fn strings_within_limit(&self) -> bool {
        match self {
            StoredResponsePayload::Choice { .. } => true,
            StoredResponsePayload::Number { value } | StoredResponsePayload::Text { value } => {
                value.chars().count() <= MAX_RESPONSE_STR_CHARS
            }
            StoredResponsePayload::Fraction {
                numerator,
                denominator,
            } => {
                numerator.chars().count() <= MAX_RESPONSE_STR_CHARS
                    && denominator.chars().count() <= MAX_RESPONSE_STR_CHARS
            }
        }
    }
}

/// Validate and normalize an optional `response` JSON payload.
/// Malformed or oversized payloads are logged and dropped (`None`) so an
/// optional diagnostic field never causes an attempt or report to be lost.
fn sanitize_attempt_response(raw: Option<Value>, context: &'static str) -> Option<Value> {
    let val = match raw {
        None | Some(Value::Null) => return None,
        Some(v) => v,
    };
    let parsed: AttemptResponsePayload = match serde_json::from_value(val) {
        Ok(p) => p,
        Err(error) => {
            tracing::warn!(context, %error, "dropping malformed attempt response");
            return None;
        }
    };
    if parsed.tries.is_empty() || parsed.tries.len() > MAX_RESPONSE_TRIES {
        tracing::warn!(
            context,
            tries = parsed.tries.len(),
            "dropping attempt response with out-of-range tries count"
        );
        return None;
    }
    if !parsed
        .tries
        .iter()
        .all(StoredResponsePayload::strings_within_limit)
    {
        tracing::warn!(
            context,
            "dropping attempt response with field exceeding {MAX_RESPONSE_STR_CHARS} chars"
        );
        return None;
    }
    let encoded = match serde_json::to_vec(&parsed) {
        Ok(b) => b,
        Err(error) => {
            tracing::warn!(context, %error, "failed to encode attempt response");
            return None;
        }
    };
    if encoded.len() > MAX_RESPONSE_BYTES {
        tracing::warn!(
            context,
            bytes = encoded.len(),
            "dropping oversized attempt response"
        );
        return None;
    }
    serde_json::to_value(&parsed).ok()
}

#[derive(Deserialize)]
struct AttemptBody {
    problem_id: String,
    #[serde(default)]
    lesson_id: Option<String>,
    #[serde(default)]
    unit_id: Option<String>,
    source: String,
    result: String,
    first_try: bool,
    #[serde(default)]
    hints_used: i32,
    #[serde(default)]
    duration_ms: i64,
    #[serde(default)]
    response: Option<Value>,
    #[serde(default)]
    review_problem_id: Option<String>,
}

async fn create_attempt(
    State(state): State<AppState>,
    CurrentProfile(profile): CurrentProfile,
    ApiJson(body): ApiJson<AttemptBody>,
) -> ApiResult<(StatusCode, Json<Value>)> {
    let entry = state
        .content
        .problems
        .get(&body.problem_id)
        .ok_or_else(|| {
            ApiError::bad_request(format!("Soal `{}` tidak dikenal.", body.problem_id))
        })?;
    if !progress::SOURCES.contains(&body.source.as_str()) {
        return Err(ApiError::bad_request(format!(
            "source harus salah satu dari: {}",
            progress::SOURCES.join(", ")
        )));
    }
    if !progress::RESULTS.contains(&body.result.as_str()) {
        return Err(ApiError::bad_request(format!(
            "result harus salah satu dari: {}",
            progress::RESULTS.join(", ")
        )));
    }
    if body.hints_used < 0 || body.duration_ms < 0 {
        return Err(ApiError::bad_request(
            "hints_used dan duration_ms tidak boleh negatif.",
        ));
    }
    let review_origin_entry = match body.review_problem_id.as_deref() {
        Some(rpid) if rpid != body.problem_id.as_str() => {
            if body.source != "daily" {
                return Err(ApiError::bad_request(
                    "review_problem_id hanya berlaku untuk source `daily`.",
                ));
            }
            let orig = state.content.problems.get(rpid).ok_or_else(|| {
                ApiError::bad_request(format!("Soal ulangan `{rpid}` tidak dikenal."))
            })?;
            if !state.content.is_review_sibling(rpid, &body.problem_id) {
                return Err(ApiError::bad_request(
                    "Soal tidak cocok sebagai pengganti ulangan.",
                ));
            }
            Some(orig)
        }
        _ => None,
    };
    let response = sanitize_attempt_response(body.response, "create_attempt");
    let hints_used = body.hints_used.min(10);
    let duration_ms = body.duration_ms.min(i32::MAX as i64) as i32;
    // Content is authoritative for where a problem lives; the client's values
    // are only used when content has none (challenge problems have no lesson).
    let lesson_id = entry.lesson_id.clone().or(body.lesson_id);
    let unit_id = Some(entry.unit_id.clone()).or(body.unit_id);
    let today = state.today();

    let mut tx = state.pool.begin().await?;
    let id = sqlx::query_scalar::<_, i64>(
        "INSERT INTO attempts (profile_id, problem_id, lesson_id, unit_id, source, result,
                               first_try, hints_used, duration_ms, response)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id",
    )
    .bind(profile.id)
    .bind(&body.problem_id)
    .bind(&lesson_id)
    .bind(&unit_id)
    .bind(&body.source)
    .bind(&body.result)
    .bind(body.first_try)
    .bind(hints_used)
    .bind(duration_ms)
    .bind(&response)
    .fetch_one(&mut *tx)
    .await?;
    record_activity(&mut *tx, profile.id, today).await?;

    let (review_target_id, review_target_lesson_id, current) = if let Some(orig) =
        review_origin_entry
    {
        let orig_current = sqlx::query_as::<_, (i32, NaiveDate)>(
                "SELECT box, due_on FROM review_items WHERE profile_id = $1 AND problem_id = $2 FOR UPDATE",
            )
            .bind(profile.id)
            .bind(&orig.problem.id)
            .fetch_optional(&mut *tx)
            .await?;
        if orig_current.is_some() {
            (orig.problem.id.as_str(), &orig.lesson_id, orig_current)
        } else {
            let self_current = sqlx::query_as::<_, (i32, NaiveDate)>(
                    "SELECT box, due_on FROM review_items WHERE profile_id = $1 AND problem_id = $2 FOR UPDATE",
                )
                .bind(profile.id)
                .bind(&body.problem_id)
                .fetch_optional(&mut *tx)
                .await?;
            (body.problem_id.as_str(), &lesson_id, self_current)
        }
    } else {
        let self_current = sqlx::query_as::<_, (i32, NaiveDate)>(
                "SELECT box, due_on FROM review_items WHERE profile_id = $1 AND problem_id = $2 FOR UPDATE",
            )
            .bind(profile.id)
            .bind(&body.problem_id)
            .fetch_optional(&mut *tx)
            .await?;
        (body.problem_id.as_str(), &lesson_id, self_current)
    };
    let outcome = progress::outcome(&body.result, body.first_try);
    let transition = progress::next_review(current, outcome, today);
    let review = match transition {
        ReviewTransition::Upsert { r#box, due_on } => {
            sqlx::query(
                "INSERT INTO review_items (profile_id, problem_id, lesson_id, box, due_on)
                 VALUES ($1, $2, $3, $4, $5)
                 ON CONFLICT (profile_id, problem_id)
                 DO UPDATE SET box = EXCLUDED.box, due_on = EXCLUDED.due_on, lesson_id = EXCLUDED.lesson_id",
            )
            .bind(profile.id)
            .bind(review_target_id)
            .bind(review_target_lesson_id)
            .bind(r#box)
            .bind(due_on)
            .execute(&mut *tx)
            .await?;
            Some(json!({ "box": r#box, "due_on": due_on }))
        }
        ReviewTransition::Remove => {
            sqlx::query("DELETE FROM review_items WHERE profile_id = $1 AND problem_id = $2")
                .bind(profile.id)
                .bind(review_target_id)
                .execute(&mut *tx)
                .await?;
            None
        }
        ReviewTransition::Unchanged => current.map(|(b, d)| json!({ "box": b, "due_on": d })),
    };
    tx.commit().await?;

    Ok((
        StatusCode::CREATED,
        Json(json!({
            "id": id,
            "outcome": match outcome { progress::Outcome::Success => "success", progress::Outcome::Failure => "failure" },
            "review": review,
            "graduated": transition == ReviewTransition::Remove,
        })),
    ))
}

#[derive(Deserialize)]
struct CompleteLessonBody {
    correct: i32,
    total: i32,
}

async fn complete_lesson(
    State(state): State<AppState>,
    CurrentProfile(profile): CurrentProfile,
    Path(id): Path<String>,
    ApiJson(body): ApiJson<CompleteLessonBody>,
) -> ApiResult<Json<Value>> {
    let lesson = state
        .content
        .lessons
        .get(&id)
        .ok_or_else(|| ApiError::not_found("Pelajaran tidak ditemukan."))?;
    if body.total < 0 || body.correct < 0 || body.correct > body.total {
        return Err(ApiError::bad_request(
            "correct dan total harus 0 ≤ correct ≤ total.",
        ));
    }
    let stars = progress::stars_for(body.correct, body.total);
    let mut tx = state.pool.begin().await?;
    let previous = sqlx::query_scalar::<_, i32>(
        "SELECT stars FROM lesson_progress WHERE profile_id = $1 AND lesson_id = $2 FOR UPDATE",
    )
    .bind(profile.id)
    .bind(&lesson.id)
    .fetch_optional(&mut *tx)
    .await?;
    let best = sqlx::query_scalar::<_, i32>(
        "INSERT INTO lesson_progress (profile_id, lesson_id, unit_id, stars, best_correct, total, completed_at)
         VALUES ($1, $2, $3, $4, $5, $6, now())
         ON CONFLICT (profile_id, lesson_id) DO UPDATE SET
             stars = GREATEST(lesson_progress.stars, EXCLUDED.stars),
             best_correct = GREATEST(lesson_progress.best_correct, EXCLUDED.best_correct),
             total = EXCLUDED.total,
             unit_id = EXCLUDED.unit_id,
             completed_at = now()
         RETURNING stars",
    )
    .bind(profile.id)
    .bind(&lesson.id)
    .bind(&lesson.unit)
    .bind(stars)
    .bind(body.correct)
    .bind(body.total)
    .fetch_one(&mut *tx)
    .await?;
    record_activity(&mut *tx, profile.id, state.today()).await?;
    tx.commit().await?;
    Ok(Json(json!({
        "stars": stars,
        "best_stars": best,
        "previous_stars": previous,
        "new_best": previous.is_none_or(|p| stars > p),
    })))
}

#[derive(Deserialize)]
struct CompleteChallengeBody {
    score: i32,
    max_score: i32,
}

#[derive(Deserialize)]
struct CompleteSimulasiBody {
    score: i32,
    #[serde(alias = "total")]
    max_score: i32,
}

async fn upsert_challenge_progress(
    state: &AppState,
    profile_id: Uuid,
    item_id: &str,
    score: i32,
    max_score: i32,
) -> ApiResult<Json<Value>> {
    let stars = progress::stars_for(score, max_score);
    let mut tx = state.pool.begin().await?;
    let previous = sqlx::query_scalar::<_, i32>(
        "SELECT stars FROM challenge_progress WHERE profile_id = $1 AND challenge_id = $2 FOR UPDATE",
    )
    .bind(profile_id)
    .bind(item_id)
    .fetch_optional(&mut *tx)
    .await?;
    let best = sqlx::query_scalar::<_, i32>(
        "INSERT INTO challenge_progress (profile_id, challenge_id, stars, best_score, max_score, completed_at)
         VALUES ($1, $2, $3, $4, $5, now())
         ON CONFLICT (profile_id, challenge_id) DO UPDATE SET
             stars = GREATEST(challenge_progress.stars, EXCLUDED.stars),
             best_score = GREATEST(challenge_progress.best_score, EXCLUDED.best_score),
             max_score = EXCLUDED.max_score,
             completed_at = now()
         RETURNING stars",
    )
    .bind(profile_id)
    .bind(item_id)
    .bind(stars)
    .bind(score)
    .bind(max_score)
    .fetch_one(&mut *tx)
    .await?;
    record_activity(&mut *tx, profile_id, state.today()).await?;
    tx.commit().await?;
    Ok(Json(json!({
        "stars": stars,
        "best_stars": best,
        "previous_stars": previous,
        "new_best": previous.is_none_or(|p| stars > p),
    })))
}

async fn complete_challenge(
    State(state): State<AppState>,
    CurrentProfile(profile): CurrentProfile,
    Path(id): Path<String>,
    ApiJson(body): ApiJson<CompleteChallengeBody>,
) -> ApiResult<Json<Value>> {
    let ch = state
        .content
        .challenges
        .get(&id)
        .ok_or_else(|| ApiError::not_found("Tantangan tidak ditemukan."))?;
    if body.max_score <= 0 || body.score < 0 || body.score > body.max_score {
        return Err(ApiError::bad_request(
            "score dan max_score harus 0 ≤ score ≤ max_score, max_score > 0.",
        ));
    }
    upsert_challenge_progress(&state, profile.id, &ch.id, body.score, body.max_score).await
}

async fn complete_simulasi(
    State(state): State<AppState>,
    CurrentProfile(profile): CurrentProfile,
    Path(id): Path<String>,
    ApiJson(body): ApiJson<CompleteSimulasiBody>,
) -> ApiResult<Json<Value>> {
    let sim = state
        .content
        .simulasi
        .get(&id)
        .ok_or_else(|| ApiError::not_found("Simulasi tidak ditemukan."))?;
    let max_points = sim.max_points();
    if body.max_score <= 0
        || body.score < 0
        || body.score > body.max_score
        || body.max_score != max_points
    {
        return Err(ApiError::bad_request(format!(
            "score harus 0 ≤ score ≤ {max_points} dan max_score harus {max_points}."
        )));
    }
    upsert_challenge_progress(&state, profile.id, &sim.id, body.score, body.max_score).await
}

// ---------------------------------------------------------------------------
// Parent area
// ---------------------------------------------------------------------------

async fn parent_status(
    State(state): State<AppState>,
    current: CurrentUser,
    jar: CookieJar,
) -> ApiResult<Json<Value>> {
    let s = auth::parent_status(&state, current.user.id, &jar).await?;
    Ok(Json(
        json!({ "pin_set": s.pin_hash.is_some(), "unlocked": s.unlocked }),
    ))
}

#[derive(Deserialize)]
struct PinBody {
    pin: String,
    #[serde(default)]
    current_pin: Option<String>,
}

fn guard_locked(state: &AppState, user_id: Uuid) -> ApiResult<()> {
    let mut guards = state.pin_guards.lock().expect("pin guard poisoned");
    if guards.get_mut(&user_id).is_some_and(|g| g.is_locked()) {
        return Err(ApiError::rate_limited(
            "Terlalu banyak percobaan PIN. Coba lagi sebentar lagi.",
        ));
    }
    Ok(())
}

fn guard_record(state: &AppState, user_id: Uuid, ok: bool) {
    let mut guards = state.pin_guards.lock().expect("pin guard poisoned");
    let g = guards.entry(user_id).or_default();
    if ok {
        g.record_success();
    } else {
        g.record_failure();
    }
}

async fn set_pin(
    State(state): State<AppState>,
    current: CurrentUser,
    jar: CookieJar,
    ApiJson(body): ApiJson<PinBody>,
) -> ApiResult<(CookieJar, Json<Value>)> {
    if !auth::valid_pin_format(&body.pin) {
        return Err(ApiError::bad_request("PIN harus 4 digit angka."));
    }
    let uid = current.user.id;
    let status = auth::parent_status(&state, uid, &jar).await?;
    if let Some(hash) = &status.pin_hash {
        guard_locked(&state, uid)?;
        let ok = body
            .current_pin
            .as_deref()
            .is_some_and(|p| auth::verify_pin(p, hash));
        guard_record(&state, uid, ok);
        if !ok {
            return Err(ApiError::wrong_pin());
        }
    }
    let hash = auth::hash_pin(&body.pin)?;
    sqlx::query("UPDATE users SET parent_pin_hash = $2 WHERE id = $1")
        .bind(uid)
        .bind(&hash)
        .execute(&state.pool)
        .await?;
    let jar = jar.add(auth::parent_cookie(&state, uid, &hash));
    Ok((jar, Json(json!({ "pin_set": true, "unlocked": true }))))
}

#[derive(Deserialize)]
struct UnlockBody {
    pin: String,
}

async fn unlock(
    State(state): State<AppState>,
    current: CurrentUser,
    jar: CookieJar,
    ApiJson(body): ApiJson<UnlockBody>,
) -> ApiResult<(CookieJar, Json<Value>)> {
    let uid = current.user.id;
    let status = auth::parent_status(&state, uid, &jar).await?;
    let Some(hash) = status.pin_hash else {
        return Err(ApiError::bad_request("PIN belum diatur."));
    };
    guard_locked(&state, uid)?;
    let ok = auth::verify_pin(&body.pin, &hash);
    guard_record(&state, uid, ok);
    if !ok {
        return Err(ApiError::wrong_pin());
    }
    let jar = jar.add(auth::parent_cookie(&state, uid, &hash));
    Ok((jar, Json(json!({ "pin_set": true, "unlocked": true }))))
}

async fn lock(
    State(state): State<AppState>,
    current: CurrentUser,
    jar: CookieJar,
) -> ApiResult<(CookieJar, Json<Value>)> {
    let status = auth::parent_status(&state, current.user.id, &jar).await?;
    let pin_set = status.pin_hash.is_some();
    Ok((
        jar.remove(auth::removal_cookie(PARENT_COOKIE)),
        Json(json!({ "pin_set": pin_set, "unlocked": !pin_set })),
    ))
}

#[derive(FromRow)]
struct WeakRow {
    problem_id: String,
    attempts: i64,
    misses: i64,
    last_attempt_at: DateTime<Utc>,
}

#[derive(FromRow)]
struct LatestAttemptRow {
    problem_id: String,
    id: i64,
    source: String,
    result: String,
    first_try: bool,
    hints_used: i32,
    duration_ms: i32,
    response: Option<Value>,
    created_at: DateTime<Utc>,
}

#[derive(FromRow)]
struct LessonSignalRow {
    lesson_id: String,
    attempts: i64,
    hint_attempts: i64,
    total_hints: i64,
    timed_attempts: i64,
    median_duration_ms: Option<i64>,
    avg_duration_ms: Option<i64>,
    last_attempt_at: DateTime<Utc>,
}

#[derive(FromRow)]
struct RecentAttemptRow {
    id: i64,
    problem_id: String,
    source: String,
    result: String,
    first_try: bool,
    hints_used: i32,
    duration_ms: i32,
    response: Option<Value>,
    created_at: DateTime<Utc>,
}

#[derive(FromRow)]
struct DayRow {
    day: NaiveDate,
    attempts: i64,
    correct: i64,
    duration_ms: i64,
}

const SUCCESS_SQL: &str = "(result = 'correct' AND first_try)";
pub const REPORT_DAYS: i64 = 14;

async fn report(
    State(state): State<AppState>,
    current: CurrentUser,
    _parent: ParentAccess,
    Path(profile_id): Path<String>,
) -> ApiResult<Json<Value>> {
    let pid = parse_profile_id(&profile_id)?;
    let profile = find_profile(&state.pool, current.user.id, pid)
        .await?
        .ok_or_else(|| ApiError::not_found("Profil tidak ditemukan."))?;
    let content = &state.content;
    let pool = &state.pool;
    let lp = lesson_progress_map(pool, pid).await?;
    let cp = challenge_progress_map(pool, pid).await?;
    let (streak, _) = streak_for(&state, pid).await?;

    // Skill map: one cell per (domain, level) that has units in content.
    let per_unit = sqlx::query_as::<_, (String, i64, i64)>(&format!(
        "SELECT unit_id, COUNT(*), COUNT(*) FILTER (WHERE {SUCCESS_SQL})
         FROM attempts WHERE profile_id = $1 AND unit_id IS NOT NULL GROUP BY unit_id"
    ))
    .bind(pid)
    .fetch_all(pool)
    .await?;
    let per_unit: HashMap<String, (i64, i64)> =
        per_unit.into_iter().map(|(u, a, c)| (u, (a, c))).collect();
    let mut cells: Vec<((usize, i32), Value)> = Vec::new();
    let mut cell_keys: Vec<(String, i32)> = Vec::new();
    for u in content.ordered_units() {
        let key = (u.domain.clone(), u.level);
        if !cell_keys.contains(&key) {
            cell_keys.push(key);
        }
    }
    for (domain, level) in &cell_keys {
        let units: Vec<_> = content
            .ordered_units()
            .filter(|u| &u.domain == domain && u.level == *level)
            .collect();
        let lesson_ids: Vec<&String> = units.iter().flat_map(|u| u.lessons.iter()).collect();
        let stars: Vec<i32> = lesson_ids.iter().map(|l| lesson_stars(&lp, l)).collect();
        let (attempts, correct) = units
            .iter()
            .filter_map(|u| per_unit.get(&u.id))
            .fold((0i64, 0i64), |acc, (a, c)| (acc.0 + a, acc.1 + c));
        let domain_idx = content
            .domains
            .iter()
            .position(|d| &d.id == domain)
            .unwrap_or(usize::MAX);
        cells.push((
            (domain_idx, *level),
            json!({
                "domain": domain,
                "level": level,
                "stage": stage_for_level(*level),
                "mastery": progress::mastery(&stars),
                "attempts": attempts,
                "correct": correct,
                "accuracy": if attempts > 0 { Some(progress::round3(correct as f64 / attempts as f64)) } else { None },
                "lesson_count": lesson_ids.len(),
                "lessons_completed": lesson_ids.iter().filter(|l| lp.contains_key(**l)).count(),
                "unit_ids": units.iter().map(|u| u.id.clone()).collect::<Vec<_>>(),
            }),
        ));
    }
    cells.sort_by_key(|a| a.0);
    let skill_map: Vec<Value> = cells.into_iter().map(|(_, v)| v).collect();

    // Weak problems: most misses first.
    let weak_rows = sqlx::query_as::<_, WeakRow>(&format!(
        "SELECT problem_id, COUNT(*) AS attempts,
                COUNT(*) FILTER (WHERE NOT {SUCCESS_SQL}) AS misses,
                MAX(created_at) AS last_attempt_at
         FROM attempts WHERE profile_id = $1
         GROUP BY problem_id
         HAVING COUNT(*) FILTER (WHERE NOT {SUCCESS_SQL}) > 0
         ORDER BY misses DESC, last_attempt_at DESC
         LIMIT 100"
    ))
    .bind(pid)
    .fetch_all(pool)
    .await?;
    let boxes: HashMap<String, i32> = sqlx::query_as::<_, (String, i32)>(
        "SELECT problem_id, box FROM review_items WHERE profile_id = $1",
    )
    .bind(pid)
    .fetch_all(pool)
    .await?
    .into_iter()
    .collect();
    let weak_selected: Vec<(&WeakRow, &ProblemEntry)> = weak_rows
        .iter()
        .filter_map(|r| content.problems.get(&r.problem_id).map(|e| (r, e)))
        .take(10)
        .collect();
    let weak_ids: Vec<String> = weak_selected
        .iter()
        .map(|(r, _)| r.problem_id.clone())
        .collect();
    let latest_for_weak: HashMap<String, LatestAttemptRow> = if weak_ids.is_empty() {
        HashMap::new()
    } else {
        sqlx::query_as::<_, LatestAttemptRow>(&format!(
            "SELECT DISTINCT ON (problem_id)
                    problem_id, id, source, result, first_try, hints_used, duration_ms, response, created_at
             FROM attempts
             WHERE profile_id = $1 AND problem_id = ANY($2) AND NOT {SUCCESS_SQL}
             ORDER BY problem_id, created_at DESC, id DESC"
        ))
        .bind(pid)
        .bind(&weak_ids)
        .fetch_all(pool)
        .await?
        .into_iter()
        .map(|r| (r.problem_id.clone(), r))
        .collect()
    };
    let weak_problems: Vec<Value> = weak_selected
        .into_iter()
        .map(|(r, e)| {
            let latest = latest_for_weak.get(&r.problem_id);
            json!({
                "problem_id": r.problem_id,
                "prompt": e.problem.prompt,
                "visual": e.problem.visual,
                "answer": e.problem.answer,
                "explanation": e.problem.explanation,
                "lesson_id": e.lesson_id,
                "lesson_title": e.lesson_id.as_ref().and_then(|l| content.lessons.get(l)).map(|l| l.title.clone()),
                "challenge_id": e.challenge_id,
                "unit_id": e.unit_id,
                "domain": e.domain,
                "level": e.level,
                "attempts": r.attempts,
                "misses": r.misses,
                "last_attempt_at": r.last_attempt_at,
                "last_attempt_id": latest.map(|l| l.id),
                "last_response": latest.and_then(|l| l.response.clone()),
                "last_source": latest.map(|l| l.source.as_str()),
                "last_result": latest.map(|l| l.result.as_str()),
                "last_first_try": latest.map(|l| l.first_try),
                "last_hints_used": latest.map(|l| l.hints_used),
                "last_duration_ms": latest.map(|l| l.duration_ms),
                "last_miss_at": latest.map(|l| l.created_at),
                "box": boxes.get(&r.problem_id),
            })
        })
        .collect();

    // Recent attempts: last 30 attempts present in content, newest first.
    let recent_rows = sqlx::query_as::<_, RecentAttemptRow>(
        "SELECT id, problem_id, source, result, first_try, hints_used, duration_ms, response, created_at
         FROM attempts
         WHERE profile_id = $1
         ORDER BY created_at DESC, id DESC
         LIMIT 60",
    )
    .bind(pid)
    .fetch_all(pool)
    .await?;
    let recent_attempts: Vec<Value> = recent_rows
        .into_iter()
        .filter_map(|r| content.problems.get(&r.problem_id).map(|e| (r, e)))
        .take(30)
        .map(|(r, e)| {
            json!({
                "id": r.id,
                "problem_id": r.problem_id,
                "prompt": e.problem.prompt,
                "visual": e.problem.visual,
                "answer": e.problem.answer,
                "explanation": e.problem.explanation,
                "lesson_id": e.lesson_id,
                "lesson_title": e.lesson_id.as_ref().and_then(|l| content.lessons.get(l)).map(|l| l.title.clone()),
                "challenge_id": e.challenge_id,
                "unit_id": e.unit_id,
                "domain": e.domain,
                "level": e.level,
                "source": r.source,
                "result": r.result,
                "first_try": r.first_try,
                "hints_used": r.hints_used,
                "duration_ms": r.duration_ms,
                "response": r.response,
                "created_at": r.created_at,
            })
        })
        .collect();

    // Per-lesson hint & duration signals across all recorded attempts for this profile.
    let signal_rows = sqlx::query_as::<_, LessonSignalRow>(
        "SELECT lesson_id,
                COUNT(*)::bigint AS attempts,
                COUNT(*) FILTER (WHERE hints_used > 0)::bigint AS hint_attempts,
                COALESCE(SUM(hints_used), 0)::bigint AS total_hints,
                COUNT(*) FILTER (WHERE duration_ms > 0 AND duration_ms <= $2)::bigint AS timed_attempts,
                ROUND(
                    (
                        percentile_cont(0.5) WITHIN GROUP (ORDER BY duration_ms)
                        FILTER (WHERE duration_ms > 0 AND duration_ms <= $2)
                    )::numeric
                )::bigint AS median_duration_ms,
                ROUND(
                    AVG(duration_ms) FILTER (WHERE duration_ms > 0 AND duration_ms <= $2)
                )::bigint AS avg_duration_ms,
                MAX(created_at) AS last_attempt_at
         FROM attempts
         WHERE profile_id = $1 AND lesson_id IS NOT NULL
         GROUP BY lesson_id",
    )
    .bind(pid)
    .bind(progress::MAX_VALID_DURATION_MS)
    .fetch_all(pool)
    .await?;
    let mut signal_entries: Vec<(u8, DateTime<Utc>, String, Value)> = signal_rows
        .into_iter()
        .filter_map(|r| {
            let l = content.lessons.get(&r.lesson_id)?;
            let unit = content.units.get(&l.unit);
            let avg_hints = if r.attempts > 0 {
                progress::round3(r.total_hints as f64 / r.attempts as f64)
            } else {
                0.0
            };
            let hint_heavy = progress::is_lesson_hint_heavy(r.attempts, r.total_hints);
            let slow = progress::is_lesson_slow(
                r.timed_attempts,
                r.median_duration_ms,
                unit.map(|u| u.level),
            );
            let prog = lp.get(&r.lesson_id);
            let flag_count = (hint_heavy as u8) + (slow as u8);
            let item = json!({
                "lesson_id": l.id,
                "title": l.title,
                "unit_id": l.unit,
                "unit_title": unit.map(|u| u.title.clone()),
                "domain": unit.map(|u| u.domain.clone()),
                "level": unit.map(|u| u.level),
                "attempts": r.attempts,
                "hint_attempts": r.hint_attempts,
                "total_hints": r.total_hints,
                "avg_hints": avg_hints,
                "timed_attempts": r.timed_attempts,
                "median_duration_ms": r.median_duration_ms,
                "avg_duration_ms": r.avg_duration_ms,
                "hint_heavy": hint_heavy,
                "slow": slow,
                "completed": prog.is_some(),
                "stars": prog.map(|p| p.stars).unwrap_or(0),
                "discussion_prompt": l.discussion_prompt,
                "last_attempt_at": r.last_attempt_at,
            });
            Some((flag_count, r.last_attempt_at, r.lesson_id, item))
        })
        .collect();
    signal_entries.sort_by(|a, b| {
        b.0.cmp(&a.0)
            .then_with(|| b.1.cmp(&a.1))
            .then_with(|| a.2.cmp(&b.2))
    });
    let lesson_signals: Vec<Value> = signal_entries.into_iter().map(|(_, _, _, v)| v).collect();

    // Recent days: last REPORT_DAYS calendar days, oldest first.
    let today = state.today();
    let start = today - Duration::days(REPORT_DAYS - 1);
    let local_day = local_date_sql("created_at");
    let day_rows = sqlx::query_as::<_, DayRow>(&format!(
        "SELECT {local_day} AS day, COUNT(*) AS attempts,
                COUNT(*) FILTER (WHERE {SUCCESS_SQL}) AS correct,
                COALESCE(SUM(duration_ms), 0)::bigint AS duration_ms
         FROM attempts
         WHERE profile_id = $1 AND created_at >= now() - interval '{} days'
         GROUP BY 1",
        REPORT_DAYS + 1
    ))
    .bind(pid)
    .bind(state.config.tz_offset_minutes)
    .fetch_all(pool)
    .await?;
    let by_day: HashMap<NaiveDate, &DayRow> = day_rows.iter().map(|r| (r.day, r)).collect();
    let active: HashSet<NaiveDate> = sqlx::query_scalar::<_, NaiveDate>(
        "SELECT day FROM activity_days WHERE profile_id = $1 AND day >= $2",
    )
    .bind(pid)
    .bind(start)
    .fetch_all(pool)
    .await?
    .into_iter()
    .collect();
    let recent_days: Vec<Value> = (0..REPORT_DAYS)
        .map(|i| {
            let day = start + Duration::days(i);
            let row = by_day.get(&day);
            json!({
                "day": day,
                "active": active.contains(&day),
                "attempts": row.map(|r| r.attempts).unwrap_or(0),
                "correct": row.map(|r| r.correct).unwrap_or(0),
                "duration_ms": row.map(|r| r.duration_ms).unwrap_or(0),
            })
        })
        .collect();

    let mut done: Vec<&LessonProgressRow> = lp
        .values()
        .filter(|r| content.lessons.contains_key(&r.lesson_id))
        .collect();
    done.sort_by_key(|a| std::cmp::Reverse(a.completed_at));
    let lessons: Vec<Value> = done
        .into_iter()
        .map(|r| {
            let l = &content.lessons[&r.lesson_id];
            let unit = content.units.get(&l.unit);
            json!({
                "lesson_id": l.id,
                "title": l.title,
                "unit_id": l.unit,
                "unit_title": unit.map(|u| u.title.clone()),
                "domain": unit.map(|u| u.domain.clone()),
                "level": unit.map(|u| u.level),
                "stars": r.stars,
                "best_correct": r.best_correct,
                "total": r.total,
                "completed_at": r.completed_at,
            })
        })
        .collect();

    let mut cdone: Vec<&ChallengeProgressRow> = cp
        .values()
        .filter(|r| content.challenges.contains_key(&r.challenge_id))
        .collect();
    cdone.sort_by_key(|a| std::cmp::Reverse(a.completed_at));
    let challenges: Vec<Value> = cdone
        .into_iter()
        .map(|r| {
            let c = &content.challenges[&r.challenge_id];
            json!({
                "challenge_id": c.id,
                "title": c.title,
                "unit_id": c.unit,
                "level": c.level,
                "stars": r.stars,
                "best_score": r.best_score,
                "max_score": r.max_score,
                "completed_at": r.completed_at,
            })
        })
        .collect();

    let mut sdone: Vec<&ChallengeProgressRow> = cp
        .values()
        .filter(|r| content.simulasi.contains_key(&r.challenge_id))
        .collect();
    sdone.sort_by_key(|a| std::cmp::Reverse(a.completed_at));
    let simulasi: Vec<Value> = sdone
        .into_iter()
        .map(|r| {
            let s = &content.simulasi[&r.challenge_id];
            let max_score = r.max_score.min(s.max_points());
            let best_score = r.best_score.min(max_score);
            json!({
                "id": s.id,
                "title": s.title,
                "levels": s.levels,
                "stars": r.stars,
                "best_score": best_score,
                "max_score": max_score,
                "completed_at": r.completed_at,
            })
        })
        .collect();

    Ok(Json(json!({
        "profile": profile,
        "stage": stage_for_level(profile.grade),
        "streak": streak,
        "stars_total": stars_total(content, &lp, &cp),
        "skill_map": skill_map,
        "weak_problems": weak_problems,
        "recent_attempts": recent_attempts,
        "lesson_signals": lesson_signals,
        "recent_days": recent_days,
        "lessons": lessons,
        "challenges": challenges,
        "simulasi": simulasi,
    })))
}

// ---------------------------------------------------------------------------
// Problem reports
// ---------------------------------------------------------------------------

const MAX_REPORT_NOTE_CHARS: usize = 500;
const MAX_OPEN_REPORTS_PER_USER: i64 = 500;

fn validate_report_note(raw: Option<String>) -> ApiResult<String> {
    let note = raw.unwrap_or_default().trim().to_string();
    if note.chars().count() > MAX_REPORT_NOTE_CHARS {
        return Err(ApiError::bad_request(format!(
            "Catatan maksimal {MAX_REPORT_NOTE_CHARS} karakter."
        )));
    }
    Ok(note)
}

#[derive(FromRow)]
struct ProblemReportRow {
    id: i64,
    profile_id: Option<Uuid>,
    profile_name: Option<String>,
    problem_id: String,
    attempt_id: Option<i64>,
    attempt_response: Option<Value>,
    note: String,
    created_at: DateTime<Utc>,
    resolved_at: Option<DateTime<Utc>>,
}

fn problem_report_json(row: ProblemReportRow, content: &Content) -> Value {
    let entry = content.problems.get(&row.problem_id);
    let lesson_title = entry
        .and_then(|e| e.lesson_id.as_ref())
        .and_then(|l| content.lessons.get(l))
        .map(|l| l.title.clone());
    json!({
        "id": row.id,
        "profile_id": row.profile_id,
        "profile_name": row.profile_name,
        "problem_id": row.problem_id,
        "attempt_id": row.attempt_id,
        "attempt_response": row.attempt_response,
        "note": row.note,
        "created_at": row.created_at,
        "resolved_at": row.resolved_at,
        "prompt": entry.map(|e| &e.problem.prompt),
        "answer": entry.map(|e| &e.problem.answer),
        "domain": entry.map(|e| &e.domain),
        "level": entry.map(|e| e.level),
        "lesson_id": entry.and_then(|e| e.lesson_id.as_ref()),
        "lesson_title": lesson_title,
    })
}

async fn find_open_report(
    pool: &PgPool,
    user_id: Uuid,
    problem_id: &str,
    attempt_id: Option<i64>,
    profile_id: Option<Uuid>,
) -> Result<Option<ProblemReportRow>, sqlx::Error> {
    sqlx::query_as::<_, ProblemReportRow>(
        "SELECT r.id, r.profile_id, p.name AS profile_name, r.problem_id,
                r.attempt_id, COALESCE(a.response, r.response) AS attempt_response,
                r.note, r.created_at, r.resolved_at
         FROM problem_reports r
         LEFT JOIN profiles p ON p.id = r.profile_id
         LEFT JOIN attempts a ON a.id = r.attempt_id
         WHERE r.user_id = $1
           AND r.problem_id = $2
           AND COALESCE(r.attempt_id, 0) = COALESCE($3, 0)
           AND COALESCE(r.profile_id, '00000000-0000-0000-0000-000000000000'::uuid)
               = COALESCE($4, '00000000-0000-0000-0000-000000000000'::uuid)
           AND r.resolved_at IS NULL
         LIMIT 1",
    )
    .bind(user_id)
    .bind(problem_id)
    .bind(attempt_id)
    .bind(profile_id)
    .fetch_optional(pool)
    .await
}

struct NewReportParams {
    user_id: Uuid,
    profile_id: Option<Uuid>,
    profile_name: Option<String>,
    problem_id: String,
    attempt_id: Option<i64>,
    response: Option<Value>,
    note: String,
}

async fn insert_or_get_report(
    state: &AppState,
    params: NewReportParams,
) -> ApiResult<(StatusCode, Json<Value>)> {
    if let Some(existing) = find_open_report(
        &state.pool,
        params.user_id,
        &params.problem_id,
        params.attempt_id,
        params.profile_id,
    )
    .await?
    {
        return Ok((
            StatusCode::OK,
            Json(problem_report_json(existing, &state.content)),
        ));
    }

    let open_count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM problem_reports WHERE user_id = $1 AND resolved_at IS NULL",
    )
    .bind(params.user_id)
    .fetch_one(&state.pool)
    .await?;
    if open_count >= MAX_OPEN_REPORTS_PER_USER {
        return Err(ApiError::bad_request(
            "Batas laporan terbuka tercapai. Hapus beberapa laporan lama terlebih dahulu.",
        ));
    }

    let inserted = sqlx::query_as::<_, (i64, DateTime<Utc>, Option<DateTime<Utc>>)>(
        "INSERT INTO problem_reports (user_id, profile_id, problem_id, attempt_id, response, note)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT DO NOTHING
         RETURNING id, created_at, resolved_at",
    )
    .bind(params.user_id)
    .bind(params.profile_id)
    .bind(&params.problem_id)
    .bind(params.attempt_id)
    .bind(&params.response)
    .bind(&params.note)
    .fetch_optional(&state.pool)
    .await?;

    if let Some((id, created_at, resolved_at)) = inserted {
        let report = ProblemReportRow {
            id,
            profile_id: params.profile_id,
            profile_name: params.profile_name,
            problem_id: params.problem_id,
            attempt_id: params.attempt_id,
            attempt_response: params.response,
            note: params.note,
            created_at,
            resolved_at,
        };
        return Ok((
            StatusCode::CREATED,
            Json(problem_report_json(report, &state.content)),
        ));
    }

    // Concurrent duplicate hit ON CONFLICT DO NOTHING: return the existing open report.
    let existing = find_open_report(
        &state.pool,
        params.user_id,
        &params.problem_id,
        params.attempt_id,
        params.profile_id,
    )
    .await?
    .ok_or_else(ApiError::internal)?;

    Ok((
        StatusCode::OK,
        Json(problem_report_json(existing, &state.content)),
    ))
}

#[derive(Deserialize)]
struct CreateParentReportBody {
    problem_id: String,
    #[serde(default)]
    profile_id: Option<Uuid>,
    #[serde(default)]
    attempt_id: Option<i64>,
    #[serde(default)]
    response: Option<Value>,
    #[serde(default)]
    note: Option<String>,
}

async fn create_parent_report(
    State(state): State<AppState>,
    current: CurrentUser,
    _parent: ParentAccess,
    ApiJson(body): ApiJson<CreateParentReportBody>,
) -> ApiResult<(StatusCode, Json<Value>)> {
    if !state.content.problems.contains_key(&body.problem_id) {
        return Err(ApiError::bad_request(format!(
            "Soal `{}` tidak dikenal.",
            body.problem_id
        )));
    }
    let note = validate_report_note(body.note)?;
    let body_response = sanitize_attempt_response(body.response, "create_parent_report");

    let mut profile_id = body.profile_id;
    let mut profile_name: Option<String> = None;
    let mut attempt_response: Option<Value> = None;

    if let Some(pid) = profile_id {
        let p = find_profile(&state.pool, current.user.id, pid)
            .await?
            .ok_or_else(|| ApiError::not_found("Profil tidak ditemukan."))?;
        profile_name = Some(p.name);
    }

    if let Some(aid) = body.attempt_id {
        let row = sqlx::query_as::<_, (Uuid, String, Option<Value>, String)>(
            "SELECT a.profile_id, a.problem_id, a.response, p.name
             FROM attempts a
             JOIN profiles p ON p.id = a.profile_id
             WHERE a.id = $1 AND p.user_id = $2",
        )
        .bind(aid)
        .bind(current.user.id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or_else(|| ApiError::not_found("Riwayat jawaban tidak ditemukan."))?;

        if row.1 != body.problem_id {
            return Err(ApiError::bad_request(
                "Riwayat jawaban tidak cocok dengan soal yang dilaporkan.",
            ));
        }
        if let Some(pid) = profile_id {
            if pid != row.0 {
                return Err(ApiError::bad_request(
                    "Riwayat jawaban tidak cocok dengan profil ini.",
                ));
            }
        } else {
            profile_id = Some(row.0);
            profile_name = Some(row.3);
        }
        attempt_response = row.2;
    }

    insert_or_get_report(
        &state,
        NewReportParams {
            user_id: current.user.id,
            profile_id,
            profile_name,
            problem_id: body.problem_id,
            attempt_id: body.attempt_id,
            response: attempt_response.or(body_response),
            note,
        },
    )
    .await
}

async fn list_parent_reports(
    State(state): State<AppState>,
    current: CurrentUser,
    _parent: ParentAccess,
) -> ApiResult<Json<Value>> {
    let rows = sqlx::query_as::<_, ProblemReportRow>(
        "SELECT r.id, r.profile_id, p.name AS profile_name, r.problem_id,
                r.attempt_id, COALESCE(a.response, r.response) AS attempt_response,
                r.note, r.created_at, r.resolved_at
         FROM problem_reports r
         LEFT JOIN profiles p ON p.id = r.profile_id
         LEFT JOIN attempts a ON a.id = r.attempt_id
         WHERE r.user_id = $1
         ORDER BY r.created_at DESC, r.id DESC
         LIMIT 100",
    )
    .bind(current.user.id)
    .fetch_all(&state.pool)
    .await?;

    let items: Vec<Value> = rows
        .into_iter()
        .map(|row| problem_report_json(row, &state.content))
        .collect();
    Ok(Json(Value::Array(items)))
}

async fn delete_parent_report(
    State(state): State<AppState>,
    current: CurrentUser,
    _parent: ParentAccess,
    Path(id): Path<String>,
) -> ApiResult<StatusCode> {
    let report_id = id
        .parse::<i64>()
        .map_err(|_| ApiError::not_found("Laporan tidak ditemukan."))?;
    let res = sqlx::query("DELETE FROM problem_reports WHERE id = $1 AND user_id = $2")
        .bind(report_id)
        .bind(current.user.id)
        .execute(&state.pool)
        .await?;
    if res.rows_affected() == 0 {
        return Err(ApiError::not_found("Laporan tidak ditemukan."));
    }
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
struct CreateStudentReportBody {
    problem_id: String,
    #[serde(default)]
    attempt_id: Option<i64>,
    #[serde(default)]
    response: Option<Value>,
    #[serde(default)]
    note: Option<String>,
}

async fn create_student_report(
    State(state): State<AppState>,
    current: CurrentUser,
    CurrentProfile(profile): CurrentProfile,
    ApiJson(body): ApiJson<CreateStudentReportBody>,
) -> ApiResult<(StatusCode, Json<Value>)> {
    let entry = state
        .content
        .problems
        .get(&body.problem_id)
        .ok_or_else(|| {
            ApiError::bad_request(format!("Soal `{}` tidak dikenal.", body.problem_id))
        })?;
    if stage_for_level(entry.level) != "sd-akhir" {
        return Err(ApiError::bad_request(
            "Laporan soal dari halaman latihan hanya tersedia untuk level SD Akhir.",
        ));
    }
    let note = validate_report_note(body.note)?;
    let body_response = sanitize_attempt_response(body.response, "create_student_report");

    let mut attempt_response: Option<Value> = None;
    if let Some(aid) = body.attempt_id {
        let row = sqlx::query_as::<_, (String, Option<Value>)>(
            "SELECT problem_id, response FROM attempts WHERE id = $1 AND profile_id = $2",
        )
        .bind(aid)
        .bind(profile.id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or_else(|| ApiError::not_found("Riwayat jawaban tidak ditemukan."))?;
        if row.0 != body.problem_id {
            return Err(ApiError::bad_request(
                "Riwayat jawaban tidak cocok dengan soal yang dilaporkan.",
            ));
        }
        attempt_response = row.1;
    }

    insert_or_get_report(
        &state,
        NewReportParams {
            user_id: current.user.id,
            profile_id: Some(profile.id),
            profile_name: Some(profile.name),
            problem_id: body.problem_id,
            attempt_id: body.attempt_id,
            response: attempt_response.or(body_response),
            note,
        },
    )
    .await
}

async fn api_method_not_allowed() -> ApiError {
    ApiError::new(
        StatusCode::METHOD_NOT_ALLOWED,
        "method_not_allowed",
        "Metode tidak didukung.",
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::content::ContentSource;
    use chrono::TimeZone;

    fn wib_date(ts: DateTime<Utc>) -> NaiveDate {
        (ts + chrono::Duration::hours(7)).date_naive()
    }

    fn utc(y: i32, m: u32, d: u32, h: u32, min: u32) -> DateTime<Utc> {
        Utc.with_ymd_and_hms(y, m, d, h, min, 0).unwrap()
    }

    #[test]
    fn pick_review_sibling_ranking_and_tier_fallback() {
        let content = ContentSource::Embedded.load().unwrap();
        let started = HashSet::from(["keliling"]);
        let empty_set: HashSet<&str> = HashSet::new();
        let empty_chosen: HashSet<String> = HashSet::new();

        // keliling-p01 is diff 1; p02/p03 are diff 1, p04..p06 are diff 2, p07..p09 are diff 3.
        // 1. Unattempted sibling beats attempted sibling; closer difficulty wins among unattempted.
        let mut last_attempt = HashMap::new();
        last_attempt.insert("keliling-p02", utc(2026, 12, 1, 10, 0));
        let picked = pick_review_sibling(
            &content,
            "keliling-p01",
            &started,
            &empty_set,
            &empty_chosen,
            &last_attempt,
            wib_date,
        )
        .unwrap();
        assert_eq!(picked.problem.id, "keliling-p03");

        // Difficulty distance ranks BEFORE attempt status: attempted d=1 (p02) beats unattempted d=2 (p04).
        last_attempt.insert("keliling-p03", utc(2026, 12, 1, 10, 0));
        let picked = pick_review_sibling(
            &content,
            "keliling-p01",
            &started,
            &empty_set,
            &empty_chosen,
            &last_attempt,
            wib_date,
        )
        .unwrap();
        assert_eq!(picked.problem.id, "keliling-p02");

        // When all d=1 siblings (p02, p03) are excluded, closer d=2 (p04) is picked (d=3 is excluded by cap).
        let picked = pick_review_sibling(
            &content,
            "keliling-p01",
            &started,
            &HashSet::from(["keliling-p02", "keliling-p03"]),
            &empty_chosen,
            &last_attempt,
            wib_date,
        )
        .unwrap();
        assert_eq!(picked.problem.id, "keliling-p04");

        // 2. When all same-lesson siblings are attempted:
        //    difficulty distance ranks BEFORE local date (p03 d=1 Dec 3 beats p02 d=1 Dec 5 and p04 d=2 Dec 1).
        let mut all_attempted = HashMap::new();
        for pid in ["keliling-p02", "keliling-p05", "keliling-p06"] {
            all_attempted.insert(pid, utc(2026, 12, 5, 10, 0));
        }
        all_attempted.insert("keliling-p03", utc(2026, 12, 3, 10, 0));
        all_attempted.insert("keliling-p04", utc(2026, 12, 1, 10, 0));
        let picked = pick_review_sibling(
            &content,
            "keliling-p01",
            &started,
            &empty_set,
            &empty_chosen,
            &all_attempted,
            wib_date,
        )
        .unwrap();
        assert_eq!(picked.problem.id, "keliling-p03");

        // 3. Same difficulty and same local date: earlier timestamp wins (p03 at 11:00 beats p02 at 12:00).
        all_attempted.insert("keliling-p02", utc(2026, 12, 5, 12, 0));
        all_attempted.insert("keliling-p03", utc(2026, 12, 5, 11, 0));
        all_attempted.insert("keliling-p04", utc(2026, 12, 5, 8, 0));
        let picked = pick_review_sibling(
            &content,
            "keliling-p01",
            &started,
            &empty_set,
            &empty_chosen,
            &all_attempted,
            wib_date,
        )
        .unwrap();
        assert_eq!(picked.problem.id, "keliling-p03");

        // 4. Difficulty gap > 1 (p07..p09 are d=3 for d=1 p01) is never chosen even when d=1/d=2 are excluded.
        let in_review = HashSet::from(["keliling-p02", "keliling-p03", "keliling-p04"]);
        let chosen = HashSet::from(["keliling-p05".to_string(), "keliling-p06".to_string()]);
        // Without Tier 1 lesson started → None (does NOT fall back to d=3 p07..p09).
        assert!(
            pick_review_sibling(
                &content,
                "keliling-p01",
                &started,
                &in_review,
                &chosen,
                &HashMap::new(),
                wib_date,
            )
            .is_none()
        );
        // With Tier 1 lesson (`keliling-gabungan`, tagged skill `keliling`) started → picks d=1 Tier 1 sibling.
        let started_both = HashSet::from(["keliling", "keliling-gabungan"]);
        let picked = pick_review_sibling(
            &content,
            "keliling-p01",
            &started_both,
            &in_review,
            &chosen,
            &HashMap::new(),
            wib_date,
        )
        .unwrap();
        assert_eq!(picked.problem.id, "keliling-gabungan-p01");
    }
}
