//! Content model (DESIGN.md §5), loading, and validation.
//!
//! Content lives as JSON under `content/` (embedded into the binary) or under a
//! directory given by `CONTENT_DIR`. Everything is validated up front: any error
//! aborts startup with a list of `file: path: message` lines.

use anyhow::{Context, Result, bail};
use rust_embed::RustEmbed;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::fmt;
use std::path::Path;

#[derive(RustEmbed)]
#[folder = "content/"]
#[allow_missing = true]
struct EmbeddedContent;

pub const DOMAIN_COLORS: &[&str] = &["coral", "amber", "lime", "teal", "sky", "violet", "pink"];
pub const MAX_DISCUSSION_PROMPT_CHARS: usize = 300;
pub const MAX_SIBLING_DIFFICULTY_GAP: i32 = 1;

pub const KNOWN_COMPETITIONS: &[&str] = &[
    "kangaroo-pre-ecolier",
    "kangaroo-ecolier",
    "kangaroo-benjamin",
    "kmnr",
    "sasmo",
    "hkimo",
    "seamo",
    "imso",
    "osn-sd",
];

/// Stage (tahap) derived from a level 1..=6.
pub fn stage_for_level(level: i32) -> &'static str {
    if level <= 3 { "sd-awal" } else { "sd-akhir" }
}

