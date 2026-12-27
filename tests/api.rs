mod common;

use chrono::Duration;
use common::TestApp;
use reqwest::{Method, StatusCode};
use serde_json::{Value, json};

fn day_str(d: chrono::NaiveDate) -> String {
    d.format("%Y-%m-%d").to_string()
}

async fn set_due_today(app: &TestApp, problem_id: &str) {
    sqlx::query("UPDATE review_items SET due_on = $1 WHERE problem_id = $2")
        .bind(app.today())
        .bind(problem_id)
        .execute(&app.pool)
        .await
        .unwrap();
}

#[tokio::test]
async fn healthz_spa_fallback_and_api_404() {
    let app = TestApp::spawn().await;
    let r = app.get("/healthz").await;
    assert_eq!(r.status, StatusCode::OK);
    assert_eq!(r.body["status"], "ok");

    let r = app.get("/peta/kurikulum").await;
    assert_eq!(r.status, StatusCode::OK);
    assert!(
        r.headers["content-type"]
            .to_str()
            .unwrap()
            .starts_with("text/html"),
        "SPA fallback serves HTML"
    );

    let r = app.get("/api/does-not-exist").await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    assert_eq!(r.body["code"], "not_found");
    app.cleanup().await;
}

#[tokio::test]
async fn profiles_and_session() {
    let app = TestApp::spawn().await;

    let r = app.get("/api/profiles").await;
    assert_eq!(r.status, StatusCode::OK);
    assert_eq!(r.body, json!([]));

    // Student endpoints need a selected profile.
    for path in [
        "/api/me",
        "/api/stickers",
        "/api/curriculum",
        "/api/daily",
        "/api/units/pola-l1-pola-gambar",
    ] {
        let r = app.get(path).await;
        assert_eq!(r.status, StatusCode::UNAUTHORIZED, "{path}");
        assert!(r.body["error"].is_string());
        assert_eq!(r.body["code"], "no_profile");
    }

    // Validation
    let r = app
        .post(
            "/api/profiles",
            json!({ "name": "Siti", "avatar": "🐱", "grade": 7 }),
        )
        .await;
    assert_eq!(r.status, StatusCode::BAD_REQUEST);
    assert!(r.body["error"].as_str().unwrap().contains("Kelas"));
    let r = app
        .post(
            "/api/profiles",
            json!({ "name": "  ", "avatar": "🐱", "grade": 1 }),
        )
        .await;
    assert_eq!(r.status, StatusCode::BAD_REQUEST);
    let r = app.post("/api/profiles", json!({ "name": "Siti" })).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert!(r.body["error"].is_string());

    let r = app
        .post(
            "/api/profiles",
            json!({ "name": " Siti ", "avatar": "🐱", "grade": 2 }),
        )
        .await;
    assert_eq!(r.status, StatusCode::CREATED);
    assert_eq!(r.body["name"], "Siti");
    assert_eq!(r.body["avatar"], "🐱");
    assert_eq!(r.body["grade"], 2);
    let id = r.body["id"].as_str().unwrap().to_string();

    let r = app.get("/api/profiles").await;
    assert_eq!(r.body.as_array().unwrap().len(), 1);
    assert_eq!(r.body[0]["id"], id.as_str());

    let r = app
        .post(
            "/api/session",
            json!({ "profile_id": uuid::Uuid::new_v4() }),
        )
        .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);

    let r = app.post("/api/session", json!({ "profile_id": id })).await;
    assert_eq!(r.status, StatusCode::OK);
    let set_cookie = r.headers["set-cookie"].to_str().unwrap();
    assert!(set_cookie.starts_with("suugaku_profile="));
    assert!(set_cookie.contains("HttpOnly"));
    assert!(set_cookie.contains("SameSite=Lax"));

    let r = app.get("/api/me").await;
    assert_eq!(r.status, StatusCode::OK);
    assert_eq!(r.body["profile"]["id"], id.as_str());
    assert_eq!(r.body["stage"], "sd-awal");
    assert_eq!(r.body["streak"], 0);
    assert_eq!(r.body["stars_total"], 0);
    assert_eq!(r.body["due_reviews"], 0);
    assert_eq!(r.body["last_lesson"], Value::Null);

    // PATCH (no PIN set yet → allowed)
    let r = app
        .patch(&format!("/api/profiles/{id}"), json!({ "grade": 7 }))
        .await;
    assert_eq!(r.status, StatusCode::BAD_REQUEST);
    let r = app
        .patch(&format!("/api/profiles/{id}"), json!({ "grade": 5 }))
        .await;
    assert_eq!(r.status, StatusCode::OK);
    assert_eq!(r.body["grade"], 5);
    assert_eq!(r.body["name"], "Siti");
    assert_eq!(app.get("/api/me").await.body["stage"], "sd-akhir");
    let r = app
        .patch("/api/profiles/not-a-uuid", json!({ "grade": 5 }))
        .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);

    // last_lesson after activity
    app.attempt("pola-gambar-tumbuh-p01", "practice", "correct", true)
        .await;
    let me = app.get("/api/me").await.body;
    assert_eq!(me["last_lesson"]["id"], "pola-gambar-tumbuh");
    assert_eq!(me["last_lesson"]["unit_id"], "pola-l1-pola-gambar");
    assert_eq!(me["last_lesson"]["stage"], "sd-awal");

    // Logout
    let r = app.delete("/api/session").await;
    assert_eq!(r.status, StatusCode::NO_CONTENT);
    assert_eq!(app.get("/api/me").await.status, StatusCode::UNAUTHORIZED);

    // Deleting the profile invalidates a session pointing at it.
    app.post("/api/session", json!({ "profile_id": id })).await;
    let r = app.delete(&format!("/api/profiles/{id}")).await;
    assert_eq!(r.status, StatusCode::NO_CONTENT);
    assert_eq!(app.get("/api/me").await.status, StatusCode::UNAUTHORIZED);
    assert_eq!(
        app.delete(&format!("/api/profiles/{id}")).await.status,
        StatusCode::NOT_FOUND
    );
    app.cleanup().await;
}

#[tokio::test]
async fn parent_pin_gate() {
    let app = TestApp::spawn().await;
    let parent = app.logged_in_client().await;
    let kid = app.logged_in_client().await;

    let r = app
        .req_with(&kid, Method::GET, "/api/parent/status", None)
        .await;
    assert_eq!(r.body, json!({ "pin_set": false, "unlocked": true }));
    let r = app
        .req_with(
            &kid,
            Method::POST,
            "/api/parent/unlock",
            Some(json!({ "pin": "1234" })),
        )
        .await;
    assert_eq!(r.status, StatusCode::BAD_REQUEST);

    // Kid's profile exists before the PIN
    let r = app
        .req_with(
            &kid,
            Method::POST,
            "/api/profiles",
            Some(json!({ "name": "Andi", "avatar": "🐯", "grade": 1 })),
        )
        .await;
    assert_eq!(r.status, StatusCode::CREATED);
    let kid_id = r.body["id"].as_str().unwrap().to_string();

    // Bad PIN format
    for bad in ["123", "12a4", "12345"] {
        let r = app
            .req_with(
                &parent,
                Method::POST,
                "/api/parent/pin",
                Some(json!({ "pin": bad })),
            )
            .await;
        assert_eq!(r.status, StatusCode::BAD_REQUEST, "{bad}");
    }
    let r = app
        .req_with(
            &parent,
            Method::POST,
            "/api/parent/pin",
            Some(json!({ "pin": "1234" })),
        )
        .await;
    assert_eq!(r.status, StatusCode::OK);
    assert_eq!(r.body, json!({ "pin_set": true, "unlocked": true }));
    let cookie = r.headers["set-cookie"].to_str().unwrap().to_string();
    assert!(cookie.starts_with("suugaku_parent="));
    assert!(cookie.contains("HttpOnly"));
    let r = app
        .req_with(&parent, Method::GET, "/api/parent/status", None)
        .await;
    assert_eq!(r.body, json!({ "pin_set": true, "unlocked": true }));

    // Kid is locked out of parent actions
    let r = app
        .req_with(&kid, Method::GET, "/api/parent/status", None)
        .await;
    assert_eq!(r.body, json!({ "pin_set": true, "unlocked": false }));
    let r = app
        .req_with(
            &kid,
            Method::POST,
            "/api/profiles",
            Some(json!({ "name": "X", "avatar": "🐯", "grade": 1 })),
        )
        .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    assert_eq!(r.body["code"], "parent_locked");
    let r = app
        .req_with(
            &kid,
            Method::PATCH,
            &format!("/api/profiles/{kid_id}"),
            Some(json!({ "grade": 6 })),
        )
        .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    let r = app
        .req_with(
            &kid,
            Method::DELETE,
            &format!("/api/profiles/{kid_id}"),
            None,
        )
        .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    let r = app
        .req_with(
            &kid,
            Method::GET,
            &format!("/api/parent/report/{kid_id}"),
            None,
        )
        .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    // ...but can still list and pick profiles.
    let r = app.req_with(&kid, Method::GET, "/api/profiles", None).await;
    assert_eq!(r.status, StatusCode::OK);
    let r = app
        .req_with(
            &kid,
            Method::POST,
            "/api/session",
            Some(json!({ "profile_id": kid_id })),
        )
        .await;
    assert_eq!(r.status, StatusCode::OK);

    // Forged cookie is rejected
    let session = app
        .login(&TestApp::new_client(), common::EMAIL, common::PASSWORD)
        .await
        .cookie("suugaku_session")
        .unwrap();
    let forged = reqwest::Client::new();
    let exp = chrono::Utc::now().timestamp() + 3600;
    let r = forged
        .get(format!("{}/api/parent/status", app.base))
        .header(
            "cookie",
            format!(
                "suugaku_session={session}; suugaku_parent={exp}.{}",
                "00".repeat(32)
            ),
        )
        .send()
        .await
        .unwrap()
        .json::<Value>()
        .await
        .unwrap();
    assert_eq!(r["unlocked"], false);

    // Wrong PIN, then right PIN
    let r = app
        .req_with(
            &kid,
            Method::POST,
            "/api/parent/unlock",
            Some(json!({ "pin": "0000" })),
        )
        .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    assert_eq!(r.body["code"], "wrong_pin");
    let other = app.logged_in_client().await;
    let r = app
        .req_with(
            &other,
            Method::POST,
            "/api/parent/unlock",
            Some(json!({ "pin": "1234" })),
        )
        .await;
    assert_eq!(r.status, StatusCode::OK);
    let r = app
        .req_with(
            &other,
            Method::POST,
            "/api/profiles",
            Some(json!({ "name": "Rina", "avatar": "🐼", "grade": 3 })),
        )
        .await;
    assert_eq!(r.status, StatusCode::CREATED);
    let r = app
        .req_with(
            &other,
            Method::GET,
            &format!("/api/parent/report/{kid_id}"),
            None,
        )
        .await;
    assert_eq!(r.status, StatusCode::OK);

    // Lock
    let r = app
        .req_with(&other, Method::POST, "/api/parent/lock", None)
        .await;
    assert_eq!(r.body, json!({ "pin_set": true, "unlocked": false }));
    let r = app
        .req_with(&other, Method::GET, "/api/parent/status", None)
        .await;
    assert_eq!(r.body["unlocked"], false);

    // Changing the PIN needs the current PIN and invalidates other sessions.
    let r = app
        .req_with(
            &parent,
            Method::POST,
            "/api/parent/pin",
            Some(json!({ "pin": "5678" })),
        )
        .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    let r = app
        .req_with(
            &parent,
            Method::POST,
            "/api/parent/pin",
            Some(json!({ "pin": "5678", "current_pin": "9999" })),
        )
        .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    let r = app
        .req_with(
            &other,
            Method::POST,
            "/api/parent/unlock",
            Some(json!({ "pin": "1234" })),
        )
        .await;
    assert_eq!(r.status, StatusCode::OK);
    let r = app
        .req_with(
            &parent,
            Method::POST,
            "/api/parent/pin",
            Some(json!({ "pin": "5678", "current_pin": "1234" })),
        )
        .await;
    assert_eq!(r.status, StatusCode::OK);
    let r = app
        .req_with(&parent, Method::GET, "/api/parent/status", None)
        .await;
    assert_eq!(r.body["unlocked"], true);
    let r = app
        .req_with(&other, Method::GET, "/api/parent/status", None)
        .await;
    assert_eq!(
        r.body["unlocked"], false,
        "old parent cookie invalid after PIN change"
    );
    let r = app
        .req_with(
            &other,
            Method::POST,
            "/api/parent/unlock",
            Some(json!({ "pin": "1234" })),
        )
        .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);

    app.cleanup().await;
}

