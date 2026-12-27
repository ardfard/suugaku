mod common;

use serde_json::{Value, json};
use std::collections::BTreeMap;
use suugaku::content::{Content, ContentSource, dir_has_content};

fn fixture_files() -> BTreeMap<String, Vec<u8>> {
    ContentSource::Dir(common::fixture_dir())
        .read_files()
        .unwrap()
}

fn edit(files: &mut BTreeMap<String, Vec<u8>>, name: &str, f: impl FnOnce(&mut Value)) {
    let mut v: Value = serde_json::from_slice(&files[name]).unwrap();
    f(&mut v);
    files.insert(name.to_string(), serde_json::to_vec(&v).unwrap());
}

fn errors_of(files: &BTreeMap<String, Vec<u8>>) -> Vec<String> {
    match Content::from_files(files) {
        Ok(_) => panic!("expected validation errors"),
        Err(e) => e.0,
    }
}

fn assert_has(errors: &[String], needle: &str) {
    assert!(
        errors.iter().any(|e| e.contains(needle)),
        "expected an error containing {needle:?}, got:\n{}",
        errors.join("\n")
    );
}

#[test]
fn fixture_content_is_valid() {
    let content = ContentSource::Dir(common::fixture_dir()).load().unwrap();
    assert_eq!(content.units.len(), 3);
    assert_eq!(content.lessons.len(), 4);
    assert_eq!(content.challenges.len(), 1);
    assert_eq!(content.simulasi.len(), 1);
    let sim = &content.simulasi["simulasi-l1-dasar"];
    assert_eq!(sim.problem_count(), 4);
    assert_eq!(sim.max_points(), 15);
    assert!(content.problems.contains_key("pola-gambar-berulang-c01"));
    assert!(content.problems.contains_key("tantangan-pola-l1-02"));
    assert!(content.warnings.is_empty(), "{:?}", content.warnings);

    // simulasi/ directory is optional: removing all simulasi files still loads cleanly.
    let mut no_sim = fixture_files();
    no_sim.retain(|k, _| !k.starts_with("simulasi/"));
    let content_no_sim = Content::from_files(&no_sim).unwrap();
    assert!(content_no_sim.simulasi.is_empty());
}

/// Validates the real `content/` directory (the one embedded into the binary)
/// whenever it exists and has a curriculum.json.
#[test]
fn real_content_dir_is_valid() {
    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("content");
    if !dir_has_content(&dir) {
        eprintln!("skipping: {} has no curriculum.json yet", dir.display());
        return;
    }
    let content = ContentSource::Dir(dir)
        .load()
        .unwrap_or_else(|e| panic!("{e}"));
    for w in &content.warnings {
        eprintln!("content warning: {w}");
    }
    assert!(!content.units.is_empty());
}

#[test]
fn missing_curriculum_is_reported() {
    let errors = errors_of(&BTreeMap::new());
    assert_has(&errors, "curriculum.json: file not found");
}

#[test]
fn schema_errors_have_file_and_path() {
    let mut files = fixture_files();
    edit(&mut files, "lessons/pola-gambar-berulang.json", |v| {
        v["practice"][1]["answer"]["valu"] = json!(3);
    });
    let errors = errors_of(&files);
    assert_has(
        &errors,
        "lessons/pola-gambar-berulang.json: practice[1].answer",
    );
    assert_has(&errors, "unknown field `valu`");

    let mut files = fixture_files();
    edit(&mut files, "lessons/pola-gambar-tumbuh.json", |v| {
        v["practice"][0]["visual"]["kind"] = json!("hexagon");
    });
    assert_has(&errors_of(&files), "unknown variant `hexagon`");
}

#[test]
fn smp_sma_content_is_rejected() {
    // SD only: levels 1..=6, no `proof` answers, SD competitions only.
    let mut files = fixture_files();
    edit(&mut files, "units/geometri-l4-luas.json", |v| {
        v["id"] = json!("geometri-l7-luas");
        v["level"] = json!(7);
        v["competitions"] = json!(["osn-smp"]);
    });
    edit(&mut files, "curriculum.json", |v| {
        v["units"][2] = json!("geometri-l7-luas");
    });
    files.insert(
        "units/geometri-l7-luas.json".into(),
        files["units/geometri-l4-luas.json"].clone(),
    );
    files.remove("units/geometri-l4-luas.json");
    edit(&mut files, "lessons/luas-persegi-panjang.json", |v| {
        v["unit"] = json!("geometri-l7-luas");
    });
    let errors = errors_of(&files);
    assert_has(&errors, "units/geometri-l7-luas.json: level: must be 1..=6");
    assert_has(&errors, "unknown competition `osn-smp`");

    let mut files = fixture_files();
    edit(&mut files, "lessons/luas-persegi-panjang.json", |v| {
        v["practice"][1]["answer"] = json!({ "type": "proof", "solution": ["x"], "rubric": [] });
    });
    assert_has(&errors_of(&files), "unknown variant `proof`");
}

