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
            json!({ "name": "Siti", "avatar": "🐱", "grade": 13 }),
        )
        .await;
    assert_eq!(r.status, StatusCode::BAD_REQUEST);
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
    assert_eq!(r.status, StatusCode::OK);
    assert_eq!(r.body["grade"], 7);
    assert_eq!(r.body["name"], "Siti");
    assert_eq!(app.get("/api/me").await.body["stage"], "smp");
    let r = app
        .patch("/api/profiles/not-a-uuid", json!({ "grade": 7 }))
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
            Some(json!({ "grade": 12 })),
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

    // Proof self-grading: self_none → box 1; self_full when due → advances.
    let proof = "teorema-pythagoras-p02";
    let r = app.attempt(proof, "practice", "self_none", true).await;
    assert_eq!(r.body["review"]["box"], 1);
    set_due_today(&app, proof).await;
    let r = app.attempt(proof, "daily", "self_full", true).await;
    assert_eq!(r.body["review"]["box"], 2);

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
        .find(|u| u["id"] == "geometri-l7-pythagoras")
        .unwrap();
    assert_eq!(geo["stage"], "smp");
    assert_eq!(geo["mastery"], 0.0);

    let lesson = app.get("/api/lessons/pola-gambar-berulang").await.body;
    assert_eq!(lesson["level"], 1);
    assert_eq!(lesson["stage"], "sd-awal");
    assert_eq!(lesson["stars"], 3);
    assert_eq!(lesson["steps"][2]["type"], "check");
    assert_eq!(lesson["practice"][0]["answer"]["correct"], 1);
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

    // SMA profiles get 5.
    app.login_new_profile("Andi", 10).await;
    for p in [
        "pola-gambar-berulang-p01",
        "pola-gambar-berulang-p02",
        "pola-gambar-berulang-p03",
        "pola-gambar-berulang-p04",
        "pola-gambar-berulang-p05",
        "pola-gambar-berulang-p06",
    ] {
        app.attempt(p, "practice", "incorrect", true).await;
    }
    sqlx::query("UPDATE review_items SET due_on = $1")
        .bind(app.today())
        .execute(&app.pool)
        .await
        .unwrap();
    let d = app.get("/api/daily").await.body;
    assert_eq!(d["size"], 5);
    assert_eq!(d["problems"].as_array().unwrap().len(), 5);
    assert_eq!(d["review_count"], 5);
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
            ("geometri".to_string(), 7)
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
    assert_eq!(geo["stage"], "smp");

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