#[tokio::test]
async fn pin_brute_force_lockout() {
    let app = TestApp::spawn().await;
    app.post("/api/parent/pin", json!({ "pin": "1234" })).await;
    let c = app.logged_in_client().await;
    for _ in 0..5 {
        let r = app
            .req_with(
                &c,
                Method::POST,
                "/api/parent/unlock",
                Some(json!({ "pin": "0000" })),
            )
            .await;
        assert_eq!(r.status, StatusCode::FORBIDDEN);
    }
    let r = app
        .req_with(
            &c,
            Method::POST,
            "/api/parent/unlock",
            Some(json!({ "pin": "1234" })),
        )
        .await;
    assert_eq!(r.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(r.body["code"], "rate_limited");
    app.cleanup().await;
}

#[tokio::test]
async fn attempts_drive_leitner_boxes() {
    let app = TestApp::spawn().await;
    app.login_new_profile("Budi", 1).await;
    let today = app.today();
    let p = "pola-gambar-berulang-p01";

    // Validation
    let r = app.attempt("nope", "practice", "correct", true).await;
    assert_eq!(r.status, StatusCode::BAD_REQUEST);
    let r = app.attempt(p, "homework", "correct", true).await;
    assert_eq!(r.status, StatusCode::BAD_REQUEST);
    let r = app.attempt(p, "practice", "maybe", true).await;
    assert_eq!(r.status, StatusCode::BAD_REQUEST);

    // A correct first try on a fresh problem creates no review item.
    let r = app
        .attempt("pola-gambar-berulang-p02", "practice", "correct", true)
        .await;
    assert_eq!(r.status, StatusCode::CREATED);
    assert_eq!(r.body["outcome"], "success");
    assert_eq!(r.body["review"], Value::Null);

    // Wrong → box 1, due tomorrow.
    let r = app.attempt(p, "practice", "incorrect", true).await;
    assert_eq!(r.status, StatusCode::CREATED);
    assert!(r.body["id"].is_i64());
    assert_eq!(r.body["outcome"], "failure");
    assert_eq!(r.body["review"]["box"], 1);
    assert_eq!(
        r.body["review"]["due_on"],
        day_str(today + Duration::days(1))
    );
    assert_eq!(app.get("/api/me").await.body["due_reviews"], 0);

    // Correct before it is due: unchanged.
    let r = app.attempt(p, "practice", "correct", true).await;
    assert_eq!(r.body["review"]["box"], 1);
    assert_eq!(
        r.body["review"]["due_on"],
        day_str(today + Duration::days(1))
    );

    // Due today → correct climbs box 2 (+3d), 3 (+7d), 4 (+14d), then graduates.
    for (expected_box, days) in [(2, 3), (3, 7), (4, 14)] {
        set_due_today(&app, p).await;
        assert_eq!(app.get("/api/me").await.body["due_reviews"], 1);
        let r = app.attempt(p, "daily", "correct", true).await;
        assert_eq!(r.body["review"]["box"], expected_box, "{:?}", r.body);
        assert_eq!(
            r.body["review"]["due_on"],
            day_str(today + Duration::days(days))
        );
        assert_eq!(r.body["graduated"], false);
    }
    set_due_today(&app, p).await;
    let r = app.attempt(p, "daily", "correct", true).await;
    assert_eq!(r.body["review"], Value::Null);
    assert_eq!(r.body["graduated"], true);
    let n: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM review_items")
        .fetch_one(&app.pool)
        .await
        .unwrap();
    assert_eq!(n, 0);

    // Correct only after a retry counts as a miss → back to box 1.
    let r = app.attempt(p, "practice", "correct", false).await;
    assert_eq!(r.body["outcome"], "failure");
    assert_eq!(r.body["review"]["box"], 1);

    // A miss from a high box resets to box 1.
    sqlx::query("UPDATE review_items SET box = 3")
        .execute(&app.pool)
        .await
        .unwrap();
    let r = app.attempt(p, "daily", "incorrect", true).await;
    assert_eq!(r.body["review"]["box"], 1);

    // Legacy proof self-grades are no longer accepted.
    let r = app.attempt(p, "practice", "self_full", true).await;
    assert_eq!(r.status, StatusCode::BAD_REQUEST);

    // Attempts store content-derived lesson/unit ids.
    let row: (Option<String>, Option<String>) =
        sqlx::query_as("SELECT lesson_id, unit_id FROM attempts WHERE problem_id = $1 LIMIT 1")
            .bind(p)
            .fetch_one(&app.pool)
            .await
            .unwrap();
    assert_eq!(row.0.as_deref(), Some("pola-gambar-berulang"));
    assert_eq!(row.1.as_deref(), Some("pola-l1-pola-gambar"));

    // Challenge problem misses also enter review, without a lesson.
    let r = app
        .attempt("tantangan-pola-l1-01", "challenge", "incorrect", true)
        .await;
    assert_eq!(r.body["review"]["box"], 1);
    app.cleanup().await;
}

#[tokio::test]
async fn lesson_and_challenge_completion_stars() {
    let app = TestApp::spawn().await;
    app.login_new_profile("Dewi", 1).await;

    let r = app
        .post(
            "/api/lessons/pola-gambar-berulang/complete",
            json!({ "correct": 9, "total": 10 }),
        )
        .await;
    assert_eq!(r.status, StatusCode::OK);
    assert_eq!(r.body["stars"], 3);
    assert_eq!(r.body["best_stars"], 3);
    assert_eq!(r.body["new_best"], true);
    assert_eq!(r.body["previous_stars"], Value::Null);

    // A worse run keeps the best.
    let r = app
        .post(
            "/api/lessons/pola-gambar-berulang/complete",
            json!({ "correct": 5, "total": 10 }),
        )
        .await;
    assert_eq!(r.body["stars"], 1);
    assert_eq!(r.body["best_stars"], 3);
    assert_eq!(r.body["previous_stars"], 3);
    assert_eq!(r.body["new_best"], false);

    let r = app
        .post(
            "/api/lessons/pola-gambar-tumbuh/complete",
            json!({ "correct": 7, "total": 10 }),
        )
        .await;
    assert_eq!(r.body["stars"], 2);
    let r = app
        .post(
            "/api/lessons/membilang-sampai-20/complete",
            json!({ "correct": 0, "total": 2 }),
        )
        .await;
    assert_eq!(r.body["stars"], 1);

    // Validation
    let r = app
        .post(
            "/api/lessons/pola-gambar-tumbuh/complete",
            json!({ "correct": 11, "total": 10 }),
        )
        .await;
    assert_eq!(r.status, StatusCode::BAD_REQUEST);
    let r = app
        .post(
            "/api/lessons/nope/complete",
            json!({ "correct": 1, "total": 1 }),
        )
        .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);

    // Challenge
    let r = app
        .post(
            "/api/challenges/tantangan-pola-l1/complete",
            json!({ "score": 7, "max_score": 7 }),
        )
        .await;
    assert_eq!(r.status, StatusCode::OK);
    assert_eq!(r.body["stars"], 3);
    let r = app
        .post(
            "/api/challenges/tantangan-pola-l1/complete",
            json!({ "score": 8, "max_score": 7 }),
        )
        .await;
    assert_eq!(r.status, StatusCode::BAD_REQUEST);

    // Reflected in unit, curriculum, lesson, challenge, and me
    let unit = app.get("/api/units/pola-l1-pola-gambar").await.body;
    assert_eq!(unit["stage"], "sd-awal");
    assert_eq!(unit["color"], "violet");
    assert_eq!(unit["lessons"][0]["id"], "pola-gambar-berulang");
    assert_eq!(unit["lessons"][0]["stars"], 3);
    assert_eq!(unit["lessons"][0]["completed"], true);
    assert_eq!(unit["lessons"][1]["stars"], 2);
    assert_eq!(unit["challenges"][0]["id"], "tantangan-pola-l1");
    assert_eq!(unit["challenges"][0]["stars"], 3);
    assert_eq!(unit["challenges"][0]["max_score"], 7);
    assert_eq!(unit["stars"], 5);
    assert_eq!(unit["mastery"], 0.833);

    let cur = app.get("/api/curriculum").await.body;
    assert_eq!(cur["domains"].as_array().unwrap().len(), 3);
    assert_eq!(cur["domains"][0]["id"], "bilangan");
    let units = cur["units"].as_array().unwrap();
    assert_eq!(units.len(), 3);
    let pola = units
        .iter()
        .find(|u| u["id"] == "pola-l1-pola-gambar")
        .unwrap();
    assert_eq!(pola["lesson_count"], 2);
    assert_eq!(pola["challenge_count"], 1);
    assert_eq!(pola["stars"], 5);
    assert_eq!(pola["mastery"], 0.833);
    let geo = units
        .iter()
        .find(|u| u["id"] == "geometri-l4-luas")
        .unwrap();
    assert_eq!(geo["level"], 4);
    assert_eq!(geo["stage"], "sd-akhir");
    assert_eq!(geo["mastery"], 0.0);

    let lesson = app.get("/api/lessons/pola-gambar-berulang").await.body;
    assert_eq!(lesson["level"], 1);
    assert_eq!(lesson["stage"], "sd-awal");
    assert_eq!(lesson["stars"], 3);
    assert_eq!(
        lesson["discussion_prompt"],
        "Ajak anak menyusun sendok dan garpu bergantian di meja makan, lalu minta ia menjelaskan inti polanya."
    );
    assert_eq!(lesson["steps"][2]["type"], "check");
    assert_eq!(lesson["practice"][0]["answer"]["correct"], 1);

    let lesson_no_prompt = app.get("/api/lessons/luas-persegi-panjang").await.body;
    assert!(
        lesson_no_prompt.get("discussion_prompt").is_none(),
        "discussion_prompt should be omitted when absent"
    );
    assert_eq!(
        app.get("/api/lessons/nope").await.status,
        StatusCode::NOT_FOUND
    );

    let ch = app.get("/api/challenges/tantangan-pola-l1").await.body;
    assert_eq!(ch["problems"][1]["points"], 4);
    assert_eq!(ch["stars"], 3);
    assert_eq!(ch["best_score"], 7);

    let me = app.get("/api/me").await.body;
    assert_eq!(me["stars_total"], 3 + 2 + 1 + 3);
    assert_eq!(me["active_today"], true);
    assert_eq!(me["streak"], 1);
    app.cleanup().await;
}

#[tokio::test]
async fn daily_queue_composition() {
    let app = TestApp::spawn().await;
    app.login_new_profile("Rina", 1).await;

    // Nothing started → empty.
    let d = app.get("/api/daily").await.body;
    assert_eq!(d["size"], 10);
    assert_eq!(d["problems"], json!([]));

    // Start two lessons: a miss in "berulang", then a hit in "tumbuh" (most recent).
    app.attempt("pola-gambar-berulang-p01", "practice", "incorrect", true)
        .await;
    tokio::time::sleep(std::time::Duration::from_millis(20)).await;
    app.attempt("pola-gambar-tumbuh-p01", "practice", "correct", true)
        .await;

    let d = app.get("/api/daily").await.body;
    let probs = d["problems"].as_array().unwrap();
    let ids: Vec<&str> = probs.iter().map(|p| p["id"].as_str().unwrap()).collect();
    // berulang-p01 is scheduled for tomorrow: not offered yet.
    assert!(!ids.contains(&"pola-gambar-berulang-p01"));
    assert_eq!(d["review_count"], 0);
    // 5 unseen in berulang + 3 unseen in tumbuh, interleaved, tumbuh first.
    assert_eq!(d["new_count"], 8);
    assert_eq!(
        &ids[..4],
        &[
            "pola-gambar-tumbuh-p02",
            "pola-gambar-berulang-p02",
            "pola-gambar-tumbuh-p03",
            "pola-gambar-berulang-p03",
        ]
    );
    // Refill with already-practised problems not in Leitner.
    assert_eq!(d["refresh_count"], 1);
    assert_eq!(ids.len(), 9);
    assert_eq!(*ids.last().unwrap(), "pola-gambar-tumbuh-p01");
    // Check-step and challenge problems are never offered as "new".
    assert!(
        ids.iter()
            .all(|id| !id.contains("-c0") && !id.starts_with("tantangan"))
    );
    let first = &probs[0];
    assert_eq!(first["reason"], "new");
    assert_eq!(first["lesson_id"], "pola-gambar-tumbuh");
    assert_eq!(first["unit_id"], "pola-l1-pola-gambar");
    assert_eq!(first["level"], 1);
    assert_eq!(first["stage"], "sd-awal");
    assert!(
        first["answer"].is_object(),
        "answer key is sent to the client"
    );

    // Once due, the review comes first and the queue caps at 10.
    set_due_today(&app, "pola-gambar-berulang-p01").await;
    let d = app.get("/api/daily").await.body;
    let probs = d["problems"].as_array().unwrap();
    assert_eq!(probs.len(), 10);
    assert_eq!(d["review_count"], 1);
    assert_eq!(probs[0]["id"], "pola-gambar-berulang-p01");
    assert_eq!(probs[0]["reason"], "review");
    assert_eq!(probs[0]["box"], 1);
    assert_eq!(d["new_count"], 8);
    assert_eq!(d["refresh_count"], 1);

    // Due challenge reviews are included with lesson_id null.
    app.attempt("tantangan-pola-l1-01", "challenge", "incorrect", true)
        .await;
    set_due_today(&app, "tantangan-pola-l1-01").await;
    let d = app.get("/api/daily").await.body;
    assert_eq!(d["review_count"], 2);
    let ch = d["problems"]
        .as_array()
        .unwrap()
        .iter()
        .find(|p| p["id"] == "tantangan-pola-l1-01")
        .unwrap();
    assert_eq!(ch["lesson_id"], Value::Null);
    assert_eq!(ch["challenge_id"], "tantangan-pola-l1");
    assert_eq!(d["problems"].as_array().unwrap().len(), 10);

    app.cleanup().await;
}

