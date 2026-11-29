mod common;

use common::{EMAIL, PASSWORD, TestApp};
use reqwest::{Client, Method, StatusCode};
use serde_json::{Value, json};
use suugaku::{Config, accounts, auth};

async fn insert_user(app: &TestApp, email: &str, password: &str) {
    let hash = auth::hash_secret(password).unwrap();
    accounts::create_user(&app.pool, email, &hash)
        .await
        .unwrap()
        .expect("email free");
}

async fn create_profile(app: &TestApp, client: &Client, name: &str) -> String {
    let r = app
        .req_with(
            client,
            Method::POST,
            "/api/profiles",
            Some(json!({ "name": name, "avatar": "🦊", "grade": 2 })),
        )
        .await;
    assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);
    r.body["id"].as_str().unwrap().to_string()
}

#[tokio::test]
async fn register_login_logout_me() {
    let app = TestApp::spawn_with(Config::default()).await;
    let c = TestApp::new_client();

    let r = app
        .req_with(&c, Method::GET, "/api/auth/config", None)
        .await;
    assert_eq!(r.body, json!({ "registration_open": true }));
    for path in [
        "/api/auth/me",
        "/api/profiles",
        "/api/me",
        "/api/parent/status",
    ] {
        let r = app.req_with(&c, Method::GET, path, None).await;
        assert_eq!(r.status, StatusCode::UNAUTHORIZED, "{path}");
        assert_eq!(r.body["code"], "unauthenticated", "{path}");
    }
    let r = app
        .req_with(&c, Method::POST, "/api/auth/logout", None)
        .await;
    assert_eq!(r.status, StatusCode::UNAUTHORIZED);

    // Validation (format rules: auth::tests). Each call counts against the
    // 10/min IP limit, so keep these few.
    let r = app.register(&c, "a b@c.de", PASSWORD).await;
    assert_eq!(r.status, StatusCode::BAD_REQUEST);
    assert_eq!(r.body["code"], "invalid_email");
    let r = app.register(&c, EMAIL, "1234567").await;
    assert_eq!(r.status, StatusCode::BAD_REQUEST);
    assert_eq!(r.body["code"], "weak_password");

    let r = app.register(&c, "  Keluarga@Example.COM ", PASSWORD).await;
    assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);
    assert_eq!(r.body["user"]["email"], EMAIL);
    let user_id = r.body["user"]["id"].as_str().unwrap().to_string();
    let set_cookie = r
        .headers
        .get_all("set-cookie")
        .iter()
        .map(|v| v.to_str().unwrap().to_string())
        .find(|v| v.starts_with("suugaku_session="))
        .expect("session cookie");
    assert!(set_cookie.contains("HttpOnly"));
    assert!(set_cookie.contains("SameSite=Lax"));
    assert!(set_cookie.contains("Max-Age=2592000"));
    // Only the hash is stored.
    let token = r.cookie("suugaku_session").unwrap();
    assert_eq!(token.len(), 64);
    let stored: Vec<u8> = sqlx::query_scalar("SELECT token_hash FROM sessions")
        .fetch_one(&app.pool)
        .await
        .unwrap();
    assert_eq!(stored, auth::hash_token(&token));

    let r = app.req_with(&c, Method::GET, "/api/auth/me", None).await;
    assert_eq!(r.status, StatusCode::OK);
    assert_eq!(
        r.body,
        json!({ "user": { "id": user_id, "email": EMAIL }, "registration_open": true })
    );
    // Authenticated but no profile yet → next gate.
    let r = app.req_with(&c, Method::GET, "/api/me", None).await;
    assert_eq!(r.body["code"], "no_profile");

    let r = app
        .req_with(&c, Method::POST, "/api/auth/logout", None)
        .await;
    assert_eq!(r.status, StatusCode::NO_CONTENT);
    let r = app.req_with(&c, Method::GET, "/api/auth/me", None).await;
    assert_eq!(r.body["code"], "unauthenticated");
    let n: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM sessions")
        .fetch_one(&app.pool)
        .await
        .unwrap();
    assert_eq!(n, 0, "logout deletes the session row");

    // Wrong password and unknown email look the same.
    let r = app.login(&c, EMAIL, "salah-salah-salah").await;
    assert_eq!(r.status, StatusCode::UNAUTHORIZED);
    assert_eq!(r.body["code"], "invalid_credentials");
    let r2 = app
        .login(&c, "siapa@example.com", "salah-salah-salah")
        .await;
    assert_eq!(r2.status, StatusCode::UNAUTHORIZED);
    assert_eq!(r2.body, r.body);
    let r = app.login(&c, "nope", "salah-salah-salah").await;
    assert_eq!(r.body["code"], "invalid_credentials");

    let r = app.login(&c, "KELUARGA@example.com", PASSWORD).await;
    assert_eq!(r.status, StatusCode::OK);
    assert_eq!(r.body["user"]["id"], user_id.as_str());
    assert_eq!(
        app.req_with(&c, Method::GET, "/api/auth/me", None)
            .await
            .status,
        StatusCode::OK
    );
    let last_login: Option<chrono::DateTime<chrono::Utc>> =
        sqlx::query_scalar("SELECT last_login_at FROM users")
            .fetch_one(&app.pool)
            .await
            .unwrap();
    assert!(last_login.is_some());
    app.cleanup().await;
}