#[test]
fn semantic_errors_are_collected() {
    let mut files = fixture_files();
    edit(&mut files, "curriculum.json", |v| {
        v["domains"][0]["color"] = json!("blue");
    });
    edit(&mut files, "lessons/pola-gambar-berulang.json", |v| {
        v["practice"][0]["answer"]["correct"] = json!(9);
        v["practice"][1]["hints"] = json!([]);
        v["practice"][2]["explanation"] = Value::Null;
        v["practice"][3]["difficulty"] = json!(4);
        v["practice"][4]["prompt"] = json!("Harga $5 saja");
        v["practice"][5]["id"] = json!("pola-gambar-tumbuh-p01");
    });
    edit(&mut files, "lessons/luas-persegi-panjang.json", |v| {
        v["steps"][0]["visual"]["svg"] =
            json!("<svg viewBox=\"0 0 1 1\"><script>alert(1)</script></svg>");
        v["practice"][0]["answer"]["denominator"] = json!(0);
    });
    edit(&mut files, "lessons/membilang-sampai-20.json", |v| {
        v["steps"][0]["visual"]["total"] = json!(15);
    });
    edit(&mut files, "units/bilangan-l1-membilang.json", |v| {
        v["competitions"] = json!(["olimpiade-antah"]);
    });
    let errors = errors_of(&files);
    assert_has(
        &errors,
        "curriculum.json: domains[0].color: `blue` is not one of",
    );
    assert_has(&errors, "practice[0].answer.correct: index 9 out of range");
    assert_has(&errors, "practice[1].hints: at least 1 hint");
    assert_has(&errors, "practice[2].explanation: explanation is required");
    assert_has(&errors, "practice[3].difficulty: must be 1, 2 or 3");
    assert_has(&errors, "practice[4].prompt: unbalanced KaTeX");
    assert_has(&errors, "duplicate problem id `pola-gambar-tumbuh-p01`");
    assert_has(&errors, "steps[0].visual.svg: must not contain <script>");
    assert_has(&errors, "practice[0].answer.denominator: must not be 0");
    assert_has(&errors, "steps[0].visual.total: must be 10 or 20");
    assert_has(&errors, "unknown competition `olimpiade-antah`");
}

#[test]
fn reference_errors_are_reported() {
    // Unit lists a lesson without a file; lesson file not listed anywhere.
    let mut files = fixture_files();
    edit(&mut files, "units/pola-l1-pola-gambar.json", |v| {
        v["lessons"] = json!(["pola-gambar-berulang", "pola-hilang"]);
    });
    let errors = errors_of(&files);
    assert_has(
        &errors,
        "lesson `pola-hilang` has no file lessons/pola-hilang.json",
    );
    assert_has(
        &errors,
        "lessons/pola-gambar-tumbuh.json: lesson is not listed by any unit",
    );

    // Unit id convention, unknown domain, unlisted unit file.
    let mut files = fixture_files();
    edit(&mut files, "units/geometri-l4-luas.json", |v| {
        v["level"] = json!(5);
    });
    files.insert(
        "units/extra-unit.json".into(),
        br#"{"id":"extra-unit","domain":"x","level":1,"title":"t","description":"d","lessons":[]}"#
            .to_vec(),
    );
    files.insert("stray.json".into(), b"{}".to_vec());
    let errors = errors_of(&files);
    assert_has(&errors, "must follow `<domain>-l<level>-<slug>`");
    assert_has(&errors, "units/extra-unit.json: unit file is not listed");
    assert_has(&errors, "stray.json: unexpected JSON file");

    // Lesson's `unit` must match the unit that lists it; challenge needs points.
    let mut files = fixture_files();
    edit(&mut files, "lessons/membilang-sampai-20.json", |v| {
        v["unit"] = json!("pola-l1-pola-gambar");
    });
    edit(&mut files, "challenges/tantangan-pola-l1.json", |v| {
        v["problems"][0].as_object_mut().unwrap().remove("points");
        v["problems"][1]["extra"] = json!(true);
    });
    let errors = errors_of(&files);
    assert_has(
        &errors,
        "lessons/membilang-sampai-20.json: unit: is `pola-l1-pola-gambar`",
    );
    assert_has(&errors, "problems[0].points: missing field `points`");
    assert_has(&errors, "problems[1].extra: unknown field `extra`");
}