#[tokio::test]
async fn streak_counts_consecutive_days() {
    let app = TestApp::spawn().await;
    let id = app.login_new_profile("Siti", 2).await;
    let pid = uuid::Uuid::parse_str(&id).unwrap();
    let today = app.today();
    let add_day = |offset: i64| {
        let pool = app.pool.clone();
        async move {
            sqlx::query("INSERT INTO activity_days (profile_id, day) VALUES ($1, $2)")
                .bind(pid)
                .bind(today - Duration::days(offset))
                .execute(&pool)
                .await
                .unwrap();
        }
    };

    add_day(4).await;
    let me = app.get("/api/me").await.body;
    assert_eq!(me["streak"], 0, "a gap before yesterday breaks the streak");

    add_day(1).await;
    add_day(2).await;
    let me = app.get("/api/me").await.body;
    assert_eq!(me["streak"], 2, "still alive until today ends");
    assert_eq!(me["active_today"], false);

    app.attempt("membilang-sampai-20-p01", "practice", "correct", true)
        .await;
    let me = app.get("/api/me").await.body;
    assert_eq!(me["streak"], 3);
    assert_eq!(me["active_today"], true);

    add_day(3).await;
    assert_eq!(app.get("/api/me").await.body["streak"], 5);

    // Multiple activities on one day count once.
    app.post(
        "/api/lessons/membilang-sampai-20/complete",
        json!({ "correct": 2, "total": 2 }),
    )
    .await;
    assert_eq!(app.get("/api/me").await.body["streak"], 5);
    app.cleanup().await;
}

#[tokio::test]
async fn parent_report_skill_map() {
    let app = TestApp::spawn().await;
    let id = app.login_new_profile("Budi", 1).await;

    app.attempt("pola-gambar-berulang-p01", "practice", "incorrect", true)
        .await;
    app.attempt("pola-gambar-berulang-p01", "practice", "incorrect", true)
        .await;
    app.attempt("pola-gambar-berulang-p02", "practice", "correct", true)
        .await;
    app.attempt("pola-gambar-tumbuh-p01", "practice", "correct", false)
        .await;
    app.attempt("membilang-sampai-20-p01", "practice", "correct", true)
        .await;
    app.post(
        "/api/lessons/pola-gambar-berulang/complete",
        json!({ "correct": 9, "total": 10 }),
    )
    .await;

    // Lock the parent area; the report needs the PIN.
    app.post("/api/parent/pin", json!({ "pin": "4321" })).await;
    let kid = app.logged_in_client().await;
    let r = app
        .req_with(&kid, Method::GET, &format!("/api/parent/report/{id}"), None)
        .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);

    let r = app.get(&format!("/api/parent/report/{id}")).await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
    let rep = r.body;
    assert_eq!(rep["profile"]["id"], id.as_str());
    assert_eq!(rep["streak"], 1);
    assert_eq!(rep["stars_total"], 3);

    // One cell per (domain, level) with units, in domain order then level.
    let cells = rep["skill_map"].as_array().unwrap();
    let keys: Vec<(String, i64)> = cells
        .iter()
        .map(|c| {
            (
                c["domain"].as_str().unwrap().to_string(),
                c["level"].as_i64().unwrap(),
            )
        })
        .collect();
    assert_eq!(
        keys,
        vec![
            ("bilangan".to_string(), 1),
            ("pola".to_string(), 1),
            ("geometri".to_string(), 4)
        ]
    );
    let pola = &cells[1];
    assert_eq!(pola["mastery"], 0.5);
    assert_eq!(pola["attempts"], 4);
    assert_eq!(pola["correct"], 1);
    assert_eq!(pola["accuracy"], 0.25);
    assert_eq!(pola["lesson_count"], 2);
    assert_eq!(pola["lessons_completed"], 1);
    assert_eq!(pola["stage"], "sd-awal");
    let bil = &cells[0];
    assert_eq!(bil["attempts"], 1);
    assert_eq!(bil["correct"], 1);
    assert_eq!(bil["mastery"], 0.0);
    let geo = &cells[2];
    assert_eq!(geo["attempts"], 0);
    assert_eq!(geo["accuracy"], Value::Null);
    assert_eq!(geo["stage"], "sd-akhir");

    // Weak problems: most misses first.
    let weak = rep["weak_problems"].as_array().unwrap();
    assert_eq!(weak.len(), 2);
    assert_eq!(weak[0]["problem_id"], "pola-gambar-berulang-p01");
    assert_eq!(weak[0]["misses"], 2);
    assert_eq!(weak[0]["attempts"], 2);
    assert_eq!(weak[0]["box"], 1);
    assert_eq!(weak[0]["lesson_title"], "Pola Berulang");
    assert!(weak[0]["prompt"].is_string());
    assert_eq!(weak[1]["problem_id"], "pola-gambar-tumbuh-p01");

    // Recent days: 14 entries, oldest first, today last.
    let days = rep["recent_days"].as_array().unwrap();
    assert_eq!(days.len(), 14);
    let last = days.last().unwrap();
    assert_eq!(last["day"], day_str(app.today()));
    assert_eq!(last["active"], true);
    assert_eq!(last["attempts"], 5);
    assert_eq!(last["correct"], 2);
    assert_eq!(last["duration_ms"], 5 * 1500);
    assert_eq!(days[0]["active"], false);

    let lessons = rep["lessons"].as_array().unwrap();
    assert_eq!(lessons.len(), 1);
    assert_eq!(lessons[0]["lesson_id"], "pola-gambar-berulang");
    assert_eq!(lessons[0]["stars"], 3);
    assert_eq!(rep["challenges"], json!([]));

    let r = app
        .get(&format!("/api/parent/report/{}", uuid::Uuid::new_v4()))
        .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    app.cleanup().await;
}

#[tokio::test]
async fn attempt_response_validation_and_parent_report_enrichment() {
    let app = TestApp::spawn().await;
    let pid = app.login_new_profile("Budi", 2).await;

    // Malformed, non-object, empty-tries, and >2048-byte responses never drop the attempt:
    // they succeed with 201, preserve Leitner updates, and store NULL for `response`.
    for bad_resp in [
        json!([1, 2, 3]),
        json!({ "tries": [{ "type": "number", "value": 5 }] }),
        json!({ "tries": [] }),
        json!({ "tries": [{ "type": "text", "value": "a".repeat(2100) }] }),
        Value::Null,
    ] {
        let r = app
            .post(
                "/api/attempts",
                json!({
                    "problem_id": "pola-gambar-berulang-p02",
                    "source": "practice",
                    "result": "incorrect",
                    "first_try": true,
                    "response": bad_resp
                }),
            )
            .await;
        assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);
        assert_eq!(r.body["review"]["box"], 1);
        let id = r.body["id"].as_i64().unwrap();
        let stored: Option<Value> =
            sqlx::query_scalar("SELECT response FROM attempts WHERE id = $1")
                .bind(id)
                .fetch_one(&app.pool)
                .await
                .unwrap();
        assert_eq!(stored, None);
    }

    // Valid object responses on a weak problem:
    // 1) miss #1, 2) miss #2 (latest miss), 3) later first-try correct.
    // weak_problems must surface miss #2 (latest miss), NOT the later correct attempt.
    let miss1 = app
        .post(
            "/api/attempts",
            json!({
                "problem_id": "pola-gambar-berulang-p01",
                "source": "practice",
                "result": "incorrect",
                "first_try": false,
                "response": { "tries": [{ "type": "choice", "index": 0 }, { "type": "choice", "index": 2 }] }
            }),
        )
        .await;
    assert_eq!(miss1.status, StatusCode::CREATED);

    let miss2 = app
        .post(
            "/api/attempts",
            json!({
                "problem_id": "pola-gambar-berulang-p01",
                "source": "daily",
                "result": "correct",
                "first_try": false,
                "hints_used": 2,
                "duration_ms": 42000,
                "response": { "tries": [{ "type": "choice", "index": 0 }, { "type": "choice", "index": 1 }] }
            }),
        )
        .await;
    assert_eq!(miss2.status, StatusCode::CREATED);
    let latest_miss_id = miss2.body["id"].as_i64().unwrap();

    let later_correct = app
        .post(
            "/api/attempts",
            json!({
                "problem_id": "pola-gambar-berulang-p01",
                "source": "daily",
                "result": "correct",
                "first_try": true,
                "hints_used": 0,
                "duration_ms": 12000,
                "response": { "tries": [{ "type": "choice", "index": 1 }] }
            }),
        )
        .await;
    assert_eq!(later_correct.status, StatusCode::CREATED);
    let latest_id = later_correct.body["id"].as_i64().unwrap();

    let rep = app.get(&format!("/api/parent/report/{pid}")).await;
    assert_eq!(rep.status, StatusCode::OK, "{:?}", rep.body);

    // weak_problems surfaces the latest MISS (miss2), not the subsequent first-try correct,
    // along with full drilldown fields (visual, explanation, attempt metadata).
    let weak = rep.body["weak_problems"].as_array().unwrap();
    let p01 = weak
        .iter()
        .find(|w| w["problem_id"] == "pola-gambar-berulang-p01")
        .unwrap();
    assert_eq!(p01["last_attempt_id"], latest_miss_id);
    assert_eq!(
        p01["last_response"],
        json!({ "tries": [{ "type": "choice", "index": 0 }, { "type": "choice", "index": 1 }] })
    );
    assert_eq!(p01["answer"]["type"], "choice");
    assert_eq!(p01["visual"]["kind"], "emoji_row");
    assert_eq!(
        p01["explanation"],
        "Polanya 🍎🍌 berulang. Setelah 🍎 datang 🍌."
    );
    assert_eq!(p01["last_source"], "daily");
    assert_eq!(p01["last_result"], "correct");
    assert_eq!(p01["last_first_try"], false);
    assert_eq!(p01["last_hints_used"], 2);
    assert_eq!(p01["last_duration_ms"], 42000);
    assert!(p01["last_miss_at"].is_string());

    // recent_attempts ordered newest first with response, answer, visual, and explanation
    let recent = rep.body["recent_attempts"].as_array().unwrap();
    assert_eq!(recent.len(), 8);
    assert_eq!(recent[0]["id"], latest_id);
    assert_eq!(recent[0]["problem_id"], "pola-gambar-berulang-p01");
    assert_eq!(recent[0]["source"], "daily");
    assert_eq!(recent[0]["result"], "correct");
    assert_eq!(recent[0]["first_try"], true);
    assert_eq!(recent[0]["answer"]["type"], "choice");
    assert_eq!(recent[0]["visual"]["kind"], "emoji_row");
    assert_eq!(
        recent[0]["explanation"],
        "Polanya 🍎🍌 berulang. Setelah 🍎 datang 🍌."
    );
    assert_eq!(
        recent[0]["response"],
        json!({ "tries": [{ "type": "choice", "index": 1 }] })
    );
    assert_eq!(recent[1]["id"], latest_miss_id);
    assert_eq!(recent[7]["problem_id"], "pola-gambar-berulang-p02");
    assert_eq!(recent[7]["visual"], Value::Null);
    assert!(recent[7]["explanation"].is_string());
    assert_eq!(recent[7]["response"], Value::Null);

    app.cleanup().await;
}