#[tokio::test]
async fn duplicate_email() {
    let app = TestApp::spawn().await;
    let r = app
        .register(
            &TestApp::new_client(),
            " KELUARGA@example.com",
            "another-password",
        )
        .await;
    assert_eq!(r.status, StatusCode::CONFLICT);
    assert_eq!(r.body["code"], "email_taken");
    app.cleanup().await;
}

#[tokio::test]
async fn registration_closed() {
    let app = TestApp::spawn_with(Config {
        registration_open: false,
        ..Config::default()
    })
    .await;
    let c = TestApp::new_client();
    let r = app
        .req_with(&c, Method::GET, "/api/auth/config", None)
        .await;
    assert_eq!(r.body, json!({ "registration_open": false }));
    let r = app.register(&c, EMAIL, PASSWORD).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    assert_eq!(r.body["code"], "registration_closed");

    // Accounts made some other way (CLI, before closing) still log in.
    insert_user(&app, EMAIL, PASSWORD).await;
    assert_eq!(app.login(&c, EMAIL, PASSWORD).await.status, StatusCode::OK);
    let r = app.req_with(&c, Method::GET, "/api/auth/me", None).await;
    assert_eq!(r.body["registration_open"], false);
    app.cleanup().await;
}

#[tokio::test]
async fn accounts_are_isolated() {
    let app = TestApp::spawn().await;
    let a = &app.client;
    let a_kid = create_profile(&app, a, "Andi").await;
    app.req_with(
        a,
        Method::POST,
        "/api/session",
        Some(json!({ "profile_id": a_kid })),
    )
    .await;
    app.attempt("pola-gambar-tumbuh-p01", "practice", "correct", true)
        .await;
    let r = app
        .req_with(
            a,
            Method::POST,
            "/api/parent/pin",
            Some(json!({ "pin": "1234" })),
        )
        .await;
    assert_eq!(r.status, StatusCode::OK);
    let a_parent = r.cookie("suugaku_parent").unwrap();
    let a_profile = a_kid.clone();

    let b = TestApp::new_client();
    assert_eq!(
        app.register(&b, "tetangga@example.com", "password-tetangga")
            .await
            .status,
        StatusCode::CREATED
    );
    let r = app.req_with(&b, Method::GET, "/api/profiles", None).await;
    assert_eq!(r.body, json!([]));
    // Parent PIN is per account: B has none.
    let r = app
        .req_with(&b, Method::GET, "/api/parent/status", None)
        .await;
    assert_eq!(r.body, json!({ "pin_set": false, "unlocked": true }));

    let r = app
        .req_with(
            &b,
            Method::POST,
            "/api/session",
            Some(json!({ "profile_id": a_kid })),
        )
        .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    let r = app
        .req_with(
            &b,
            Method::GET,
            &format!("/api/parent/report/{a_kid}"),
            None,
        )
        .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    let r = app
        .req_with(
            &b,
            Method::PATCH,
            &format!("/api/profiles/{a_kid}"),
            Some(json!({ "name": "Diretas" })),
        )
        .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    let r = app
        .req_with(&b, Method::DELETE, &format!("/api/profiles/{a_kid}"), None)
        .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);

    // A's profile and parent cookies replayed with B's session do nothing.
    let b_session = app
        .login(
            &TestApp::new_client(),
            "tetangga@example.com",
            "password-tetangga",
        )
        .await
        .cookie("suugaku_session")
        .unwrap();
    let b_kid = create_profile(&app, &b, "Budi").await;
    let r = app
        .req_with(
            &b,
            Method::POST,
            "/api/parent/pin",
            Some(json!({ "pin": "9999" })),
        )
        .await;
    assert_eq!(r.status, StatusCode::OK);
    let replay = Client::new()
        .get(format!("{}/api/me", app.base))
        .header(
            "cookie",
            format!("suugaku_session={b_session}; suugaku_profile={a_profile}"),
        )
        .send()
        .await
        .unwrap();
    assert_eq!(replay.status(), StatusCode::UNAUTHORIZED);
    assert_eq!(replay.json::<Value>().await.unwrap()["code"], "no_profile");
    let replay = Client::new()
        .get(format!("{}/api/parent/report/{b_kid}", app.base))
        .header(
            "cookie",
            format!("suugaku_session={b_session}; suugaku_parent={a_parent}"),
        )
        .send()
        .await
        .unwrap();
    assert_eq!(replay.status(), StatusCode::FORBIDDEN, "A's parent cookie");

    // A still sees exactly its own data.
    let r = app.get("/api/profiles").await;
    assert_eq!(r.body.as_array().unwrap().len(), 1);
    assert_eq!(r.body[0]["name"], "Andi");
    let r = app.get(&format!("/api/parent/report/{a_kid}")).await;
    assert_eq!(r.status, StatusCode::OK);
    let r = app.get(&format!("/api/parent/report/{b_kid}")).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    assert_eq!(
        app.get("/api/me").await.body["profile"]["id"],
        a_kid.as_str()
    );
    app.cleanup().await;
}