// ---------------------------------------------------------------------------
// Schema types
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Curriculum {
    pub domains: Vec<Domain>,
    pub units: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Domain {
    pub id: String,
    pub title: String,
    pub color: String,
    pub icon: String,
    pub description: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Unit {
    pub id: String,
    pub domain: String,
    pub level: i32,
    pub title: String,
    pub description: String,
    #[serde(default)]
    pub competitions: Vec<String>,
    pub lessons: Vec<String>,
    #[serde(default)]
    pub challenges: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Lesson {
    pub id: String,
    pub unit: String,
    pub title: String,
    pub summary: String,
    pub skills: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub discussion_prompt: Option<String>,
    pub steps: Vec<Step>,
    pub practice: Vec<Problem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case", deny_unknown_fields)]
pub enum Step {
    Explain {
        text: String,
        #[serde(default)]
        visual: Option<Visual>,
    },
    Example {
        problem: String,
        #[serde(default)]
        visual: Option<Visual>,
        solution: Vec<String>,
    },
    Check {
        problem: Problem,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Problem {
    pub id: String,
    pub prompt: String,
    #[serde(default)]
    pub visual: Option<Visual>,
    pub answer: Answer,
    pub hints: Vec<String>,
    #[serde(default)]
    pub explanation: Option<String>,
    pub difficulty: i32,
    #[serde(default)]
    pub source: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub skill: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case", deny_unknown_fields)]
pub enum Answer {
    Choice {
        options: Vec<String>,
        correct: usize,
    },
    ChoiceVisual {
        options: Vec<Visual>,
        correct: usize,
    },
    Number {
        value: f64,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        unit: Option<String>,
    },
    Fraction {
        numerator: i64,
        denominator: i64,
    },
    Text {
        accept: Vec<String>,
    },
}

impl Answer {
    pub fn type_name(&self) -> &'static str {
        match self {
            Answer::Choice { .. } => "choice",
            Answer::ChoiceVisual { .. } => "choice_visual",
            Answer::Number { .. } => "number",
            Answer::Fraction { .. } => "fraction",
            Answer::Text { .. } => "text",
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Tilt {
    Left,
    Right,
    Even,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Visual {
    EmojiRow {
        items: Vec<String>,
    },
    EmojiGrid {
        rows: Vec<Vec<String>>,
    },
    Dots {
        groups: Vec<i64>,
    },
    TenFrame {
        filled: i64,
        total: i64,
    },
    NumberLine {
        from: i64,
        to: i64,
        #[serde(default)]
        marks: Vec<i64>,
        #[serde(default)]
        jumps: Vec<[i64; 2]>,
    },
    BaseTen {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        hundreds: Option<i64>,
        tens: i64,
        ones: i64,
    },
    Balance {
        left: Vec<String>,
        right: Vec<String>,
        tilt: Tilt,
    },
    Clock {
        hour: i64,
        minute: i64,
    },
    Coins {
        items: Vec<i64>,
    },
    Table {
        header: Vec<String>,
        rows: Vec<Vec<String>>,
    },
    Svg {
        svg: String,
    },
}

#[derive(Debug, Clone, Serialize)]
pub struct Challenge {
    pub id: String,
    pub unit: String,
    pub level: i32,
    pub title: String,
    pub time_limit_minutes: Option<i32>,
    pub problems: Vec<ChallengeProblem>,
}

impl Challenge {
    pub fn max_score(&self) -> i32 {
        self.problems.iter().map(|p| p.points).sum()
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct ChallengeProblem {
    #[serde(flatten)]
    pub problem: Problem,
    pub points: i32,
}

/// On-disk challenge shape; problems are parsed separately because they carry
/// an extra `points` field next to the strict `Problem` fields.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct RawChallenge {
    id: String,
    unit: String,
    level: i32,
    title: String,
    #[serde(default)]
    time_limit_minutes: Option<i32>,
    problems: Vec<serde_json::Map<String, serde_json::Value>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Simulasi {
    pub id: String,
    pub title: String,
    pub description: String,
    pub levels: Vec<i32>,
    #[serde(default)]
    pub time_limit_minutes: Option<i32>,
    pub sections: Vec<SimulasiSection>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SimulasiSection {
    pub title: String,
    pub points: i32,
    pub problem_ids: Vec<String>,
}

impl Simulasi {
    pub fn problem_count(&self) -> usize {
        self.sections.iter().map(|s| s.problem_ids.len()).sum()
    }

    pub fn max_points(&self) -> i32 {
        self.sections.iter().fold(0i32, |acc, s| {
            acc.saturating_add(s.points.saturating_mul(s.problem_ids.len() as i32))
        })
    }

    pub fn stage(&self) -> &'static str {
        stage_for_level(self.levels.last().copied().unwrap_or(1))
    }
}

// ---------------------------------------------------------------------------
// Loaded content
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ProblemOrigin {
    Check,
    Practice,
    Challenge,
}

/// Index entry for a single problem anywhere in the content.
#[derive(Debug, Clone)]
pub struct ProblemEntry {
    pub problem: Problem,
    pub origin: ProblemOrigin,
    pub lesson_id: Option<String>,
    pub challenge_id: Option<String>,
    pub unit_id: String,
    pub domain: String,
    pub level: i32,
    /// Position within its lesson practice list / challenge (stable ordering).
    pub index: usize,
}

#[derive(Debug, Clone, Default)]
pub struct Content {
    pub domains: Vec<Domain>,
    /// Unit ids in curriculum order.
    pub unit_order: Vec<String>,
    pub units: HashMap<String, Unit>,
    pub lessons: HashMap<String, Lesson>,
    pub challenges: HashMap<String, Challenge>,
    /// Simulasi ids in deterministic order (sorted by level range, then id).
    pub simulasi_order: Vec<String>,
    pub simulasi: HashMap<String, Simulasi>,
    pub problems: HashMap<String, ProblemEntry>,
    pub warnings: Vec<String>,
}

impl Content {
    pub fn unit_for_lesson(&self, lesson_id: &str) -> Option<&Unit> {
        self.lessons
            .get(lesson_id)
            .and_then(|l| self.units.get(&l.unit))
    }

    pub fn ordered_units(&self) -> impl Iterator<Item = &Unit> {
        self.unit_order.iter().filter_map(|id| self.units.get(id))
    }

    pub fn ordered_simulasi(&self) -> impl Iterator<Item = &Simulasi> {
        self.simulasi_order
            .iter()
            .filter_map(|id| self.simulasi.get(id))
    }

    fn effective_skill<'a>(&'a self, entry: &'a ProblemEntry) -> Option<&'a str> {
        if let Some(s) = entry.problem.skill.as_deref() {
            return Some(s);
        }
        let lesson = self.lessons.get(entry.lesson_id.as_deref()?)?;
        if lesson.skills.len() == 1 {
            Some(lesson.skills[0].as_str())
        } else {
            None
        }
    }

    /// True if `candidate_pid` is a valid sibling review problem for `orig_pid`:
    /// a different `Practice` problem with the same effective skill and
    /// `|difficulty gap| <= MAX_SIBLING_DIFFICULTY_GAP`, either from the same lesson
    /// or from another lesson with the same level and domain.
    pub fn is_review_sibling(&self, orig_pid: &str, candidate_pid: &str) -> bool {
        if orig_pid == candidate_pid {
            return false;
        }
        let (Some(orig), Some(cand)) = (
            self.problems.get(orig_pid),
            self.problems.get(candidate_pid),
        ) else {
            return false;
        };
        if cand.origin != ProblemOrigin::Practice {
            return false;
        }
        let (Some(orig_lid), Some(cand_lid)) =
            (orig.lesson_id.as_deref(), cand.lesson_id.as_deref())
        else {
            return false;
        };
        if (cand.problem.difficulty - orig.problem.difficulty).abs() > MAX_SIBLING_DIFFICULTY_GAP {
            return false;
        }
        let (Some(orig_skill), Some(cand_skill)) =
            (self.effective_skill(orig), self.effective_skill(cand))
        else {
            return false;
        };
        if orig_skill != cand_skill {
            return false;
        }
        orig_lid == cand_lid || (cand.level == orig.level && cand.domain == orig.domain)
    }

    /// Eligible sibling `Practice` candidates for reviewing `orig_pid`, tagged with
    /// tier `0` (same lesson) or `1` (another started lesson with same level,
    /// domain, and matching effective skill).
    pub fn review_sibling_candidates<'a>(
        &'a self,
        orig_pid: &str,
        started_lessons: &HashSet<&str>,
    ) -> Vec<(&'a ProblemEntry, u8)> {
        let Some(orig) = self.problems.get(orig_pid) else {
            return Vec::new();
        };
        let Some(orig_lid) = orig.lesson_id.as_deref() else {
            return Vec::new();
        };
        let Some(orig_lesson) = self.lessons.get(orig_lid) else {
            return Vec::new();
        };
        let Some(orig_skill) = self.effective_skill(orig) else {
            return Vec::new();
        };

        let mut out = Vec::new();
        for p in &orig_lesson.practice {
            if self.is_review_sibling(orig_pid, &p.id)
                && let Some(entry) = self.problems.get(&p.id)
            {
                out.push((entry, 0));
            }
        }
        for u in self.ordered_units() {
            if u.level != orig.level || u.domain != orig.domain {
                continue;
            }
            for lid in &u.lessons {
                if lid == orig_lid || !started_lessons.contains(lid.as_str()) {
                    continue;
                }
                if !self
                    .lessons
                    .get(lid)
                    .is_some_and(|l| l.skills.iter().any(|s| s == orig_skill))
                {
                    continue;
                }
                if let Some(lesson) = self.lessons.get(lid) {
                    for p in &lesson.practice {
                        if self.is_review_sibling(orig_pid, &p.id)
                            && let Some(entry) = self.problems.get(&p.id)
                        {
                            out.push((entry, 1));
                        }
                    }
                }
            }
        }
        out
    }
}

/// All validation errors found in a content set.
#[derive(Debug, Clone)]
pub struct ContentErrors(pub Vec<String>);

impl fmt::Display for ContentErrors {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        writeln!(
            f,
            "content validation failed with {} error(s):",
            self.0.len()
        )?;
        for e in &self.0 {
            writeln!(f, "  - {}", e)?;
        }
        Ok(())
    }
}

impl std::error::Error for ContentErrors {}

/// Where content is loaded from.
#[derive(Debug, Clone)]
pub enum ContentSource {
    Embedded,
    Dir(std::path::PathBuf),
}

impl ContentSource {
    /// `CONTENT_DIR` env var if set and non-empty, otherwise embedded content.
    pub fn from_env() -> Self {
        match std::env::var("CONTENT_DIR") {
            Ok(dir) if !dir.trim().is_empty() => ContentSource::Dir(dir.into()),
            _ => ContentSource::Embedded,
        }
    }

    pub fn describe(&self) -> String {
        match self {
            ContentSource::Embedded => "embedded content/".to_string(),
            ContentSource::Dir(p) => format!("directory {}", p.display()),
        }
    }

    pub fn read_files(&self) -> Result<BTreeMap<String, Vec<u8>>> {
        match self {
            ContentSource::Embedded => Ok(EmbeddedContent::iter()
                .filter_map(|name| {
                    EmbeddedContent::get(&name).map(|f| (name.to_string(), f.data.into_owned()))
                })
                .collect()),
            ContentSource::Dir(dir) => read_dir_files(dir),
        }
    }

    pub fn load(&self) -> Result<Content> {
        let files = self.read_files()?;
        Content::from_files(&files).map_err(|e| anyhow::anyhow!("{} ({})", e, self.describe()))
    }
}

fn read_dir_files(root: &Path) -> Result<BTreeMap<String, Vec<u8>>> {
    if !root.is_dir() {
        bail!("content directory {} does not exist", root.display());
    }
    let mut out = BTreeMap::new();
    let mut stack = vec![root.to_path_buf()];
    while let Some(dir) = stack.pop() {
        for entry in std::fs::read_dir(&dir)
            .with_context(|| format!("failed to read directory {}", dir.display()))?
        {
            let path = entry?.path();
            if path.is_dir() {
                stack.push(path);
            } else {
                let rel = path
                    .strip_prefix(root)
                    .expect("walked path is under root")
                    .components()
                    .map(|c| c.as_os_str().to_string_lossy().into_owned())
                    .collect::<Vec<_>>()
                    .join("/");
                let bytes = std::fs::read(&path)
                    .with_context(|| format!("failed to read {}", path.display()))?;
                out.insert(rel, bytes);
            }
        }
    }
    Ok(out)
}

/// Returns true when a directory exists and contains a curriculum.json.
pub fn dir_has_content(dir: &Path) -> bool {
    dir.join("curriculum.json").is_file()
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

struct Ctx {
    errors: Vec<String>,
    warnings: Vec<String>,
}

impl Ctx {
    fn err(&mut self, file: &str, path: &str, msg: impl fmt::Display) {
        if path.is_empty() {
            self.errors.push(format!("{}: {}", file, msg));
        } else {
            self.errors.push(format!("{}: {}: {}", file, path, msg));
        }
    }

    fn warn(&mut self, file: &str, path: &str, msg: impl fmt::Display) {
        if path.is_empty() {
            self.warnings.push(format!("{}: {}", file, msg));
        } else {
            self.warnings.push(format!("{}: {}: {}", file, path, msg));
        }
    }
}

fn parse<T: serde::de::DeserializeOwned>(ctx: &mut Ctx, file: &str, bytes: &[u8]) -> Option<T> {
    let de = &mut serde_json::Deserializer::from_slice(bytes);
    match serde_path_to_error::deserialize::<_, T>(de) {
        Ok(v) => Some(v),
        Err(e) => {
            let path = e.path().to_string();
            let path = if path == "." { String::new() } else { path };
            ctx.err(file, &path, e.into_inner());
            None
        }
    }
}

fn parse_value<T: serde::de::DeserializeOwned>(
    ctx: &mut Ctx,
    file: &str,
    prefix: &str,
    value: serde_json::Value,
) -> Option<T> {
    match serde_path_to_error::deserialize::<_, T>(value) {
        Ok(v) => Some(v),
        Err(e) => {
            let sub = e.path().to_string();
            let path = if sub == "." {
                prefix.to_string()
            } else {
                format!("{}.{}", prefix, sub)
            };
            ctx.err(file, &path, e.into_inner());
            None
        }
    }
}

/// `a-z0-9` words joined by single hyphens.
pub fn is_slug(s: &str) -> bool {
    !s.is_empty()
        && !s.starts_with('-')
        && !s.ends_with('-')
        && !s.contains("--")
        && s.chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

fn check_slug(ctx: &mut Ctx, file: &str, path: &str, id: &str) {
    if !is_slug(id) {
        ctx.err(
            file,
            path,
            format!(
                "id `{}` must be lowercase a-z, 0-9 and single hyphens (e.g. `pola-gambar-berulang`)",
                id
            ),
        );
    }
}

fn check_text(ctx: &mut Ctx, file: &str, path: &str, text: &str) {
    if text.trim().is_empty() {
        ctx.err(file, path, "must not be empty");
        return;
    }
    // KaTeX delimiters must be balanced: count unescaped `$`.
    let mut count = 0usize;
    let mut prev_backslash = false;
    for c in text.chars() {
        if c == '$' && !prev_backslash {
            count += 1;
        }
        prev_backslash = c == '\\' && !prev_backslash;
    }
    if !count.is_multiple_of(2) {
        ctx.err(
            file,
            path,
            "unbalanced KaTeX `$` delimiters (escape a literal dollar as `\\$`)",
        );
    }
}

fn check_visual(ctx: &mut Ctx, file: &str, path: &str, v: &Visual) {
    match v {
        Visual::EmojiRow { items } => {
            if items.is_empty() {
                ctx.err(file, &format!("{path}.items"), "must not be empty");
            }
        }
        Visual::EmojiGrid { rows } => {
            if rows.is_empty() || rows.iter().any(|r| r.is_empty()) {
                ctx.err(
                    file,
                    &format!("{path}.rows"),
                    "must be a non-empty list of non-empty rows",
                );
            }
        }
        Visual::Dots { groups } => {
            if groups.is_empty() || groups.iter().any(|g| *g < 0) {
                ctx.err(
                    file,
                    &format!("{path}.groups"),
                    "must be a non-empty list of non-negative integers",
                );
            }
        }
        Visual::TenFrame { filled, total } => {
            if *total != 10 && *total != 20 {
                ctx.err(file, &format!("{path}.total"), "must be 10 or 20");
            }
            if *filled < 0 || filled > total {
                ctx.err(
                    file,
                    &format!("{path}.filled"),
                    "must be between 0 and total",
                );
            }
        }
        Visual::NumberLine {
            from,
            to,
            marks,
            jumps,
        } => {
            if from >= to {
                ctx.err(file, path, "`from` must be less than `to`");
            }
            let in_range = |x: &i64| x >= from && x <= to;
            if !marks.iter().all(in_range) {
                ctx.err(
                    file,
                    &format!("{path}.marks"),
                    "marks must lie within [from, to]",
                );
            }
            if !jumps.iter().flatten().all(in_range) {
                ctx.err(
                    file,
                    &format!("{path}.jumps"),
                    "jumps must lie within [from, to]",
                );
            }
        }
        Visual::BaseTen {
            hundreds,
            tens,
            ones,
        } => {
            if hundreds.unwrap_or(0) < 0 || *tens < 0 || *ones < 0 {
                ctx.err(file, path, "counts must be non-negative");
            }
        }
        Visual::Balance { .. } => {}
        Visual::Clock { hour, minute } => {
            if !(0..=23).contains(hour) {
                ctx.err(file, &format!("{path}.hour"), "must be 0..=23");
            }
            if !(0..=59).contains(minute) {
                ctx.err(file, &format!("{path}.minute"), "must be 0..=59");
            }
        }
        Visual::Coins { items } => {
            if items.is_empty() || items.iter().any(|c| *c <= 0) {
                ctx.err(
                    file,
                    &format!("{path}.items"),
                    "must be a non-empty list of positive rupiah values",
                );
            }
        }
        Visual::Table { header, rows } => {
            if header.is_empty() {
                ctx.err(file, &format!("{path}.header"), "must not be empty");
            }
            for (i, row) in rows.iter().enumerate() {
                if row.len() != header.len() {
                    ctx.err(
                        file,
                        &format!("{path}.rows[{i}]"),
                        format!("has {} cells, header has {}", row.len(), header.len()),
                    );
                }
            }
        }
        Visual::Svg { svg } => {
            for msg in svg_problems(svg) {
                ctx.err(file, &format!("{path}.svg"), msg);
            }
        }
    }
}

/// Safety/shape checks for inline SVG. Returns human-readable problems.
pub fn svg_problems(svg: &str) -> Vec<String> {
    let mut out = Vec::new();
    let trimmed = svg.trim_start();
    if !trimmed.starts_with("<svg") {
        out.push("must start with `<svg`".to_string());
    }
    if !svg.contains("viewBox") {
        out.push("must have a `viewBox` attribute".to_string());
    }
    let lower = svg.to_ascii_lowercase();
    if lower.contains("<script") {
        out.push("must not contain <script>".to_string());
    }
    if lower.contains("javascript:") {
        out.push("must not contain `javascript:` URLs".to_string());
    }
    if lower.contains("<foreignobject") {
        out.push("must not contain <foreignObject>".to_string());
    }
    // Event handler attributes: whitespace + "on" + letters + optional spaces + "=".
    let bytes = lower.as_bytes();
    let mut i = 0;
    while i + 3 < bytes.len() {
        if bytes[i].is_ascii_whitespace() && bytes[i + 1] == b'o' && bytes[i + 2] == b'n' {
            let mut j = i + 3;
            while j < bytes.len() && bytes[j].is_ascii_alphabetic() {
                j += 1;
            }
            let name_len = j - (i + 3);
            while j < bytes.len() && bytes[j].is_ascii_whitespace() {
                j += 1;
            }
            if name_len > 0 && j < bytes.len() && bytes[j] == b'=' {
                out.push("must not contain event handler attributes (on*=)".to_string());
                break;
            }
        }
        i += 1;
    }
    out
}

fn check_problem(
    ctx: &mut Ctx,
    file: &str,
    path: &str,
    p: &Problem,
    lesson_skills: Option<&[String]>,
) {
    check_slug(ctx, file, &format!("{path}.id"), &p.id);
    check_text(ctx, file, &format!("{path}.prompt"), &p.prompt);
    if let Some(v) = &p.visual {
        check_visual(ctx, file, &format!("{path}.visual"), v);
    }
    if p.hints.is_empty() {
        ctx.err(
            file,
            &format!("{path}.hints"),
            "at least 1 hint is required",
        );
    }
    if p.hints.len() > 3 {
        ctx.err(
            file,
            &format!("{path}.hints"),
            "at most 3 hints are allowed",
        );
    }
    for (i, h) in p.hints.iter().enumerate() {
        check_text(ctx, file, &format!("{path}.hints[{i}]"), h);
    }
    if !(1..=3).contains(&p.difficulty) {
        ctx.err(file, &format!("{path}.difficulty"), "must be 1, 2 or 3");
    }
    if let Some(s) = &p.source
        && s.trim().is_empty()
    {
        ctx.err(
            file,
            &format!("{path}.source"),
            "use null instead of an empty string",
        );
    }
    if let Some(s) = &p.skill {
        check_slug(ctx, file, &format!("{path}.skill"), s);
        if let Some(skills) = lesson_skills
            && !skills.iter().any(|ls| ls == s)
        {
            ctx.err(
                file,
                &format!("{path}.skill"),
                format!("skill `{s}` is not listed in lesson skills"),
            );
        }
    }
    match &p.explanation {
        Some(e) => check_text(ctx, file, &format!("{path}.explanation"), e),
        None => ctx.err(
            file,
            &format!("{path}.explanation"),
            "explanation is required",
        ),
    }

    let apath = format!("{path}.answer");
    match &p.answer {
        Answer::Choice { options, correct } => {
            if !(2..=5).contains(&options.len()) {
                ctx.err(file, &format!("{apath}.options"), "must have 2–5 options");
            }
            for (i, o) in options.iter().enumerate() {
                check_text(ctx, file, &format!("{apath}.options[{i}]"), o);
            }
            let unique: HashSet<_> = options.iter().map(|o| o.trim()).collect();
            if unique.len() != options.len() {
                ctx.err(
                    file,
                    &format!("{apath}.options"),
                    "options must be distinct",
                );
            }
            if *correct >= options.len() {
                ctx.err(
                    file,
                    &format!("{apath}.correct"),
                    format!(
                        "index {} out of range for {} options",
                        correct,
                        options.len()
                    ),
                );
            }
        }
        Answer::ChoiceVisual { options, correct } => {
            if !(2..=5).contains(&options.len()) {
                ctx.err(file, &format!("{apath}.options"), "must have 2–5 options");
            }
            for (i, o) in options.iter().enumerate() {
                check_visual(ctx, file, &format!("{apath}.options[{i}]"), o);
            }
            if *correct >= options.len() {
                ctx.err(
                    file,
                    &format!("{apath}.correct"),
                    format!(
                        "index {} out of range for {} options",
                        correct,
                        options.len()
                    ),
                );
            }
        }
        Answer::Number { value, unit } => {
            if !value.is_finite() {
                ctx.err(file, &format!("{apath}.value"), "must be a finite number");
            }
            if let Some(u) = unit
                && u.trim().is_empty()
            {
                ctx.err(
                    file,
                    &format!("{apath}.unit"),
                    "omit `unit` instead of leaving it empty",
                );
            }
        }
        Answer::Fraction { denominator, .. } => {
            if *denominator == 0 {
                ctx.err(file, &format!("{apath}.denominator"), "must not be 0");
            }
        }
        Answer::Text { accept } => {
            if accept.is_empty() {
                ctx.err(
                    file,
                    &format!("{apath}.accept"),
                    "must list at least one answer",
                );
            }
            for (i, a) in accept.iter().enumerate() {
                if a.trim().is_empty() {
                    ctx.err(file, &format!("{apath}.accept[{i}]"), "must not be empty");
                }
            }
        }
    }
}

fn file_stem<'a>(name: &'a str, dir: &str) -> Option<&'a str> {
    name.strip_prefix(dir)?
        .strip_prefix('/')?
        .strip_suffix(".json")
        .filter(|s| !s.contains('/'))
}

impl Content {
    /// Parse and validate a content set given as `relative/path.json -> bytes`.
    pub fn from_files(files: &BTreeMap<String, Vec<u8>>) -> Result<Content, ContentErrors> {
        let mut ctx = Ctx {
            errors: Vec::new(),
            warnings: Vec::new(),
        };

        let mut unit_files: BTreeMap<String, (String, &[u8])> = BTreeMap::new();
        let mut lesson_files: BTreeMap<String, (String, &[u8])> = BTreeMap::new();
        let mut challenge_files: BTreeMap<String, (String, &[u8])> = BTreeMap::new();
        let mut simulasi_files: BTreeMap<String, (String, &[u8])> = BTreeMap::new();
        let mut curriculum_bytes: Option<&[u8]> = None;

        for (name, bytes) in files {
            if !name.ends_with(".json") {
                continue; // README.md, .gitkeep, ...
            }
            if name == "curriculum.json" {
                curriculum_bytes = Some(bytes);
            } else if let Some(stem) = file_stem(name, "units") {
                unit_files.insert(stem.to_string(), (name.clone(), bytes));
            } else if let Some(stem) = file_stem(name, "lessons") {
                lesson_files.insert(stem.to_string(), (name.clone(), bytes));
            } else if let Some(stem) = file_stem(name, "challenges") {
                challenge_files.insert(stem.to_string(), (name.clone(), bytes));
            } else if let Some(stem) = file_stem(name, "simulasi") {
                simulasi_files.insert(stem.to_string(), (name.clone(), bytes));
            } else {
                ctx.err(
                    name,
                    "",
                    "unexpected JSON file (expected curriculum.json, units/*.json, lessons/*.json, challenges/*.json or simulasi/*.json)",
                );
            }
        }

        let Some(curriculum_bytes) = curriculum_bytes else {
            ctx.err("curriculum.json", "", "file not found");
            return Err(ContentErrors(ctx.errors));
        };
        let Some(curriculum) = parse::<Curriculum>(&mut ctx, "curriculum.json", curriculum_bytes)
        else {
            return Err(ContentErrors(ctx.errors));
        };

        // Domains
        let mut domain_ids = HashSet::new();
        for (i, d) in curriculum.domains.iter().enumerate() {
            let path = format!("domains[{i}]");
            check_slug(&mut ctx, "curriculum.json", &format!("{path}.id"), &d.id);
            if !domain_ids.insert(d.id.clone()) {
                ctx.err(
                    "curriculum.json",
                    &format!("{path}.id"),
                    format!("duplicate domain `{}`", d.id),
                );
            }
            if !DOMAIN_COLORS.contains(&d.color.as_str()) {
                ctx.err(
                    "curriculum.json",
                    &format!("{path}.color"),
                    format!("`{}` is not one of {}", d.color, DOMAIN_COLORS.join(" | ")),
                );
            }
            for (field, v) in [
                ("title", &d.title),
                ("icon", &d.icon),
                ("description", &d.description),
            ] {
                if v.trim().is_empty() {
                    ctx.err(
                        "curriculum.json",
                        &format!("{path}.{field}"),
                        "must not be empty",
                    );
                }
            }
        }

        // Units
        let mut units: HashMap<String, Unit> = HashMap::new();
        let mut unit_order = Vec::new();
        for (i, uid) in curriculum.units.iter().enumerate() {
            let path = format!("units[{i}]");
            if units.contains_key(uid) || unit_order.contains(uid) {
                ctx.err(
                    "curriculum.json",
                    &path,
                    format!("unit `{}` listed twice", uid),
                );
                continue;
            }
            unit_order.push(uid.clone());
            let Some((file, bytes)) = unit_files.get(uid) else {
                ctx.err(
                    "curriculum.json",
                    &path,
                    format!("unit `{}` has no file units/{}.json", uid, uid),
                );
                continue;
            };
            let Some(unit) = parse::<Unit>(&mut ctx, file, bytes) else {
                continue;
            };
            if unit.id != *uid {
                ctx.err(
                    file,
                    "id",
                    format!("`{}` does not match file name `{}`", unit.id, uid),
                );
            }
            if !domain_ids.contains(&unit.domain) {
                ctx.err(file, "domain", format!("unknown domain `{}`", unit.domain));
            }
            if !(1..=6).contains(&unit.level) {
                ctx.err(file, "level", "must be 1..=6");
            }
            let prefix = format!("{}-l{}-", unit.domain, unit.level);
            if !unit.id.starts_with(&prefix) || unit.id.len() == prefix.len() {
                ctx.err(
                    file,
                    "id",
                    format!(
                        "must follow `<domain>-l<level>-<slug>`, i.e. start with `{}`",
                        prefix
                    ),
                );
            }
            check_slug(&mut ctx, file, "id", &unit.id);
            check_text(&mut ctx, file, "title", &unit.title);
            check_text(&mut ctx, file, "description", &unit.description);
            for (ci, c) in unit.competitions.iter().enumerate() {
                if !KNOWN_COMPETITIONS.contains(&c.as_str()) {
                    ctx.err(
                        file,
                        &format!("competitions[{ci}]"),
                        format!("unknown competition `{}`", c),
                    );
                }
            }
            if unit.lessons.is_empty() {
                ctx.warn(file, "lessons", "unit has no lessons yet");
            }
            units.insert(uid.clone(), unit);
        }
        for (stem, (file, _)) in &unit_files {
            if !curriculum.units.contains(stem) {
                ctx.err(
                    file,
                    "",
                    "unit file is not listed in curriculum.json `units`",
                );
            }
        }

        // Lesson/challenge ownership: id -> unit id
        let mut lesson_owner: HashMap<String, String> = HashMap::new();
        let mut challenge_owner: HashMap<String, String> = HashMap::new();
        for uid in &unit_order {
            let Some(unit) = units.get(uid) else { continue };
            let file = format!("units/{}.json", uid);
            for (li, lid) in unit.lessons.iter().enumerate() {
                if let Some(other) = lesson_owner.insert(lid.clone(), uid.clone()) {
                    ctx.err(
                        &file,
                        &format!("lessons[{li}]"),
                        format!("lesson `{}` is already listed by unit `{}`", lid, other),
                    );
                } else if !lesson_files.contains_key(lid) {
                    ctx.err(
                        &file,
                        &format!("lessons[{li}]"),
                        format!("lesson `{}` has no file lessons/{}.json", lid, lid),
                    );
                }
            }
            for (ci, cid) in unit.challenges.iter().enumerate() {
                if let Some(other) = challenge_owner.insert(cid.clone(), uid.clone()) {
                    ctx.err(
                        &file,
                        &format!("challenges[{ci}]"),
                        format!("challenge `{}` is already listed by unit `{}`", cid, other),
                    );
                } else if !challenge_files.contains_key(cid) {
                    ctx.err(
                        &file,
                        &format!("challenges[{ci}]"),
                        format!("challenge `{}` has no file challenges/{}.json", cid, cid),
                    );
                }
            }
        }

        let mut problems: HashMap<String, ProblemEntry> = HashMap::new();
        let mut problem_files: HashMap<String, String> = HashMap::new();
        let mut register_problem = |ctx: &mut Ctx, file: &str, path: &str, entry: ProblemEntry| {
            let id = entry.problem.id.clone();
            if let Some(prev) = problem_files.get(&id) {
                ctx.err(
                    file,
                    &format!("{path}.id"),
                    format!("duplicate problem id `{}` (also in {})", id, prev),
                );
                return;
            }
            problem_files.insert(id.clone(), file.to_string());
            problems.insert(id, entry);
        };

        // Lessons
        let mut lessons: HashMap<String, Lesson> = HashMap::new();
        for (stem, (file, bytes)) in &lesson_files {
            let Some(owner) = lesson_owner.get(stem) else {
                ctx.err(file, "", "lesson is not listed by any unit");
                continue;
            };
            let Some(lesson) = parse::<Lesson>(&mut ctx, file, bytes) else {
                continue;
            };
            if lesson.id != *stem {
                ctx.err(
                    file,
                    "id",
                    format!("`{}` does not match file name `{}`", lesson.id, stem),
                );
            }
            check_slug(&mut ctx, file, "id", &lesson.id);
            if lesson.unit != *owner {
                ctx.err(
                    file,
                    "unit",
                    format!(
                        "is `{}` but the lesson is listed by unit `{}`",
                        lesson.unit, owner
                    ),
                );
            }
            check_text(&mut ctx, file, "title", &lesson.title);
            check_text(&mut ctx, file, "summary", &lesson.summary);
            if let Some(dp) = &lesson.discussion_prompt {
                check_text(&mut ctx, file, "discussion_prompt", dp);
                if dp.trim().chars().count() > MAX_DISCUSSION_PROMPT_CHARS {
                    ctx.err(
                        file,
                        "discussion_prompt",
                        format!("must be at most {MAX_DISCUSSION_PROMPT_CHARS} characters"),
                    );
                }
            }
            if lesson.skills.is_empty() {
                ctx.err(file, "skills", "at least one skill is required");
            }
            for (i, s) in lesson.skills.iter().enumerate() {
                check_slug(&mut ctx, file, &format!("skills[{i}]"), s);
            }
            if lesson.steps.is_empty() {
                ctx.err(file, "steps", "a lesson needs at least one step");
            } else if !(3..=8).contains(&lesson.steps.len()) {
                ctx.warn(
                    file,
                    "steps",
                    format!("{} steps; DESIGN.md recommends 3–8", lesson.steps.len()),
                );
            }
            if lesson.practice.is_empty() {
                ctx.err(
                    file,
                    "practice",
                    "a lesson needs at least one practice problem",
                );
            }
            let (domain, level) = units
                .get(owner)
                .map(|u| (u.domain.clone(), u.level))
                .unwrap_or_default();
            for (i, step) in lesson.steps.iter().enumerate() {
                let path = format!("steps[{i}]");
                match step {
                    Step::Explain { text, visual } => {
                        check_text(&mut ctx, file, &format!("{path}.text"), text);
                        if let Some(v) = visual {
                            check_visual(&mut ctx, file, &format!("{path}.visual"), v);
                        }
                    }
                    Step::Example {
                        problem,
                        visual,
                        solution,
                    } => {
                        check_text(&mut ctx, file, &format!("{path}.problem"), problem);
                        if let Some(v) = visual {
                            check_visual(&mut ctx, file, &format!("{path}.visual"), v);
                        }
                        if solution.is_empty() {
                            ctx.err(
                                file,
                                &format!("{path}.solution"),
                                "must have at least one step",
                            );
                        }
                        for (si, s) in solution.iter().enumerate() {
                            check_text(&mut ctx, file, &format!("{path}.solution[{si}]"), s);
                        }
                    }
                    Step::Check { problem } => {
                        let ppath = format!("{path}.problem");
                        check_problem(&mut ctx, file, &ppath, problem, Some(&lesson.skills));
                        register_problem(
                            &mut ctx,
                            file,
                            &ppath,
                            ProblemEntry {
                                problem: problem.clone(),
                                origin: ProblemOrigin::Check,
                                lesson_id: Some(lesson.id.clone()),
                                challenge_id: None,
                                unit_id: owner.clone(),
                                domain: domain.clone(),
                                level,
                                index: i,
                            },
                        );
                    }
                }
            }
            for (i, problem) in lesson.practice.iter().enumerate() {
                let ppath = format!("practice[{i}]");
                check_problem(&mut ctx, file, &ppath, problem, Some(&lesson.skills));
                register_problem(
                    &mut ctx,
                    file,
                    &ppath,
                    ProblemEntry {
                        problem: problem.clone(),
                        origin: ProblemOrigin::Practice,
                        lesson_id: Some(lesson.id.clone()),
                        challenge_id: None,
                        unit_id: owner.clone(),
                        domain: domain.clone(),
                        level,
                        index: i,
                    },
                );
            }
            lessons.insert(stem.clone(), lesson);
        }

        // Challenges
        let mut challenges: HashMap<String, Challenge> = HashMap::new();
        for (stem, (file, bytes)) in &challenge_files {
            let Some(owner) = challenge_owner.get(stem) else {
                ctx.err(file, "", "challenge is not listed by any unit");
                continue;
            };
            let Some(raw) = parse::<RawChallenge>(&mut ctx, file, bytes) else {
                continue;
            };
            if raw.id != *stem {
                ctx.err(
                    file,
                    "id",
                    format!("`{}` does not match file name `{}`", raw.id, stem),
                );
            }
            check_slug(&mut ctx, file, "id", &raw.id);
            if raw.unit != *owner {
                ctx.err(
                    file,
                    "unit",
                    format!(
                        "is `{}` but the challenge is listed by unit `{}`",
                        raw.unit, owner
                    ),
                );
            }
            check_text(&mut ctx, file, "title", &raw.title);
            let (domain, unit_level) = units
                .get(owner)
                .map(|u| (u.domain.clone(), u.level))
                .unwrap_or_default();
            if !(1..=6).contains(&raw.level) {
                ctx.err(file, "level", "must be 1..=6");
            } else if raw.level != unit_level {
                ctx.warn(
                    file,
                    "level",
                    format!("{} differs from unit level {}", raw.level, unit_level),
                );
            }
            if let Some(t) = raw.time_limit_minutes
                && t <= 0
            {
                ctx.err(
                    file,
                    "time_limit_minutes",
                    "must be null or a positive number of minutes",
                );
            }
            if raw.problems.is_empty() {
                ctx.err(file, "problems", "a challenge needs at least one problem");
            }
            let mut cproblems = Vec::new();
            for (i, mut map) in raw.problems.into_iter().enumerate() {
                let path = format!("problems[{i}]");
                let points = match map.remove("points") {
                    Some(v) => match v.as_i64() {
                        Some(p) if p >= 1 => p as i32,
                        _ => {
                            ctx.err(
                                file,
                                &format!("{path}.points"),
                                "must be a positive integer",
                            );
                            continue;
                        }
                    },
                    None => {
                        ctx.err(file, &format!("{path}.points"), "missing field `points`");
                        continue;
                    }
                };
                let Some(problem) =
                    parse_value::<Problem>(&mut ctx, file, &path, serde_json::Value::Object(map))
                else {
                    continue;
                };
                check_problem(&mut ctx, file, &path, &problem, None);
                register_problem(
                    &mut ctx,
                    file,
                    &path,
                    ProblemEntry {
                        problem: problem.clone(),
                        origin: ProblemOrigin::Challenge,
                        lesson_id: None,
                        challenge_id: Some(raw.id.clone()),
                        unit_id: owner.clone(),
                        domain: domain.clone(),
                        level: raw.level,
                        index: i,
                    },
                );
                cproblems.push(ChallengeProblem { problem, points });
            }
            challenges.insert(
                stem.clone(),
                Challenge {
                    id: raw.id,
                    unit: raw.unit,
                    level: raw.level,
                    title: raw.title,
                    time_limit_minutes: raw.time_limit_minutes,
                    problems: cproblems,
                },
            );
        }

        // Simulasi (optional mixed-domain sets referencing existing problem_ids)
        let mut simulasi: HashMap<String, Simulasi> = HashMap::new();
        for (stem, (file, bytes)) in &simulasi_files {
            let Some(sim) = parse::<Simulasi>(&mut ctx, file, bytes) else {
                continue;
            };
            if sim.id != *stem {
                ctx.err(
                    file,
                    "id",
                    format!("`{}` does not match file name `{}`", sim.id, stem),
                );
            }
            check_slug(&mut ctx, file, "id", &sim.id);
            if challenge_owner.contains_key(&sim.id) || challenge_files.contains_key(&sim.id) {
                ctx.err(
                    file,
                    "id",
                    format!(
                        "simulasi id `{}` collides with challenge `{}`",
                        sim.id, sim.id
                    ),
                );
            }
            check_text(&mut ctx, file, "title", &sim.title);
            check_text(&mut ctx, file, "description", &sim.description);
            if sim.levels.is_empty() {
                ctx.err(file, "levels", "must list at least one level");
            } else {
                for (li, lvl) in sim.levels.iter().enumerate() {
                    if !(1..=6).contains(lvl) {
                        ctx.err(file, &format!("levels[{li}]"), "must be 1..=6");
                    }
                }
                if sim.levels.windows(2).any(|w| w[0] >= w[1]) {
                    ctx.err(file, "levels", "must be sorted and unique");
                }
            }
            if let Some(t) = sim.time_limit_minutes
                && t <= 0
            {
                ctx.err(
                    file,
                    "time_limit_minutes",
                    "must be null or a positive number of minutes",
                );
            }
            if sim.sections.is_empty() {
                ctx.err(file, "sections", "a simulasi needs at least one section");
            }
            let mut seen_problems: HashSet<String> = HashSet::new();
            for (si, sec) in sim.sections.iter().enumerate() {
                let spath = format!("sections[{si}]");
                check_text(&mut ctx, file, &format!("{spath}.title"), &sec.title);
                if sec.points <= 0 {
                    ctx.err(
                        file,
                        &format!("{spath}.points"),
                        "must be a positive integer",
                    );
                }
                if sec.problem_ids.is_empty() {
                    ctx.err(
                        file,
                        &format!("{spath}.problem_ids"),
                        "must list at least one problem id",
                    );
                }
                for (pi, pid) in sec.problem_ids.iter().enumerate() {
                    let ppath = format!("{spath}.problem_ids[{pi}]");
                    if !problems.contains_key(pid) {
                        ctx.err(file, &ppath, format!("unknown problem id `{pid}`"));
                    } else if !seen_problems.insert(pid.clone()) {
                        ctx.err(
                            file,
                            &ppath,
                            format!("duplicate problem id `{pid}` in simulasi"),
                        );
                    }
                }
            }
            simulasi.insert(stem.clone(), sim);
        }

        let mut simulasi_order: Vec<String> = simulasi.keys().cloned().collect();
        simulasi_order.sort_by(|a, b| {
            let sa = &simulasi[a];
            let sb = &simulasi[b];
            (
                sa.levels.first().copied().unwrap_or(0),
                sa.levels.last().copied().unwrap_or(0),
                sa.id.as_str(),
            )
                .cmp(&(
                    sb.levels.first().copied().unwrap_or(0),
                    sb.levels.last().copied().unwrap_or(0),
                    sb.id.as_str(),
                ))
        });

        if !ctx.errors.is_empty() {
            return Err(ContentErrors(ctx.errors));
        }
        Ok(Content {
            domains: curriculum.domains,
            unit_order,
            units,
            lessons,
            challenges,
            simulasi_order,
            simulasi,
            problems,
            warnings: ctx.warnings,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn slug_rules() {
        assert!(is_slug("pola-l1-pola-gambar"));
        assert!(!is_slug("Pola"));
        assert!(!is_slug("a--b"));
        assert!(!is_slug("-a"));
        assert!(!is_slug(""));
    }

    #[test]
    fn svg_checks() {
        assert!(
            svg_problems(r#"<svg viewBox="0 0 10 10"><circle r="1" fill="currentColor"/></svg>"#)
                .is_empty()
        );
        assert!(!svg_problems(r#"<svg><rect/></svg>"#).is_empty());
        assert!(!svg_problems(r#"<svg viewBox="0 0 1 1" onload="x()"></svg>"#).is_empty());
        assert!(!svg_problems(r#"<svg viewBox="0 0 1 1"><script>x</script></svg>"#).is_empty());
    }

    #[test]
    fn stages() {
        assert_eq!(stage_for_level(1), "sd-awal");
        assert_eq!(stage_for_level(4), "sd-akhir");
        assert_eq!(stage_for_level(3), "sd-awal");
        assert_eq!(stage_for_level(6), "sd-akhir");
    }

    #[test]
    fn review_sibling_matching() {
        let content = ContentSource::Embedded.load().unwrap();

        // Single-skill lesson: Practice ↔ Practice within diff gap <= 1 and Check → Practice allowed;
        // self, Practice → Check, and diff gap > 1 (p01 d=1 vs p07 d=3) rejected.
        assert!(content.is_review_sibling("keliling-p01", "keliling-p02"));
        assert!(content.is_review_sibling("keliling-p01", "keliling-p04"));
        assert!(!content.is_review_sibling("keliling-p01", "keliling-p07"));
        assert!(!content.is_review_sibling("keliling-p01", "keliling-p01"));
        let keliling_lesson = &content.lessons["keliling"];
        let check_id = keliling_lesson
            .steps
            .iter()
            .find_map(|s| match s {
                Step::Check { problem } => Some(problem.id.as_str()),
                _ => None,
            })
            .expect("keliling should have a check step");
        assert!(content.is_review_sibling(check_id, "keliling-p01"));
        assert!(!content.is_review_sibling("keliling-p01", check_id));

        // Tagged multi-skill lesson (`gerak-relatif-dan-debit`): matches only same skill and diff gap <= 1.
        assert!(
            content.is_review_sibling("gerak-relatif-dan-debit-p01", "gerak-relatif-dan-debit-p02")
        );
        assert!(
            content.is_review_sibling("gerak-relatif-dan-debit-p01", "gerak-relatif-dan-debit-p04")
        );
        assert!(
            !content
                .is_review_sibling("gerak-relatif-dan-debit-p01", "gerak-relatif-dan-debit-p03")
        );
        assert!(
            !content
                .is_review_sibling("gerak-relatif-dan-debit-p01", "gerak-relatif-dan-debit-p08")
        );
        assert!(
            content
                .review_sibling_candidates("gerak-relatif-dan-debit-p05", &HashSet::new())
                .is_empty()
        );
        assert!(
            content
                .review_sibling_candidates("gerak-relatif-dan-debit-p03", &HashSet::new())
                .is_empty()
        );

        // Untagged multi-skill lesson (`konversi-satuan`): never substitutes across mixed skills.
        assert!(!content.is_review_sibling("konversi-satuan-p01", "konversi-satuan-p02"));
        let all_started: HashSet<&str> = content.lessons.keys().map(|s| s.as_str()).collect();
        assert!(
            content
                .review_sibling_candidates("konversi-satuan-p01", &all_started)
                .is_empty()
        );

        // Challenge problems are never substituted and have no candidates.
        assert!(!content.is_review_sibling("tantangan-pola-l1-01", "pola-gambar-berulang-p01"));
        assert!(
            content
                .review_sibling_candidates("tantangan-pola-l1-01", &HashSet::new())
                .is_empty()
        );

        // Same level + same domain + matching effective skill (`keliling` <-> tagged `keliling-gabungan`).
        assert!(content.is_review_sibling("keliling-p01", "keliling-gabungan-p01"));
        let without_started = content.review_sibling_candidates("keliling-p01", &HashSet::new());
        assert!(
            without_started
                .iter()
                .all(|(e, tier)| *tier == 0 && e.lesson_id.as_deref() == Some("keliling"))
        );
        let started = HashSet::from(["keliling", "keliling-gabungan"]);
        let with_started = content.review_sibling_candidates("keliling-p01", &started);
        assert!(
            with_started
                .iter()
                .any(|(e, tier)| *tier == 1 && e.lesson_id.as_deref() == Some("keliling-gabungan"))
        );

        // Cross-level / cross-domain shared skills must never match.
        assert!(!content.is_review_sibling("puluhan-dan-satuan-p01", "kriptaritma-p01"));
        assert!(!content.is_review_sibling("barisan-tambah-tetap-p01", "suku-ke-n-p01"));
        assert!(
            content
                .review_sibling_candidates("puluhan-dan-satuan-p01", &all_started)
                .iter()
                .all(|(e, _)| e.lesson_id.as_deref() != Some("kriptaritma"))
        );
        assert!(
            content
                .review_sibling_candidates("barisan-tambah-tetap-p01", &all_started)
                .iter()
                .all(|(e, _)| e.lesson_id.as_deref() != Some("suku-ke-n"))
        );
    }
}