#[tokio::test]
async fn parent_report_lesson_signals() {
    let app = TestApp::spawn().await;
    let pid = app.login_new_profile("Dina", 1).await;

    // Lesson 1 (pola-gambar-berulang): 5 attempts (3 valid durations [60_000, 70_000, 80_000] -> median 70_000,
    // plus one 0ms and one >30min idle outlier that must be excluded), total hints = 6 (avg 1.2).
    // -> both hint_heavy and slow!
    for (problem_id, hints_used, duration_ms) in [
        ("pola-gambar-berulang-p01", 2, 60_000),
        ("pola-gambar-berulang-p02", 1, 70_000),
        ("pola-gambar-berulang-p03", 1, 80_000),
        ("pola-gambar-berulang-p04", 1, 0),
        ("pola-gambar-berulang-p05", 1, 2_000_000),
    ] {
        let r = app
            .post(
                "/api/attempts",
                json!({
                    "problem_id": problem_id,
                    "source": "practice",
                    "result": "correct",
                    "first_try": true,
                    "hints_used": hints_used,
                    "duration_ms": duration_ms,
                }),
            )
            .await;
        assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);
    }
    app.post(
        "/api/lessons/pola-gambar-berulang/complete",
        json!({ "correct": 4, "total": 5 }),
    )
    .await;

    // Lesson 2 (pola-gambar-tumbuh): only 2 attempts with heavy hints & slow duration -> below
    // minimum sample size (3), so NOT flagged.
    for (problem_id, hints_used, duration_ms) in [
        ("pola-gambar-tumbuh-p01", 3, 95_000),
        ("pola-gambar-tumbuh-p02", 2, 110_000),
    ] {
        let r = app
            .post(
                "/api/attempts",
                json!({
                    "problem_id": problem_id,
                    "source": "practice",
                    "result": "correct",
                    "first_try": true,
                    "hints_used": hints_used,
                    "duration_ms": duration_ms,
                }),
            )
            .await;
        assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);
    }

    // Lesson 3 (membilang-sampai-20): 3 attempts, 1 hint total (avg 0.333), fast median (15_000 ms),
    // not completed yet -> neither flag, completed: false.
    for (problem_id, hints_used, duration_ms) in [
        ("membilang-sampai-20-p01", 0, 10_000),
        ("membilang-sampai-20-p02", 1, 15_000),
        ("membilang-sampai-20-p01", 0, 20_000),
    ] {
        let r = app
            .post(
                "/api/attempts",
                json!({
                    "problem_id": problem_id,
                    "source": "practice",
                    "result": "correct",
                    "first_try": true,
                    "hints_used": hints_used,
                    "duration_ms": duration_ms,
                }),
            )
            .await;
        assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);
    }

    // Lesson 4 (luas-persegi-panjang, level 4): median 75_000 ms is >= 60_000 ms (L1-L2 threshold)
    // but < 90_000 ms (L3-L4 threshold), so slow must be false.
    for (problem_id, duration_ms) in [
        ("luas-persegi-panjang-p01", 70_000),
        ("luas-persegi-panjang-p02", 75_000),
        ("luas-persegi-panjang-c01", 80_000),
    ] {
        let r = app
            .post(
                "/api/attempts",
                json!({
                    "problem_id": problem_id,
                    "source": "practice",
                    "result": "correct",
                    "first_try": true,
                    "hints_used": 0,
                    "duration_ms": duration_ms,
                }),
            )
            .await;
        assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);
    }

    // Orphaned lesson (no longer present in content/) must be excluded from lesson_signals.
    let profile_uuid = uuid::Uuid::parse_str(&pid).unwrap();
    for _ in 0..4 {
        sqlx::query(
            "INSERT INTO attempts (profile_id, problem_id, lesson_id, unit_id, source, result, first_try, hints_used, duration_ms)
             VALUES ($1, 'deleted-lesson-p01', 'deleted-lesson-gone', 'deleted-unit', 'practice', 'incorrect', false, 3, 120000)",
        )
        .bind(profile_uuid)
        .execute(&app.pool)
        .await
        .unwrap();
    }

    let rep = app.get(&format!("/api/parent/report/{pid}")).await;
    assert_eq!(rep.status, StatusCode::OK, "{:?}", rep.body);
    let signals = rep.body["lesson_signals"].as_array().unwrap();
    assert_eq!(signals.len(), 4);
    assert!(
        signals
            .iter()
            .all(|s| s["lesson_id"] != "deleted-lesson-gone"),
        "removed lessons must not appear in lesson_signals"
    );

    // Flagged lesson sorts first despite being attempted earlier than the others,
    // and excludes both 0ms and >1_800_000ms idle outliers from timed_attempts/median.
    assert_eq!(signals[0]["lesson_id"], "pola-gambar-berulang");
    assert_eq!(signals[0]["attempts"], 5);
    assert_eq!(signals[0]["hint_attempts"], 5);
    assert_eq!(signals[0]["total_hints"], 6);
    assert_eq!(signals[0]["avg_hints"], 1.2);
    assert_eq!(signals[0]["timed_attempts"], 3);
    assert_eq!(signals[0]["median_duration_ms"], 70_000);
    assert_eq!(signals[0]["avg_duration_ms"], 70_000);
    assert_eq!(signals[0]["hint_heavy"], true);
    assert_eq!(signals[0]["slow"], true);
    assert_eq!(signals[0]["completed"], true);
    assert_eq!(signals[0]["stars"], 2);
    assert_eq!(
        signals[0]["discussion_prompt"],
        "Ajak anak menyusun sendok dan garpu bergantian di meja makan, lalu minta ia menjelaskan inti polanya."
    );

    // Unflagged lessons follow (most recently attempted first).
    let luas = signals
        .iter()
        .find(|s| s["lesson_id"] == "luas-persegi-panjang")
        .unwrap();
    assert_eq!(luas["level"], 4);
    assert_eq!(luas["timed_attempts"], 3);
    assert_eq!(luas["median_duration_ms"], 75_000);
    assert_eq!(luas["slow"], false);
    assert_eq!(luas["hint_heavy"], false);
    assert_eq!(luas["discussion_prompt"], Value::Null);

    let tumbuh = signals
        .iter()
        .find(|s| s["lesson_id"] == "pola-gambar-tumbuh")
        .unwrap();
    assert_eq!(tumbuh["attempts"], 2);
    assert_eq!(tumbuh["hint_heavy"], false);
    assert_eq!(tumbuh["slow"], false);
    assert_eq!(tumbuh["completed"], false);
    assert_eq!(tumbuh["stars"], 0);

    let membilang = signals
        .iter()
        .find(|s| s["lesson_id"] == "membilang-sampai-20")
        .unwrap();
    assert_eq!(membilang["attempts"], 3);
    assert_eq!(membilang["total_hints"], 1);
    assert_eq!(membilang["avg_hints"], 0.333);
    assert_eq!(membilang["median_duration_ms"], 15_000);
    assert_eq!(membilang["hint_heavy"], false);
    assert_eq!(membilang["slow"], false);
    assert_eq!(membilang["completed"], false);

    app.cleanup().await;
}

