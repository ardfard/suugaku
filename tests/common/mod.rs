//! Shared harness: each test gets its own Postgres schema in TEST_DATABASE_URL
//! (so tests run in parallel safely) and a real HTTP server on an ephemeral port.
#![allow(dead_code)]

use reqwest::{Client, Method, StatusCode};
use serde_json::Value;
use sqlx::{
    Executor, PgPool,
    postgres::{PgConnectOptions, PgPoolOptions},
};
use std::str::FromStr;
use suugaku::{AppState, Config, build_app, content::ContentSource};

pub const DEFAULT_TEST_DATABASE_URL: &str = "postgres://ardfard@127.0.0.1:5432/suugaku_test";

pub fn test_database_url() -> String {
    std::env::var("TEST_DATABASE_URL").unwrap_or_else(|_| DEFAULT_TEST_DATABASE_URL.to_string())
}

pub fn fixture_dir() -> std::path::PathBuf {
    std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/content")
}

pub struct TestApp {
    pub base: String,
    pub client: Client,
    pub pool: PgPool,
    pub state: AppState,
    schema: String,
}

pub struct Resp {
    pub status: StatusCode,
    pub body: Value,
    pub headers: reqwest::header::HeaderMap,
}

impl TestApp {
    pub async fn spawn() -> TestApp {
        let url = test_database_url();
        let now = chrono::Utc::now().timestamp();
        let schema = format!(
            "t_{}_{}",
            now,
            &uuid::Uuid::new_v4().simple().to_string()[..8]
        );

        let admin = PgPoolOptions::new()
            .max_connections(1)
            .connect(&url)
            .await
            .expect("connect to TEST_DATABASE_URL");
        // Drop schemas left behind by crashed runs (older than one hour).
        let stale: Vec<String> = sqlx::query_scalar(
            "SELECT nspname::text FROM pg_namespace WHERE nspname ~ '^t_[0-9]+_[0-9a-f]+$'",
        )
        .fetch_all(&admin)
        .await
        .unwrap();
        for s in stale {
            let ts: i64 = s
                .split('_')
                .nth(1)
                .and_then(|t| t.parse().ok())
                .unwrap_or(now);
            if now - ts > 3600 {
                let _ = admin
                    .execute(format!("DROP SCHEMA IF EXISTS {s} CASCADE").as_str())
                    .await;
            }
        }
        admin
            .execute(format!("CREATE SCHEMA {schema}").as_str())
            .await
            .expect("create test schema");
        admin.close().await;

        let opts = PgConnectOptions::from_str(&url)
            .unwrap()
            .options([("search_path", schema.as_str())]);
        let pool = PgPoolOptions::new()
            .max_connections(4)
            .connect_with(opts)
            .await
            .expect("connect test pool");

        let content = ContentSource::Dir(fixture_dir())
            .load()
            .expect("fixture content is valid");
        let state = AppState::new(pool.clone(), content, Config::default())
            .await
            .expect("build state");
        let app = build_app(state.clone());
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(async move {
            axum::serve(listener, app).await.unwrap();
        });

        TestApp {
            base: format!("http://{addr}"),
            client: Self::new_client(),
            pool,
            state,
            schema,
        }
    }

    /// A fresh "browser" with its own cookie jar.
    pub fn new_client() -> Client {
        Client::builder().cookie_store(true).build().unwrap()
    }

    pub async fn req_with(
        &self,
        client: &Client,
        method: Method,
        path: &str,
        body: Option<Value>,
    ) -> Resp {
        let mut rb = client.request(method, format!("{}{}", self.base, path));
        if let Some(b) = body {
            rb = rb.json(&b);
        }
        let resp = rb.send().await.expect("request");
        let status = resp.status();
        let headers = resp.headers().clone();
        let text = resp.text().await.unwrap();
        let body = serde_json::from_str(&text).unwrap_or(Value::String(text));
        Resp {
            status,
            body,
            headers,
        }
    }

    pub async fn get(&self, path: &str) -> Resp {
        self.req_with(&self.client, Method::GET, path, None).await
    }

    pub async fn post(&self, path: &str, body: Value) -> Resp {
        self.req_with(&self.client, Method::POST, path, Some(body))
            .await
    }

    pub async fn patch(&self, path: &str, body: Value) -> Resp {
        self.req_with(&self.client, Method::PATCH, path, Some(body))
            .await
    }

    pub async fn delete(&self, path: &str) -> Resp {
        self.req_with(&self.client, Method::DELETE, path, None)
            .await
    }

    /// Create a profile and select it on the default client.
    pub async fn login_new_profile(&self, name: &str, grade: i32) -> String {
        let r = self
            .post(
                "/api/profiles",
                serde_json::json!({ "name": name, "avatar": "🦊", "grade": grade }),
            )
            .await;
        assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);
        let id = r.body["id"].as_str().unwrap().to_string();
        let s = self
            .post("/api/session", serde_json::json!({ "profile_id": id }))
            .await;
        assert_eq!(s.status, StatusCode::OK, "{:?}", s.body);
        id
    }

    pub async fn attempt(
        &self,
        problem_id: &str,
        source: &str,
        result: &str,
        first_try: bool,
    ) -> Resp {
        self.post(
            "/api/attempts",
            serde_json::json!({
                "problem_id": problem_id,
                "source": source,
                "result": result,
                "first_try": first_try,
                "hints_used": 0,
                "duration_ms": 1500
            }),
        )
        .await
    }

    pub fn today(&self) -> chrono::NaiveDate {
        self.state.today()
    }

    pub async fn cleanup(self) {
        self.pool.close().await;
        let admin = PgPoolOptions::new()
            .max_connections(1)
            .connect(&test_database_url())
            .await
            .unwrap();
        let _ = admin
            .execute(format!("DROP SCHEMA IF EXISTS {} CASCADE", self.schema).as_str())
            .await;
        admin.close().await;
    }
}