#[tokio::test]
async fn password_change_revokes_other_sessions() {
    let app = TestApp::spawn().await;
    let other = app.logged_in_client().await;
    let new_pw = "kata-sandi-baru";

    let r = app
        .post(
            "/api/auth/password",
            json!({ "current_password": "salah-salah", "new_password": new_pw }),
        )
        .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    assert_eq!(r.body["code"], "invalid_credentials");
    let r = app
        .post(
            "/api/auth/password",
            json!({ "current_password": PASSWORD, "new_password": "pendek" }),
        )
        .await;
    assert_eq!(r.body["code"], "weak_password");
    let r = app
        .post(
            "/api/auth/password",
            json!({ "current_password": PASSWORD, "new_password": new_pw }),
        )
        .await;
    assert_eq!(r.status, StatusCode::NO_CONTENT);

    assert_eq!(app.get("/api/auth/me").await.status, StatusCode::OK);
    let r = app
        .req_with(&other, Method::GET, "/api/auth/me", None)
        .await;
    assert_eq!(r.body["code"], "unauthenticated");
    let c = TestApp::new_client();
    assert_eq!(
        app.login(&c, EMAIL, PASSWORD).await.status,
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(app.login(&c, EMAIL, new_pw).await.status, StatusCode::OK);

    // CLI reset path revokes every session.
    let uid = accounts::find_user_id(&app.pool, EMAIL)
        .await
        .unwrap()
        .unwrap();
    let hash = auth::hash_secret("dari-cli-123").unwrap();
    assert_eq!(
        accounts::set_password(&app.pool, uid, &hash, None)
            .await
            .unwrap(),
        2
    );
    assert_eq!(
        app.get("/api/auth/me").await.status,
        StatusCode::UNAUTHORIZED
    );
    app.cleanup().await;
}

#[tokio::test]
async fn first_account_claims_orphans() {
    let app = TestApp::spawn_with(Config::default()).await;
    // Rows from before accounts existed.
    let orphan: uuid::Uuid = sqlx::query_scalar(
        "INSERT INTO profiles (name, avatar, grade) VALUES ('Lama', '🐢', 3) RETURNING id",
    )
    .fetch_one(&app.pool)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO attempts (profile_id, problem_id, lesson_id, unit_id, source, result, first_try)
         VALUES ($1, 'pola-gambar-tumbuh-p01', 'pola-gambar-tumbuh', 'pola-l1-pola-gambar',
                 'practice', 'correct', true)",
    )
    .bind(orphan)
    .execute(&app.pool)
    .await
    .unwrap();
    sqlx::query("INSERT INTO settings (key, value) VALUES ('parent_pin_hash', $1)")
        .bind(auth::hash_pin("4321").unwrap())
        .execute(&app.pool)
        .await
        .unwrap();

    let first = app.client.clone();
    assert_eq!(
        app.register(&first, EMAIL, PASSWORD).await.status,
        StatusCode::CREATED
    );
    let r = app.get("/api/profiles").await;
    assert_eq!(r.body.as_array().unwrap().len(), 1);
    assert_eq!(r.body[0]["id"], orphan.to_string());
    // The legacy PIN moved to the account.
    let r = app.get("/api/parent/status").await;
    assert_eq!(r.body, json!({ "pin_set": true, "unlocked": false }));
    assert_eq!(
        app.post("/api/parent/unlock", json!({ "pin": "4321" }))
            .await
            .status,
        StatusCode::OK
    );
    let left: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM settings WHERE key = 'parent_pin_hash'")
            .fetch_one(&app.pool)
            .await
            .unwrap();
    assert_eq!(left, 0);
    // Progress came along.
    app.post("/api/session", json!({ "profile_id": orphan }))
        .await;
    let me = app.get("/api/me").await.body;
    assert_eq!(me["last_lesson"]["id"], "pola-gambar-tumbuh");

    // A later account claims nothing.
    let second = TestApp::new_client();
    app.register(&second, "kedua@example.com", PASSWORD).await;
    let r = app
        .req_with(&second, Method::GET, "/api/profiles", None)
        .await;
    assert_eq!(r.body, json!([]));
    let r = app
        .req_with(&second, Method::GET, "/api/parent/status", None)
        .await;
    assert_eq!(r.body["pin_set"], false);
    app.cleanup().await;
}