#[tokio::test]
async fn problem_reports_parent_and_student_flows() {
    let app = TestApp::spawn().await;
    let sibling_id = app.login_new_profile("Andi", 5).await;
    let sibling_attempt = app
        .post(
            "/api/attempts",
            json!({
                "problem_id": "luas-persegi-panjang-p01",
                "source": "practice",
                "result": "incorrect",
                "first_try": false,
                "response": { "tries": [{ "type": "fraction", "numerator": "1", "denominator": "2" }] }
            }),
        )
        .await;
    assert_eq!(sibling_attempt.status, StatusCode::CREATED);
    let sibling_aid = sibling_attempt.body["id"].as_i64().unwrap();

    let pid = app.login_new_profile("Siti", 5).await;

    // Record an attempt with a response for Siti
    let attempt_resp = json!({ "tries": [{ "type": "number", "value": "31" }, { "type": "number", "value": "13" }] });
    let a = app
        .post(
            "/api/attempts",
            json!({
                "problem_id": "luas-persegi-panjang-p02",
                "source": "practice",
                "result": "incorrect",
                "first_try": false,
                "response": attempt_resp
            }),
        )
        .await;
    assert_eq!(a.status, StatusCode::CREATED);
    let aid = a.body["id"].as_i64().unwrap();

    // Parent report happy path (with attempt_id filling profile_id automatically)
    let created = app
        .post(
            "/api/parent/reports",
            json!({
                "problem_id": "luas-persegi-panjang-p02",
                "attempt_id": aid,
                "note": "  Kunci terasa kurang jelas  "
            }),
        )
        .await;
    assert_eq!(created.status, StatusCode::CREATED, "{:?}", created.body);
    let report_id = created.body["id"].as_i64().unwrap();
    assert_eq!(created.body["profile_id"], pid.as_str());
    assert_eq!(created.body["profile_name"], "Siti");
    assert_eq!(created.body["attempt_id"], aid);
    assert_eq!(created.body["attempt_response"], attempt_resp);
    assert_eq!(created.body["note"], "Kunci terasa kurang jelas");
    assert_eq!(created.body["lesson_title"], "Luas Persegi Panjang");
    assert_eq!(created.body["level"], 4);
    assert!(created.body["prompt"].is_string());
    assert_eq!(created.body["answer"]["type"], "number");

    // Duplicate parent report is idempotent (200 OK with the same id, no duplicate row)
    let dup_parent = app
        .post(
            "/api/parent/reports",
            json!({
                "problem_id": "luas-persegi-panjang-p02",
                "attempt_id": aid,
                "note": "duplikat"
            }),
        )
        .await;
    assert_eq!(dup_parent.status, StatusCode::OK, "{:?}", dup_parent.body);
    assert_eq!(dup_parent.body["id"], report_id);

    // Validation: unknown problem_id, attempt_id/problem_id mismatch, note too long
    let bad = app
        .post(
            "/api/parent/reports",
            json!({ "problem_id": "no-such-prob" }),
        )
        .await;
    assert_eq!(bad.status, StatusCode::BAD_REQUEST);

    let mismatch = app
        .post(
            "/api/parent/reports",
            json!({
                "problem_id": "pola-gambar-berulang-p01",
                "attempt_id": aid
            }),
        )
        .await;
    assert_eq!(mismatch.status, StatusCode::BAD_REQUEST);

    let long_note = app
        .post(
            "/api/parent/reports",
            json!({
                "problem_id": "luas-persegi-panjang-p02",
                "note": "x".repeat(501)
            }),
        )
        .await;
    assert_eq!(long_note.status, StatusCode::BAD_REQUEST);

    // Child-side POST /api/reports:
    // - unknown problem_id -> 400
    assert_eq!(
        app.post("/api/reports", json!({ "problem_id": "no-such-prob" }))
            .await
            .status,
        StatusCode::BAD_REQUEST
    );
    // - rejects SD Awal (L1-L3) -> 400
    assert_eq!(
        app.post(
            "/api/reports",
            json!({ "problem_id": "pola-gambar-berulang-p01" }),
        )
        .await
        .status,
        StatusCode::BAD_REQUEST
    );
    // - rejects sibling profile's attempt_id -> 404
    assert_eq!(
        app.post(
            "/api/reports",
            json!({
                "problem_id": "luas-persegi-panjang-p01",
                "attempt_id": sibling_aid
            }),
        )
        .await
        .status,
        StatusCode::NOT_FOUND
    );
    // - rejects mismatched problem_id for own attempt_id -> 400
    assert_eq!(
        app.post(
            "/api/reports",
            json!({
                "problem_id": "luas-persegi-panjang-p01",
                "attempt_id": aid
            }),
        )
        .await
        .status,
        StatusCode::BAD_REQUEST
    );

    // - succeeds for SD Akhir with response snapshot (before attempt exists)
    let child_snap =
        json!({ "tries": [{ "type": "fraction", "numerator": "2", "denominator": "4" }] });
    let child_akhir = app
        .post(
            "/api/reports",
            json!({
                "problem_id": "luas-persegi-panjang-p01",
                "response": child_snap
            }),
        )
        .await;
    assert_eq!(
        child_akhir.status,
        StatusCode::CREATED,
        "{:?}",
        child_akhir.body
    );
    let child_report_id = child_akhir.body["id"].as_i64().unwrap();
    assert_eq!(child_akhir.body["profile_id"], pid.as_str());
    assert_eq!(child_akhir.body["attempt_id"], Value::Null);
    assert_eq!(child_akhir.body["attempt_response"], child_snap);
    assert_eq!(child_akhir.body["note"], "");

    // - duplicate child report is idempotent (200 OK, same id)
    let child_dup = app
        .post(
            "/api/reports",
            json!({
                "problem_id": "luas-persegi-panjang-p01",
                "response": child_snap
            }),
        )
        .await;
    assert_eq!(child_dup.status, StatusCode::OK, "{:?}", child_dup.body);
    assert_eq!(child_dup.body["id"], child_report_id);

    // - succeeds for SD Akhir with own valid attempt_id (for a distinct problem/attempt)
    let siti_c01 = app
        .post(
            "/api/attempts",
            json!({
                "problem_id": "luas-persegi-panjang-c01",
                "source": "lesson",
                "result": "incorrect",
                "first_try": false,
                "response": { "tries": [{ "type": "number", "value": "35" }] }
            }),
        )
        .await;
    assert_eq!(siti_c01.status, StatusCode::CREATED);
    let siti_c01_aid = siti_c01.body["id"].as_i64().unwrap();
    let child_with_attempt = app
        .post(
            "/api/reports",
            json!({
                "problem_id": "luas-persegi-panjang-c01",
                "attempt_id": siti_c01_aid
            }),
        )
        .await;
    assert_eq!(
        child_with_attempt.status,
        StatusCode::CREATED,
        "{:?}",
        child_with_attempt.body
    );
    assert_eq!(child_with_attempt.body["attempt_id"], siti_c01_aid);
    assert_eq!(
        child_with_attempt.body["attempt_response"],
        json!({ "tries": [{ "type": "number", "value": "35" }] })
    );

    // GET /api/parent/reports lists all three newest first, including child snapshot response
    let list = app.get("/api/parent/reports").await;
    assert_eq!(list.status, StatusCode::OK);
    let items = list.body.as_array().unwrap();
    assert_eq!(items.len(), 3);
    assert_eq!(items[1]["id"], child_report_id);
    assert_eq!(items[1]["attempt_response"], child_snap);
    assert_eq!(items[2]["id"], report_id);
    assert_eq!(items[2]["attempt_response"], attempt_resp);

    // Non-numeric report id on DELETE -> 404
    assert_eq!(
        app.delete("/api/parent/reports/abc").await.status,
        StatusCode::NOT_FOUND
    );

    // Parent PIN lock enforcement on GET/POST/DELETE /api/parent/reports
    app.post("/api/parent/pin", json!({ "pin": "1234" })).await;
    let locked = app.logged_in_client().await;
    assert_eq!(
        app.req_with(&locked, Method::GET, "/api/parent/reports", None)
            .await
            .status,
        StatusCode::FORBIDDEN
    );
    assert_eq!(
        app.req_with(
            &locked,
            Method::POST,
            "/api/parent/reports",
            Some(json!({ "problem_id": "luas-persegi-panjang-p01" }))
        )
        .await
        .status,
        StatusCode::FORBIDDEN
    );
    assert_eq!(
        app.req_with(
            &locked,
            Method::DELETE,
            &format!("/api/parent/reports/{report_id}"),
            None
        )
        .await
        .status,
        StatusCode::FORBIDDEN
    );

    // Cross-user isolation: another account cannot see, reference, or delete our reports/attempts
    let other = TestApp::new_client();
    let reg = app
        .register(&other, "tetangga@example.com", "rahasia-tetangga")
        .await;
    assert_eq!(reg.status, StatusCode::CREATED);
    let other_list = app
        .req_with(&other, Method::GET, "/api/parent/reports", None)
        .await;
    assert_eq!(other_list.status, StatusCode::OK);
    assert_eq!(other_list.body, json!([]));
    let other_ref_attempt = app
        .req_with(
            &other,
            Method::POST,
            "/api/parent/reports",
            Some(json!({
                "problem_id": "luas-persegi-panjang-p02",
                "attempt_id": aid
            })),
        )
        .await;
    assert_eq!(other_ref_attempt.status, StatusCode::NOT_FOUND);
    let other_del = app
        .req_with(
            &other,
            Method::DELETE,
            &format!("/api/parent/reports/{report_id}"),
            None,
        )
        .await;
    assert_eq!(other_del.status, StatusCode::NOT_FOUND);

    // Deleting the profile keeps its reports with profile_id/profile_name/attempt_id = null,
    // while preserving the snapshot response in attempt_response!
    assert_eq!(
        app.delete(&format!("/api/profiles/{pid}")).await.status,
        StatusCode::NO_CONTENT
    );
    let after_del = app.get("/api/parent/reports").await;
    assert_eq!(after_del.status, StatusCode::OK);
    let after_items = after_del.body.as_array().unwrap();
    let surviving_parent = after_items.iter().find(|r| r["id"] == report_id).unwrap();
    assert_eq!(surviving_parent["profile_id"], Value::Null);
    assert_eq!(surviving_parent["profile_name"], Value::Null);
    assert_eq!(surviving_parent["attempt_id"], Value::Null);
    assert_eq!(surviving_parent["attempt_response"], attempt_resp);
    let surviving_child = after_items
        .iter()
        .find(|r| r["id"] == child_report_id)
        .unwrap();
    assert_eq!(surviving_child["profile_id"], Value::Null);
    assert_eq!(surviving_child["profile_name"], Value::Null);
    assert_eq!(surviving_child["attempt_response"], child_snap);

    // Owner deletes report -> 204, second delete -> 404
    let del = app
        .delete(&format!("/api/parent/reports/{report_id}"))
        .await;
    assert_eq!(del.status, StatusCode::NO_CONTENT);
    let del_again = app
        .delete(&format!("/api/parent/reports/{report_id}"))
        .await;
    assert_eq!(del_again.status, StatusCode::NOT_FOUND);

    // Keep sibling_id used to silence unused warning
    assert!(!sibling_id.is_empty());

    app.cleanup().await;
}

#[tokio::test]
async fn attempt_health_sql_executes_and_aggregates() {
    #[derive(sqlx::FromRow, Debug)]
    struct AttemptHealthRow {
        row_type: String,
        problem_id: String,
        lesson_id: String,
        unit_id: String,
        source: String,
        attempt_count: i64,
        unique_profiles: i64,
        first_try_count: i64,
        first_try_rate: f64,
        correct_count: i64,
        correct_rate: f64,
        total_hints: i64,
        avg_hints: f64,
        hint_used_count: i64,
        hint_usage_rate: f64,
        median_duration_ms: Option<f64>,
        p90_duration_ms: Option<f64>,
        first_attempt_at: chrono::DateTime<chrono::Utc>,
        last_attempt_at: chrono::DateTime<chrono::Utc>,
    }

    const HEALTH_SQL: &str = include_str!("../scripts/attempt_health.sql");

    let app = TestApp::spawn().await;

    // Empty attempts table returns 0 rows cleanly inside a read-only transaction.
    let mut ro_tx = app.pool.begin().await.unwrap();
    sqlx::query("SET TRANSACTION READ ONLY")
        .execute(&mut *ro_tx)
        .await
        .unwrap();
    let empty_rows: Vec<AttemptHealthRow> = sqlx::query_as(HEALTH_SQL)
        .fetch_all(&mut *ro_tx)
        .await
        .unwrap();
    ro_tx.rollback().await.unwrap();
    assert!(empty_rows.is_empty());

    // Record attempts across 2 profiles, all 4 sources, and edge cases:
    // - Siti's daily retry on pola-gambar-berulang-p01 must be excluded from
    //   first_exposure_* rows while still counted in overall/source/problem_source.
    // - duration_ms = 0 and idle outliers > 1_800_000 ms must be excluded from
    //   median_duration_ms / p90_duration_ms.
    // - result='incorrect' with first_try=true must NOT count as first-try success.
    let _budi = app.login_new_profile("Budi", 1).await;
    for payload in [
        json!({
            "problem_id": "pola-gambar-berulang-p01",
            "source": "practice",
            "result": "correct",
            "first_try": true,
            "hints_used": 0,
            "duration_ms": 2000
        }),
        json!({
            "problem_id": "pola-gambar-berulang-p02",
            "source": "practice",
            "result": "correct",
            "first_try": false,
            "hints_used": 2,
            "duration_ms": 6000
        }),
        json!({
            "problem_id": "tantangan-pola-l1-01",
            "source": "challenge",
            "result": "incorrect",
            "first_try": false,
            "hints_used": 1,
            "duration_ms": 10000
        }),
    ] {
        let r = app.post("/api/attempts", payload).await;
        assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);
    }

    let _siti = app.login_new_profile("Siti", 2).await;
    for payload in [
        json!({
            "problem_id": "pola-gambar-berulang-p01",
            "source": "practice",
            "result": "correct",
            "first_try": true,
            "hints_used": 0,
            "duration_ms": 4000
        }),
        // Repeat attempt by Siti on the same problem via Leitner daily review.
        json!({
            "problem_id": "pola-gambar-berulang-p01",
            "source": "daily",
            "result": "incorrect",
            "first_try": true,
            "hints_used": 3,
            "duration_ms": 8000
        }),
        // Zero-duration attempt: excluded from duration percentiles.
        json!({
            "problem_id": "pola-gambar-berulang-c01",
            "source": "lesson",
            "result": "correct",
            "first_try": true,
            "hints_used": 0,
            "duration_ms": 0
        }),
        // Idle outlier (> 30 min) + incorrect with first_try=true.
        json!({
            "problem_id": "pola-gambar-berulang-p02",
            "source": "practice",
            "result": "incorrect",
            "first_try": true,
            "hints_used": 1,
            "duration_ms": 2000000
        }),
    ] {
        let r = app.post("/api/attempts", payload).await;
        assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);
    }

    let mut ro_tx = app.pool.begin().await.unwrap();
    sqlx::query("SET TRANSACTION READ ONLY")
        .execute(&mut *ro_tx)
        .await
        .unwrap();
    let rows: Vec<AttemptHealthRow> = sqlx::query_as(HEALTH_SQL)
        .fetch_all(&mut *ro_tx)
        .await
        .unwrap();
    ro_tx.rollback().await.unwrap();

    // Overall (all 7 attempts): valid durations [2000, 4000, 6000, 8000, 10000] -> p50=6000, p90=9200.
    let overall = rows.iter().find(|r| r.row_type == "overall").unwrap();
    assert_eq!(overall.attempt_count, 7);
    assert_eq!(overall.unique_profiles, 2);
    assert_eq!(overall.first_try_count, 3);
    assert!((overall.first_try_rate - 0.4286).abs() < 1e-4);
    assert_eq!(overall.correct_count, 4);
    assert!((overall.correct_rate - 0.5714).abs() < 1e-4);
    assert_eq!(overall.total_hints, 7);
    assert!((overall.avg_hints - 1.0).abs() < 1e-4);
    assert_eq!(overall.hint_used_count, 4);
    assert!((overall.hint_usage_rate - 0.5714).abs() < 1e-4);
    assert!((overall.median_duration_ms.unwrap() - 6000.0).abs() < 0.1);
    assert!((overall.p90_duration_ms.unwrap() - 9200.0).abs() < 0.1);
    assert!(overall.first_attempt_at <= overall.last_attempt_at);

    // First-exposure overall (6 attempts; excludes Siti's daily retry):
    // valid durations [2000, 4000, 6000, 10000] -> p50=5000, p90=8800.
    let fe_overall = rows
        .iter()
        .find(|r| r.row_type == "first_exposure_overall")
        .unwrap();
    assert_eq!(fe_overall.attempt_count, 6);
    assert_eq!(fe_overall.unique_profiles, 2);
    assert_eq!(fe_overall.first_try_count, 3);
    assert!((fe_overall.first_try_rate - 0.5).abs() < 1e-4);
    assert_eq!(fe_overall.total_hints, 4);
    assert!((fe_overall.avg_hints - 0.6667).abs() < 1e-4);
    assert!((fe_overall.median_duration_ms.unwrap() - 5000.0).abs() < 0.1);
    assert!((fe_overall.p90_duration_ms.unwrap() - 8800.0).abs() < 0.1);

    // Source breakdown includes Siti's daily retry; lesson source has only duration_ms=0 -> NULL median/p90.
    let daily = rows
        .iter()
        .find(|r| r.row_type == "source" && r.source == "daily")
        .unwrap();
    assert_eq!(daily.attempt_count, 1);
    assert_eq!(daily.first_try_count, 0);
    assert_eq!(daily.total_hints, 3);
    assert!((daily.median_duration_ms.unwrap() - 8000.0).abs() < 0.1);

    let lesson_src = rows
        .iter()
        .find(|r| r.row_type == "source" && r.source == "lesson")
        .unwrap();
    assert_eq!(lesson_src.attempt_count, 1);
    assert_eq!(lesson_src.median_duration_ms, None);
    assert_eq!(lesson_src.p90_duration_ms, None);

    // First-exposure lesson excludes NULL lesson_id (challenge) AND Siti's repeat daily attempt.
    // Valid durations in lesson: [2000, 4000, 6000] -> median 4000.0.
    let lesson_rows: Vec<&AttemptHealthRow> = rows
        .iter()
        .filter(|r| r.row_type == "first_exposure_lesson")
        .collect();
    assert_eq!(lesson_rows.len(), 1);
    assert_eq!(lesson_rows[0].lesson_id, "pola-gambar-berulang");
    assert_eq!(lesson_rows[0].unit_id, "pola-l1-pola-gambar");
    assert_eq!(lesson_rows[0].attempt_count, 5);
    assert_eq!(lesson_rows[0].unique_profiles, 2);
    assert_eq!(lesson_rows[0].first_try_count, 3);
    assert!((lesson_rows[0].first_try_rate - 0.6).abs() < 1e-4);
    assert_eq!(lesson_rows[0].total_hints, 3);
    assert!((lesson_rows[0].median_duration_ms.unwrap() - 4000.0).abs() < 0.1);

    // First-exposure problem p01 excludes Siti's repeat daily attempt (2 exposures, both first-try correct).
    let p01 = rows
        .iter()
        .find(|r| {
            r.row_type == "first_exposure_problem" && r.problem_id == "pola-gambar-berulang-p01"
        })
        .unwrap();
    assert_eq!(p01.attempt_count, 2);
    assert_eq!(p01.unique_profiles, 2);
    assert_eq!(p01.first_try_count, 2);
    assert!((p01.first_try_rate - 1.0).abs() < 1e-4);
    assert_eq!(p01.total_hints, 0);
    assert!((p01.median_duration_ms.unwrap() - 3000.0).abs() < 0.1);

    // First-exposure problem c01 has only duration_ms=0 -> NULL median/p90.
    let c01 = rows
        .iter()
        .find(|r| {
            r.row_type == "first_exposure_problem" && r.problem_id == "pola-gambar-berulang-c01"
        })
        .unwrap();
    assert_eq!(c01.attempt_count, 1);
    assert_eq!(c01.median_duration_ms, None);
    assert_eq!(c01.p90_duration_ms, None);

    // problem_source still captures all attempts including Siti's daily repeat.
    let p01_daily = rows
        .iter()
        .find(|r| {
            r.row_type == "problem_source"
                && r.problem_id == "pola-gambar-berulang-p01"
                && r.source == "daily"
        })
        .unwrap();
    assert_eq!(p01_daily.attempt_count, 1);
    assert_eq!(p01_daily.first_try_count, 0);
    assert!((p01_daily.first_try_rate - 0.0).abs() < 1e-4);
    assert!((p01_daily.median_duration_ms.unwrap() - 8000.0).abs() < 0.1);

    app.cleanup().await;
}