#[test]
fn discussion_prompt_validation() {
    // Fixture L1 lesson carries a valid discussion_prompt, L4 lesson omits it.
    let content = ContentSource::Dir(common::fixture_dir()).load().unwrap();
    assert!(
        content.lessons["pola-gambar-berulang"]
            .discussion_prompt
            .is_some()
    );
    assert!(
        content.lessons["luas-persegi-panjang"]
            .discussion_prompt
            .is_none()
    );

    // Blank, unbalanced KaTeX, and overly long discussion_prompt are rejected.
    let mut files = fixture_files();
    edit(&mut files, "lessons/pola-gambar-berulang.json", |v| {
        v["discussion_prompt"] = json!("   ");
    });
    edit(&mut files, "lessons/pola-gambar-tumbuh.json", |v| {
        v["discussion_prompt"] = json!("Tanya kenapa $x = 4.");
    });
    edit(&mut files, "lessons/membilang-sampai-20.json", |v| {
        v["discussion_prompt"] =
            json!("a".repeat(suugaku::content::MAX_DISCUSSION_PROMPT_CHARS + 1));
    });
    let errors = errors_of(&files);
    assert_has(
        &errors,
        "lessons/pola-gambar-berulang.json: discussion_prompt: must not be empty",
    );
    assert_has(
        &errors,
        "lessons/pola-gambar-tumbuh.json: discussion_prompt: unbalanced KaTeX",
    );
    assert_has(
        &errors,
        "lessons/membilang-sampai-20.json: discussion_prompt: must be at most",
    );
}

#[test]
fn simulasi_validation() {
    // Unknown problem_id, duplicate problem_id, invalid points, invalid levels, invalid time_limit.
    let mut files = fixture_files();
    edit(&mut files, "simulasi/simulasi-l1-dasar.json", |v| {
        v["levels"] = json!([2, 1, 7]);
        v["time_limit_minutes"] = json!(0);
        v["sections"][0]["points"] = json!(0);
        v["sections"][0]["problem_ids"] = json!(["membilang-sampai-20-p01", "soal-tidak-ada"]);
        v["sections"][1]["problem_ids"] = json!(["membilang-sampai-20-p01"]);
        v["sections"][2]["problem_ids"] = json!([]);
    });
    let errors = errors_of(&files);
    assert_has(
        &errors,
        "simulasi/simulasi-l1-dasar.json: levels[2]: must be 1..=6",
    );
    assert_has(
        &errors,
        "simulasi/simulasi-l1-dasar.json: levels: must be sorted and unique",
    );
    assert_has(
        &errors,
        "simulasi/simulasi-l1-dasar.json: time_limit_minutes: must be null or a positive",
    );
    assert_has(
        &errors,
        "simulasi/simulasi-l1-dasar.json: sections[0].points: must be a positive integer",
    );
    assert_has(
        &errors,
        "simulasi/simulasi-l1-dasar.json: sections[0].problem_ids[1]: unknown problem id `soal-tidak-ada`",
    );
    assert_has(
        &errors,
        "simulasi/simulasi-l1-dasar.json: sections[1].problem_ids[0]: duplicate problem id `membilang-sampai-20-p01`",
    );
    assert_has(
        &errors,
        "simulasi/simulasi-l1-dasar.json: sections[2].problem_ids: must list at least one problem id",
    );

    // Colliding id with an existing challenge is rejected (both share challenge_progress in v1).
    let mut files = fixture_files();
    let colliding = json!({
        "id": "tantangan-pola-l1",
        "title": "Simulasi Bentrok",
        "description": "ID bentrok dengan tantangan unit.",
        "levels": [1],
        "time_limit_minutes": null,
        "sections": [
            {
                "title": "Bagian 3 Poin",
                "points": 3,
                "problem_ids": ["pola-gambar-berulang-p01"]
            }
        ]
    });
    files.insert(
        "simulasi/tantangan-pola-l1.json".into(),
        serde_json::to_vec(&colliding).unwrap(),
    );
    let errors = errors_of(&files);
    assert_has(
        &errors,
        "simulasi/tantangan-pola-l1.json: id: simulasi id `tantangan-pola-l1` collides with challenge",
    );

    // Empty sections, empty levels, id mismatch with filename.
    let mut files = fixture_files();
    edit(&mut files, "simulasi/simulasi-l1-dasar.json", |v| {
        v["id"] = json!("id-berbeda");
        v["levels"] = json!([]);
        v["sections"] = json!([]);
    });
    let errors = errors_of(&files);
    assert_has(&errors, "does not match file name `simulasi-l1-dasar`");
    assert_has(&errors, "levels: must list at least one level");
    assert_has(&errors, "sections: a simulasi needs at least one section");
}

#[test]
fn problem_skill_validation() {
    let mut files = fixture_files();
    edit(&mut files, "lessons/membilang-sampai-20.json", |v| {
        v["practice"][0]["skill"] = json!("membilang");
        v["practice"][1]["skill"] = json!("nilai-tempat");
    });
    assert!(Content::from_files(&files).is_ok());

    let mut files = fixture_files();
    edit(&mut files, "lessons/membilang-sampai-20.json", |v| {
        v["practice"][0]["skill"] = json!("Bad Skill");
        v["practice"][1]["skill"] = json!("tidak-ada");
    });
    let errors = errors_of(&files);
    assert_has(&errors, "practice[0].skill");
    assert_has(
        &errors,
        "practice[1].skill: skill `tidak-ada` is not listed in lesson skills",
    );
}