#[tokio::test]
async fn login_rate_limits() {
    let app = TestApp::spawn_with(Config::default()).await;
    insert_user(&app, EMAIL, PASSWORD).await;
    let c = TestApp::new_client();

    // 5 failures per email per 15 minutes; then even the right password waits.
    for _ in 0..5 {
        let r = app.login(&c, EMAIL, "salah-salah-salah").await;
        assert_eq!(r.body["code"], "invalid_credentials");
    }
    let r = app.login(&c, EMAIL, PASSWORD).await;
    assert_eq!(r.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(r.body["code"], "rate_limited");

    // 10 login/register attempts per minute per IP (6 used so far).
    for i in 0..4 {
        let r = app
            .login(&c, &format!("lain{i}@example.com"), "salah-salah-salah")
            .await;
        assert_eq!(r.status, StatusCode::UNAUTHORIZED, "attempt {i}");
    }
    let r = app.register(&c, "baru@example.com", PASSWORD).await;
    assert_eq!(r.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(r.body["code"], "rate_limited");
    app.cleanup().await;
}

#[tokio::test]
async fn session_expiry_slides() {
    let app = TestApp::spawn().await;
    // Recently used: no write, no new cookie.
    let r = app.get("/api/auth/me").await;
    assert!(r.cookie("suugaku_session").is_none());

    sqlx::query(
        "UPDATE sessions SET last_seen_at = now() - interval '2 hours',
                             expires_at = now() + interval '1 day'",
    )
    .execute(&app.pool)
    .await
    .unwrap();
    let r = app.get("/api/auth/me").await;
    assert_eq!(r.status, StatusCode::OK);
    assert!(r.cookie("suugaku_session").is_some(), "cookie refreshed");
    let extended: bool = sqlx::query_scalar(
        "SELECT expires_at > now() + interval '29 days' AND last_seen_at > now() - interval '1 minute'
         FROM sessions",
    )
    .fetch_one(&app.pool)
    .await
    .unwrap();
    assert!(extended);

    sqlx::query("UPDATE sessions SET expires_at = now() - interval '1 second'")
        .execute(&app.pool)
        .await
        .unwrap();
    assert_eq!(
        app.get("/api/auth/me").await.body["code"],
        "unauthenticated"
    );
    app.cleanup().await;
}

#[tokio::test]
async fn production_origin_check_and_headers() {
    let app = TestApp::spawn_with(Config {
        production: true,
        allowed_origins: vec!["https://suugaku.example".into()],
        ..Config::default()
    })
    .await;
    let c = TestApp::new_client();
    let body = json!({ "email": EMAIL, "password": PASSWORD });
    let send = |origin: Option<&'static str>| {
        let mut rb = c
            .post(format!("{}/api/auth/register", app.base))
            .json(&body);
        if let Some(o) = origin {
            rb = rb.header("origin", o);
        }
        rb.send()
    };
    let r = send(Some("https://evil.example")).await.unwrap();
    assert_eq!(r.status(), StatusCode::FORBIDDEN);
    assert_eq!(r.json::<Value>().await.unwrap()["code"], "bad_origin");
    let r = send(Some("https://suugaku.example")).await.unwrap();
    assert_eq!(r.status(), StatusCode::CREATED);
    // Non-browser clients (no Origin) and GETs are not affected.
    let r = c
        .get(format!("{}/api/auth/me", app.base))
        .header("origin", "https://evil.example")
        .send()
        .await
        .unwrap();
    assert_eq!(r.status(), StatusCode::OK);
    let r = c
        .post(format!("{}/api/auth/logout", app.base))
        .send()
        .await
        .unwrap();
    assert_eq!(r.status(), StatusCode::NO_CONTENT);

    // Bodies must be JSON.
    let r = c
        .post(format!("{}/api/auth/login", app.base))
        .header("content-type", "text/plain")
        .body(body.to_string())
        .send()
        .await
        .unwrap();
    assert_eq!(r.status(), StatusCode::UNSUPPORTED_MEDIA_TYPE);

    let r = app.get("/readyz").await;
    assert_eq!(r.status, StatusCode::OK);
    for (h, v) in [
        ("x-content-type-options", "nosniff"),
        ("referrer-policy", "strict-origin-when-cross-origin"),
        ("x-frame-options", "DENY"),
    ] {
        assert_eq!(r.headers[h], v);
    }
    let csp = r.headers["content-security-policy"].to_str().unwrap();
    assert!(csp.contains("default-src 'self'"));
    assert!(csp.contains("style-src 'self' 'unsafe-inline'"));
    app.cleanup().await;
}