#[tokio::test]
async fn simulasi_list_detail_attempts_and_complete() {
    let app = TestApp::spawn().await;

    // Student endpoints require a selected profile.
    assert_eq!(
        app.get("/api/simulasi").await.status,
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(
        app.get("/api/simulasi/simulasi-l1-dasar").await.status,
        StatusCode::UNAUTHORIZED
    );

    let pid = app.login_new_profile("Rina", 1).await;

    // GET /api/simulasi returns ordered list with zero initial progress.
    let list = app.get("/api/simulasi").await;
    assert_eq!(list.status, StatusCode::OK);
    let items = list.body.as_array().unwrap();
    assert_eq!(items.len(), 1);
    assert_eq!(items[0]["id"], "simulasi-l1-dasar");
    assert_eq!(items[0]["levels"], json!([1]));
    assert_eq!(items[0]["stage"], "sd-awal");
    assert_eq!(items[0]["time_limit_minutes"], Value::Null);
    assert_eq!(items[0]["problem_count"], 4);
    assert_eq!(items[0]["max_points"], 15);
    assert_eq!(items[0]["stars"], 0);
    assert_eq!(items[0]["completed"], false);
    assert_eq!(items[0]["best_score"], Value::Null);
    assert_eq!(items[0]["best_total"], Value::Null);
    assert_eq!(items[0]["completed_at"], Value::Null);
    assert_eq!(items[0]["sections"].as_array().unwrap().len(), 3);
    assert_eq!(items[0]["sections"][0]["points"], 3);
    assert_eq!(items[0]["sections"][0]["problem_count"], 2);

    // 404 on unknown simulasi id.
    assert_eq!(
        app.get("/api/simulasi/tidak-ada").await.status,
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        app.post(
            "/api/simulasi/tidak-ada/complete",
            json!({ "score": 10, "max_score": 15 })
        )
        .await
        .status,
        StatusCode::NOT_FOUND
    );

    // GET /api/simulasi/{id} resolves sections and canonical ProblemEntry ownership metadata.
    let detail = app.get("/api/simulasi/simulasi-l1-dasar").await;
    assert_eq!(detail.status, StatusCode::OK);
    assert_eq!(detail.body["max_points"], 15);
    let secs = detail.body["sections"].as_array().unwrap();
    assert_eq!(secs.len(), 3);
    assert_eq!(secs[0]["problems"][0]["id"], "membilang-sampai-20-p01");
    assert_eq!(secs[0]["problems"][0]["points"], 3);
    assert_eq!(secs[0]["problems"][0]["unit_id"], "bilangan-l1-membilang");
    assert_eq!(secs[0]["problems"][0]["domain"], "bilangan");
    assert_eq!(secs[0]["problems"][1]["id"], "pola-gambar-berulang-p01");
    assert_eq!(secs[0]["problems"][1]["unit_id"], "pola-l1-pola-gambar");
    assert_eq!(secs[2]["problems"][0]["id"], "tantangan-pola-l1-01");
    assert_eq!(secs[2]["problems"][0]["points"], 5);
    assert_eq!(secs[2]["problems"][0]["challenge_id"], "tantangan-pola-l1");

    // POST /api/attempts with source: "simulasi" updates Leitner & owning unit stats.
    let hit = app
        .attempt("membilang-sampai-20-p01", "simulasi", "correct", true)
        .await;
    assert_eq!(hit.status, StatusCode::CREATED);
    assert_eq!(hit.body["outcome"], "success");

    let miss = app
        .attempt("pola-gambar-berulang-p01", "simulasi", "incorrect", false)
        .await;
    assert_eq!(miss.status, StatusCode::CREATED);
    assert_eq!(miss.body["outcome"], "failure");
    assert_eq!(miss.body["review"]["box"], 1);
    assert_eq!(
        miss.body["review"]["due_on"],
        day_str(app.today() + Duration::days(1))
    );

    // Parent report attributes simulasi attempts to their owning units/domains with source "simulasi".
    let report = app.get(&format!("/api/parent/report/{pid}")).await;
    assert_eq!(report.status, StatusCode::OK);
    let recent = report.body["recent_attempts"].as_array().unwrap();
    assert_eq!(recent.len(), 2);
    assert!(recent.iter().all(|a| a["source"] == "simulasi"));
    let bil_cell = report.body["skill_map"]
        .as_array()
        .unwrap()
        .iter()
        .find(|c| c["domain"] == "bilangan" && c["level"] == 1)
        .unwrap();
    assert_eq!(bil_cell["attempts"], 1);
    assert_eq!(bil_cell["correct"], 1);
    let pola_cell = report.body["skill_map"]
        .as_array()
        .unwrap()
        .iter()
        .find(|c| c["domain"] == "pola" && c["level"] == 1)
        .unwrap();
    assert_eq!(pola_cell["attempts"], 1);
    assert_eq!(pola_cell["correct"], 0);

    // POST /api/simulasi/{id}/complete validates score & max_score against max_points (15).
    for bad in [
        json!({ "score": -1, "max_score": 15 }),
        json!({ "score": 16, "max_score": 15 }),
        json!({ "score": 10, "max_score": 10 }),
        json!({ "score": 0, "max_score": 0 }),
    ] {
        let r = app
            .post("/api/simulasi/simulasi-l1-dasar/complete", bad)
            .await;
        assert_eq!(r.status, StatusCode::BAD_REQUEST, "{:?}", r.body);
    }

    // First completion: 11/15 (~73.3%) -> 2 stars.
    let c1 = app
        .post(
            "/api/simulasi/simulasi-l1-dasar/complete",
            json!({ "score": 11, "max_score": 15 }),
        )
        .await;
    assert_eq!(c1.status, StatusCode::OK);
    assert_eq!(c1.body["stars"], 2);
    assert_eq!(c1.body["best_stars"], 2);
    assert_eq!(c1.body["previous_stars"], Value::Null);
    assert_eq!(c1.body["new_best"], true);

    // Lower score later does not downgrade best_score or best_stars.
    let c2 = app
        .post(
            "/api/simulasi/simulasi-l1-dasar/complete",
            json!({ "score": 6, "max_score": 15 }),
        )
        .await;
    assert_eq!(c2.status, StatusCode::OK);
    assert_eq!(c2.body["stars"], 1);
    assert_eq!(c2.body["best_stars"], 2);
    assert_eq!(c2.body["previous_stars"], 2);
    assert_eq!(c2.body["new_best"], false);

    // Higher score upgrades best_score and best_stars (15/15 -> 3 stars).
    let c3 = app
        .post(
            "/api/simulasi/simulasi-l1-dasar/complete",
            json!({ "score": 15, "max_score": 15 }),
        )
        .await;
    assert_eq!(c3.status, StatusCode::OK);
    assert_eq!(c3.body["stars"], 3);
    assert_eq!(c3.body["best_stars"], 3);
    assert_eq!(c3.body["previous_stars"], 2);
    assert_eq!(c3.body["new_best"], true);

    // Persisted in challenge_progress, reflected in GET /api/simulasi, GET /api/simulasi/{id}, and /api/me stars_total.
    let list_after = app.get("/api/simulasi").await;
    assert_eq!(list_after.body[0]["completed"], true);
    assert_eq!(list_after.body[0]["stars"], 3);
    assert_eq!(list_after.body[0]["best_score"], 15);
    assert_eq!(list_after.body[0]["best_total"], 15);
    assert!(list_after.body[0]["completed_at"].is_string());

    let detail_after = app.get("/api/simulasi/simulasi-l1-dasar").await;
    assert_eq!(detail_after.body["stars"], 3);
    assert_eq!(detail_after.body["best_score"], 15);

    let me = app.get("/api/me").await;
    assert_eq!(me.body["stars_total"], 3);

    // Parent report surfaces completed simulasi alongside challenges (and reconciles stars_total).
    let report_after = app.get(&format!("/api/parent/report/{pid}")).await;
    assert_eq!(report_after.status, StatusCode::OK);
    assert_eq!(report_after.body["stars_total"], 3);
    assert_eq!(report_after.body["challenges"], json!([]));
    let rep_sim = report_after.body["simulasi"].as_array().unwrap();
    assert_eq!(rep_sim.len(), 1);
    assert_eq!(rep_sim[0]["id"], "simulasi-l1-dasar");
    assert_eq!(rep_sim[0]["title"], "Simulasi Dasar L1");
    assert_eq!(rep_sim[0]["levels"], json!([1]));
    assert_eq!(rep_sim[0]["stars"], 3);
    assert_eq!(rep_sim[0]["best_score"], 15);
    assert_eq!(rep_sim[0]["max_score"], 15);
    assert!(rep_sim[0]["completed_at"].is_string());

    // Clamping on read: if a stored row exceeds the simulasi's current max_points (e.g. after re-curation),
    // best_score and max_score are clamped to max_points so responses never report "20/15".
    sqlx::query(
        "UPDATE challenge_progress SET best_score = 20, max_score = 20 WHERE challenge_id = $1",
    )
    .bind("simulasi-l1-dasar")
    .execute(&app.pool)
    .await
    .unwrap();
    let list_clamped = app.get("/api/simulasi").await;
    assert_eq!(list_clamped.body[0]["best_score"], 15);
    assert_eq!(list_clamped.body[0]["best_total"], 15);
    let report_clamped = app.get(&format!("/api/parent/report/{pid}")).await;
    assert_eq!(report_clamped.body["simulasi"][0]["best_score"], 15);
    assert_eq!(report_clamped.body["simulasi"][0]["max_score"], 15);

    app.cleanup().await;
}

#[tokio::test]
async fn stickers_effort_and_mastery_milestones() {
    let app = TestApp::spawn().await;
    let pid = app.login_new_profile("Siti", 2).await;

    let find = |body: &Value, id: &str| -> Value {
        body["stickers"]
            .as_array()
            .unwrap()
            .iter()
            .find(|s| s["id"] == id)
            .unwrap_or_else(|| panic!("missing sticker {id}"))
            .clone()
    };

    // Initial state: 0 earned, catalog non-empty, /api/me agrees.
    let initial = app.get("/api/stickers").await;
    assert_eq!(initial.status, StatusCode::OK);
    assert_eq!(initial.body["earned_count"], 0);
    assert_eq!(initial.body["total_count"], 13);
    let me0 = app.get("/api/me").await;
    assert_eq!(me0.body["stickers_earned"], 0);
    assert_eq!(me0.body["stickers_total"], 13);

    // Streaks and speed NEVER grant stickers:
    // Seed a 10-day consecutive streak + 2 super-fast first-try solves (100ms, 0 hints).
    let pid_uuid = uuid::Uuid::parse_str(&pid).unwrap();
    for offset in 0..10 {
        let day = app.today() - Duration::days(offset);
        sqlx::query(
            "INSERT INTO activity_days (profile_id, day) VALUES ($1, $2) ON CONFLICT DO NOTHING",
        )
        .bind(pid_uuid)
        .bind(day)
        .execute(&app.pool)
        .await
        .unwrap();
    }
    for problem_id in ["pola-gambar-berulang-p01", "pola-gambar-berulang-p02"] {
        let r = app
            .post(
                "/api/attempts",
                json!({
                    "problem_id": problem_id,
                    "source": "practice",
                    "result": "correct",
                    "first_try": true,
                    "hints_used": 0,
                    "duration_ms": 100
                }),
            )
            .await;
        assert_eq!(r.status, StatusCode::CREATED);
    }
    let me_streak = app.get("/api/me").await;
    assert_eq!(me_streak.body["streak"], 10);
    let after_streak_and_speed = app.get("/api/stickers").await;
    assert_eq!(
        after_streak_and_speed.body["earned_count"], 0,
        "streaks and fast solves must never unlock stickers"
    );
    assert_eq!(
        find(&after_streak_and_speed.body, "penjelajah-latihan")["progress"],
        2
    );

    // Perseverance comeback (first_try: false, result: correct) + hint-assisted solve:
    // unlocks `pantang-menyerah-1` and `berani-bertanya`.
    let r = app
        .post(
            "/api/attempts",
            json!({
                "problem_id": "pola-gambar-tumbuh-p01",
                "source": "practice",
                "result": "correct",
                "first_try": false,
                "hints_used": 1,
                "duration_ms": 9500
            }),
        )
        .await;
    assert_eq!(r.status, StatusCode::CREATED);
    let s1 = app.get("/api/stickers").await;
    assert_eq!(find(&s1.body, "pantang-menyerah-1")["earned"], true);
    assert_eq!(find(&s1.body, "berani-bertanya")["earned"], true);
    assert_eq!(find(&s1.body, "bangkit-lagi")["earned"], false);
    assert_eq!(find(&s1.body, "bangkit-lagi")["progress"], 1);

    // Anti-farming: repeated retry comebacks on the SAME problem_id must still count only once!
    for _ in 0..3 {
        app.attempt("pola-gambar-tumbuh-p01", "practice", "correct", false)
            .await;
    }
    let s1_repeat = app.get("/api/stickers").await;
    assert_eq!(
        find(&s1_repeat.body, "bangkit-lagi")["progress"],
        1,
        "repeating comebacks on the same problem_id must only count once"
    );
    assert_eq!(find(&s1_repeat.body, "bangkit-lagi")["earned"], false);

    // Cross-attempt comeback (miss -> later first-try correct on a second distinct problem) counts once,
    // and a subsequent first-try correct on the same problem does NOT double-count.
    app.attempt("membilang-sampai-20-p01", "practice", "incorrect", false)
        .await;
    app.attempt("membilang-sampai-20-p01", "daily", "correct", true)
        .await;
    app.attempt("membilang-sampai-20-p01", "daily", "correct", true)
        .await;
    let s2 = app.get("/api/stickers").await;
    assert_eq!(find(&s2.body, "bangkit-lagi")["progress"], 2);

    // 3 more distinct problems with retry comebacks reach 5 -> unlocks `bangkit-lagi`, `pejuang-tekun` at 5/15.
    for problem_id in [
        "pola-gambar-tumbuh-p02",
        "pola-gambar-tumbuh-p03",
        "pola-gambar-tumbuh-p04",
    ] {
        app.attempt(problem_id, "practice", "correct", false).await;
    }
    let s3 = app.get("/api/stickers").await;
    assert_eq!(find(&s3.body, "bangkit-lagi")["earned"], true);
    assert_eq!(find(&s3.body, "bangkit-lagi")["progress"], 5);
    assert_eq!(find(&s3.body, "pejuang-tekun")["earned"], false);
    assert_eq!(find(&s3.body, "pejuang-tekun")["progress"], 5);

    // Total attempts so far: 2 + 1 + 3 + 3 + 3 = 12. Add 13 more -> 25 unlocks `penjelajah-latihan`.
    for _ in 0..13 {
        app.attempt("pola-gambar-berulang-p01", "practice", "incorrect", false)
            .await;
    }
    let s4 = app.get("/api/stickers").await;
    assert_eq!(find(&s4.body, "penjelajah-latihan")["earned"], true);
    assert_eq!(find(&s4.body, "penjelajah-latihan")["progress"], 25);

    // Lesson & unit mastery:
    // Complete lesson 1 with 1 star (1/10) -> unlocks `langkah-pertama`, not `penguasa-unit`.
    let c = app
        .post(
            "/api/lessons/pola-gambar-berulang/complete",
            json!({ "correct": 1, "total": 10 }),
        )
        .await;
    assert_eq!(c.status, StatusCode::OK);
    let s5 = app.get("/api/stickers").await;
    assert_eq!(find(&s5.body, "langkah-pertama")["earned"], true);
    assert_eq!(find(&s5.body, "penguasa-unit")["earned"], false);

    // Complete lesson 2 of the same unit with 2 stars (7/10) -> unit stars [1, 2], avg 1.5 < 2 -> not mastered yet.
    let c = app
        .post(
            "/api/lessons/pola-gambar-tumbuh/complete",
            json!({ "correct": 7, "total": 10 }),
        )
        .await;
    assert_eq!(c.status, StatusCode::OK);
    let s6 = app.get("/api/stickers").await;
    assert_eq!(find(&s6.body, "penguasa-unit")["earned"], false);

    // Upgrade lesson 1 to 3 stars (10/10) -> unit stars [3, 2], avg 2.5 >= 2 -> unit mastered!
    let c = app
        .post(
            "/api/lessons/pola-gambar-berulang/complete",
            json!({ "correct": 10, "total": 10 }),
        )
        .await;
    assert_eq!(c.status, StatusCode::OK);
    let s7 = app.get("/api/stickers").await;
    assert_eq!(find(&s7.body, "penguasa-unit")["earned"], true);
    assert_eq!(find(&s7.body, "kolektor-3-unit")["progress"], 1);
    assert_eq!(find(&s7.body, "bintang-tiga-3")["progress"], 1);

    // Master remaining 2 units across 2 more domains with 3 stars each ->
    // unlocks `kolektor-3-unit`, `penjelajah-3-bidang`, `penjelajah-semua-bidang` (dynamic target = 3 in fixture),
    // and `bintang-tiga-3`.
    for lesson_id in ["membilang-sampai-20", "luas-persegi-panjang"] {
        let c = app
            .post(
                &format!("/api/lessons/{lesson_id}/complete"),
                json!({ "correct": 10, "total": 10 }),
            )
            .await;
        assert_eq!(c.status, StatusCode::OK);
    }
    let s8 = app.get("/api/stickers").await;
    assert_eq!(find(&s8.body, "kolektor-3-unit")["earned"], true);
    assert_eq!(find(&s8.body, "penjelajah-3-bidang")["earned"], true);
    assert_eq!(find(&s8.body, "penjelajah-semua-bidang")["target"], 3);
    assert_eq!(find(&s8.body, "penjelajah-semua-bidang")["progress"], 3);
    assert_eq!(find(&s8.body, "penjelajah-semua-bidang")["earned"], true);
    assert_eq!(find(&s8.body, "bintang-tiga-3")["earned"], true);

    // Complete unit challenge -> unlocks `penantang-berani`, not `bintang-simulasi`.
    let ch = app
        .post(
            "/api/challenges/tantangan-pola-l1/complete",
            json!({ "score": 6, "max_score": 6 }),
        )
        .await;
    assert_eq!(ch.status, StatusCode::OK);
    let s9 = app.get("/api/stickers").await;
    assert_eq!(find(&s9.body, "penantang-berani")["earned"], true);
    assert_eq!(find(&s9.body, "bintang-simulasi")["earned"], false);

    // Complete simulasi -> unlocks `bintang-simulasi`.
    let sim = app
        .post(
            "/api/simulasi/simulasi-l1-dasar/complete",
            json!({ "score": 12, "max_score": 15 }),
        )
        .await;
    assert_eq!(sim.status, StatusCode::OK);
    let final_stickers = app.get("/api/stickers").await;
    assert_eq!(
        find(&final_stickers.body, "bintang-simulasi")["earned"],
        true
    );
    // All 13 except `pejuang-tekun` (5/15) -> 12 earned in the 3-domain fixture.
    assert_eq!(final_stickers.body["earned_count"], 12);
    assert_eq!(final_stickers.body["total_count"], 13);

    let me_final = app.get("/api/me").await;
    assert_eq!(me_final.body["stickers_earned"], 12);
    assert_eq!(me_final.body["stickers_total"], 13);

    app.cleanup().await;
}

#[tokio::test]
async fn parent_challenges_for_printing() {
    let app = TestApp::spawn().await;
    // No profile selected and no PIN yet: parent endpoints are open.
    let r = app.get("/api/parent/challenges").await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
    let list = r.body.as_array().unwrap();
    assert_eq!(list.len(), 1);
    let c = &list[0];
    assert_eq!(c["id"], "tantangan-pola-l1");
    assert_eq!(c["unit_id"], "pola-l1-pola-gambar");
    assert_eq!(c["level"], 1);
    assert_eq!(c["stage"], "sd-awal");
    assert_eq!(c["problem_count"], 2);
    assert_eq!(c["max_score"], 7);
    assert!(c["unit_title"].is_string());
    assert!(c["domain_title"].is_string());

    let r = app.get("/api/parent/challenges/tantangan-pola-l1").await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
    assert_eq!(r.body["max_score"], 7);
    assert_eq!(r.body["stage"], "sd-awal");
    let probs = r.body["problems"].as_array().unwrap();
    assert_eq!(probs.len(), 2);
    for p in probs {
        assert!(p["answer"].is_object());
        assert!(p["points"].is_number());
        assert!(p["hints"].is_array());
    }
    for k in ["stars", "completed", "best_score"] {
        assert!(r.body.get(k).is_none(), "no progress field {k}");
    }

    let r = app.get("/api/parent/challenges/nope").await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    assert_eq!(r.body["code"], "not_found");

    // Logged out
    let anon = TestApp::new_client();
    let r = app
        .req_with(&anon, Method::GET, "/api/parent/challenges", None)
        .await;
    assert_eq!(r.status, StatusCode::UNAUTHORIZED);

    // PIN set: another device on the same account, without the parent cookie, is locked out.
    let r = app.post("/api/parent/pin", json!({ "pin": "1234" })).await;
    assert_eq!(r.status, StatusCode::OK);
    let other = app.logged_in_client().await;
    for path in [
        "/api/parent/challenges",
        "/api/parent/challenges/tantangan-pola-l1",
    ] {
        let r = app.req_with(&other, Method::GET, path, None).await;
        assert_eq!(r.status, StatusCode::FORBIDDEN, "{path}");
        assert_eq!(r.body["code"], "parent_locked");
    }
    // The device that set the PIN is unlocked.
    let r = app.get("/api/parent/challenges").await;
    assert_eq!(r.status, StatusCode::OK);
    app.cleanup().await;
}

#[tokio::test]
async fn daily_review_sibling_substitution() {
    let app = TestApp::spawn().await;
    let profile_id = uuid::Uuid::parse_str(&app.login_new_profile("Dewi", 1).await).unwrap();
    let today = app.today();

    // 1. Miss pola-gambar-berulang-p01 (diff 1) -> Box 1 due today -> exact problem, no substitution.
    app.attempt("pola-gambar-berulang-p01", "practice", "incorrect", true)
        .await;
    set_due_today(&app, "pola-gambar-berulang-p01").await;
    let d = app.get("/api/daily").await.body;
    let first = &d["problems"][0];
    assert_eq!(first["id"], "pola-gambar-berulang-p01");
    assert_eq!(first["reason"], "review");
    assert_eq!(first["box"], 1);
    assert_eq!(first["review_problem_id"], Value::Null);

    // 2. Pass p01 on Box 1 -> Box 2. When due, substitute unattempted diff-1 sibling p03 (p02 is diff 2).
    let r = app
        .attempt("pola-gambar-berulang-p01", "daily", "correct", true)
        .await;
    assert_eq!(r.body["review"]["box"], 2);
    set_due_today(&app, "pola-gambar-berulang-p01").await;
    let d = app.get("/api/daily").await.body;
    let probs = d["problems"].as_array().unwrap();
    assert_eq!(probs[0]["id"], "pola-gambar-berulang-p03");
    assert_eq!(probs[0]["reason"], "review");
    assert_eq!(probs[0]["box"], 2);
    assert_eq!(probs[0]["review_problem_id"], "pola-gambar-berulang-p01");
    // No duplicate problem IDs (substituted sibling must not also appear in "new").
    let ids: Vec<&str> = probs.iter().map(|p| p["id"].as_str().unwrap()).collect();
    let unique: std::collections::HashSet<&str> = ids.iter().copied().collect();
    assert_eq!(ids.len(), unique.len(), "duplicate ids in daily: {ids:?}");

    // 3. Submit solved sibling p03 with review_problem_id = p01 -> advances p01 to Box 3.
    let sub_body = json!({
        "problem_id": "pola-gambar-berulang-p03",
        "source": "daily",
        "result": "correct",
        "first_try": true,
        "review_problem_id": "pola-gambar-berulang-p01",
    });
    let r = app.post("/api/attempts", sub_body.clone()).await;
    assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);
    assert_eq!(r.body["outcome"], "success");
    assert_eq!(r.body["review"]["box"], 3);
    assert_eq!(
        r.body["review"]["due_on"],
        day_str(today + Duration::days(7))
    );
    assert_eq!(r.body["graduated"], false);
    let recorded_pid: String = sqlx::query_scalar(
        "SELECT problem_id FROM attempts WHERE profile_id = $1 ORDER BY id DESC LIMIT 1",
    )
    .bind(profile_id)
    .fetch_one(&app.pool)
    .await
    .unwrap();
    assert_eq!(recorded_pid, "pola-gambar-berulang-p03");
    assert_eq!(app.get("/api/me").await.body["due_reviews"], 0);

    // Retry idempotency: submitting the exact same payload again does not double-advance to Box 4.
    let r = app.post("/api/attempts", sub_body).await;
    assert_eq!(r.status, StatusCode::CREATED);
    assert_eq!(r.body["review"]["box"], 3);
    assert_eq!(
        r.body["review"]["due_on"],
        day_str(today + Duration::days(7))
    );

    // 4. Box 3 due today -> exact problem p01, no substitution.
    set_due_today(&app, "pola-gambar-berulang-p01").await;
    let d = app.get("/api/daily").await.body;
    assert_eq!(d["problems"][0]["id"], "pola-gambar-berulang-p01");
    assert_eq!(d["problems"][0]["box"], 3);
    assert_eq!(d["problems"][0]["review_problem_id"], Value::Null);

    // 5. Pass p01 on Box 3 -> Box 4. When due, substitute a different unattempted sibling (p04).
    let r = app
        .attempt("pola-gambar-berulang-p01", "daily", "correct", true)
        .await;
    assert_eq!(r.body["review"]["box"], 4);
    set_due_today(&app, "pola-gambar-berulang-p01").await;
    let d = app.get("/api/daily").await.body;
    assert_eq!(d["problems"][0]["id"], "pola-gambar-berulang-p04");
    assert_eq!(d["problems"][0]["box"], 4);
    assert_eq!(
        d["problems"][0]["review_problem_id"],
        "pola-gambar-berulang-p01"
    );

    // 6. Pass p04 with review_problem_id = p01 -> graduates p01.
    let r = app
        .post(
            "/api/attempts",
            json!({
                "problem_id": "pola-gambar-berulang-p04",
                "source": "daily",
                "result": "correct",
                "first_try": true,
                "review_problem_id": "pola-gambar-berulang-p01",
            }),
        )
        .await;
    assert_eq!(r.status, StatusCode::CREATED);
    assert_eq!(r.body["graduated"], true);
    assert_eq!(r.body["review"], Value::Null);
    let left: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM review_items WHERE profile_id = $1 AND problem_id = $2",
    )
    .bind(profile_id)
    .bind("pola-gambar-berulang-p01")
    .fetch_one(&app.pool)
    .await
    .unwrap();
    assert_eq!(left, 0);

    // 7. Failure on substituted sibling resets original to Box 1 without creating a sibling review item.
    app.attempt("pola-gambar-tumbuh-p01", "practice", "incorrect", true)
        .await;
    sqlx::query(
        "UPDATE review_items SET box = 2, due_on = $1 WHERE profile_id = $2 AND problem_id = $3",
    )
    .bind(today)
    .bind(profile_id)
    .bind("pola-gambar-tumbuh-p01")
    .execute(&app.pool)
    .await
    .unwrap();
    let d = app.get("/api/daily").await.body;
    let tumbuh = d["problems"]
        .as_array()
        .unwrap()
        .iter()
        .find(|p| p["review_problem_id"] == "pola-gambar-tumbuh-p01")
        .expect("tumbuh-p01 should be substituted");
    assert_eq!(tumbuh["id"], "pola-gambar-tumbuh-p02");
    let r = app
        .post(
            "/api/attempts",
            json!({
                "problem_id": "pola-gambar-tumbuh-p02",
                "source": "daily",
                "result": "incorrect",
                "first_try": true,
                "review_problem_id": "pola-gambar-tumbuh-p01",
            }),
        )
        .await;
    assert_eq!(r.status, StatusCode::CREATED);
    assert_eq!(r.body["review"]["box"], 1);
    assert_eq!(
        r.body["review"]["due_on"],
        day_str(today + Duration::days(1))
    );
    let tumbuh_orig_box: i32 = sqlx::query_scalar(
        "SELECT box FROM review_items WHERE profile_id = $1 AND problem_id = $2",
    )
    .bind(profile_id)
    .bind("pola-gambar-tumbuh-p01")
    .fetch_one(&app.pool)
    .await
    .unwrap();
    assert_eq!(tumbuh_orig_box, 1);
    let tumbuh_sub_rows: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM review_items WHERE profile_id = $1 AND problem_id = $2",
    )
    .bind(profile_id)
    .bind("pola-gambar-tumbuh-p02")
    .fetch_one(&app.pool)
    .await
    .unwrap();
    assert_eq!(tumbuh_sub_rows, 0);

    // 8. Single-skill lesson substitutes adjacent-difficulty sibling, and falls back when all siblings are in review_items.
    app.attempt("luas-persegi-panjang-p01", "practice", "incorrect", true)
        .await;
    sqlx::query(
        "UPDATE review_items SET box = 2, due_on = $1 WHERE profile_id = $2 AND problem_id = $3",
    )
    .bind(today)
    .bind(profile_id)
    .bind("luas-persegi-panjang-p01")
    .execute(&app.pool)
    .await
    .unwrap();
    let d = app.get("/api/daily").await.body;
    let l = d["problems"]
        .as_array()
        .unwrap()
        .iter()
        .find(|p| p["review_problem_id"] == "luas-persegi-panjang-p01")
        .expect("luas-persegi-panjang-p01 should substitute p02");
    assert_eq!(l["id"], "luas-persegi-panjang-p02");
    app.attempt("luas-persegi-panjang-p02", "practice", "incorrect", true)
        .await;
    let d = app.get("/api/daily").await.body;
    let l = d["problems"]
        .as_array()
        .unwrap()
        .iter()
        .find(|p| p["id"] == "luas-persegi-panjang-p01")
        .expect("luas-persegi-panjang-p01 should fall back to itself");
    assert_eq!(l["box"], 2);
    assert_eq!(l["review_problem_id"], Value::Null);

    // 8b. Untagged multi-skill lesson falls back to original problem (never substitutes across mixed skills).
    app.attempt("membilang-sampai-20-p01", "practice", "incorrect", true)
        .await;
    sqlx::query(
        "UPDATE review_items SET box = 2, due_on = $1 WHERE profile_id = $2 AND problem_id = $3",
    )
    .bind(today)
    .bind(profile_id)
    .bind("membilang-sampai-20-p01")
    .execute(&app.pool)
    .await
    .unwrap();
    let d = app.get("/api/daily").await.body;
    let m = d["problems"]
        .as_array()
        .unwrap()
        .iter()
        .find(|p| p["id"] == "membilang-sampai-20-p01")
        .expect("untagged multi-skill membilang-sampai-20-p01 should fall back to itself");
    assert_eq!(m["box"], 2);
    assert_eq!(m["review_problem_id"], Value::Null);

    // 9. Challenge review at Box 2 is never substituted.
    app.attempt("tantangan-pola-l1-01", "challenge", "incorrect", true)
        .await;
    sqlx::query(
        "UPDATE review_items SET box = 2, due_on = $1 WHERE profile_id = $2 AND problem_id = $3",
    )
    .bind(today)
    .bind(profile_id)
    .bind("tantangan-pola-l1-01")
    .execute(&app.pool)
    .await
    .unwrap();
    let d = app.get("/api/daily").await.body;
    let ch = d["problems"]
        .as_array()
        .unwrap()
        .iter()
        .find(|p| p["id"] == "tantangan-pola-l1-01")
        .expect("challenge review should keep original id");
    assert_eq!(ch["box"], 2);
    assert_eq!(ch["review_problem_id"], Value::Null);

    // 10. Validation rejects bad review_problem_id payloads.
    for (label, payload) in [
        (
            "non-daily source",
            json!({
                "problem_id": "pola-gambar-berulang-p03",
                "source": "practice",
                "result": "correct",
                "first_try": true,
                "review_problem_id": "pola-gambar-berulang-p01",
            }),
        ),
        (
            "unknown review_problem_id",
            json!({
                "problem_id": "pola-gambar-berulang-p03",
                "source": "daily",
                "result": "correct",
                "first_try": true,
                "review_problem_id": "does-not-exist",
            }),
        ),
        (
            "unrelated problem",
            json!({
                "problem_id": "pola-gambar-berulang-p01",
                "source": "daily",
                "result": "correct",
                "first_try": true,
                "review_problem_id": "pola-gambar-tumbuh-p01",
            }),
        ),
        (
            "difficulty gap > 1",
            json!({
                "problem_id": "pola-gambar-tumbuh-p04",
                "source": "daily",
                "result": "correct",
                "first_try": true,
                "review_problem_id": "pola-gambar-tumbuh-p01",
            }),
        ),
        (
            "untagged multi-skill lesson",
            json!({
                "problem_id": "membilang-sampai-20-p02",
                "source": "daily",
                "result": "correct",
                "first_try": true,
                "review_problem_id": "membilang-sampai-20-p01",
            }),
        ),
    ] {
        let r = app.post("/api/attempts", payload).await;
        assert_eq!(r.status, StatusCode::BAD_REQUEST, "{label}: {:?}", r.body);
    }

    // 11. Least-recent attempted sibling selection when all siblings are attempted.
    for pid in [
        "pola-gambar-berulang-p02",
        "pola-gambar-berulang-p05",
        "pola-gambar-berulang-p06",
    ] {
        app.attempt(pid, "practice", "correct", true).await;
    }
    sqlx::query(
        "UPDATE attempts SET created_at = now() - interval '5 days'
         WHERE profile_id = $1 AND problem_id = $2",
    )
    .bind(profile_id)
    .bind("pola-gambar-berulang-p05")
    .execute(&app.pool)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO review_items (profile_id, problem_id, lesson_id, box, due_on)
         VALUES ($1, 'pola-gambar-berulang-p01', 'pola-gambar-berulang', 2, $2)",
    )
    .bind(profile_id)
    .bind(today)
    .execute(&app.pool)
    .await
    .unwrap();
    let d = app.get("/api/daily").await.body;
    let picked = d["problems"]
        .as_array()
        .unwrap()
        .iter()
        .find(|p| p["review_problem_id"] == "pola-gambar-berulang-p01")
        .expect("oldest attempted sibling should be picked");
    assert_eq!(picked["id"], "pola-gambar-berulang-p05");

    app.cleanup().await;
}
