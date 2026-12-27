//! Pure progress rules: Leitner boxes, stars, mastery, streaks, stickers (DESIGN.md §6).

use chrono::{Duration, NaiveDate};
use serde::Serialize;

/// Review interval in days for boxes 1..=4.
pub const LEITNER_INTERVALS: [i64; 4] = [1, 3, 7, 14];
pub const MAX_BOX: i32 = 4;

pub const SOURCES: &[&str] = &["lesson", "practice", "daily", "challenge", "simulasi"];
pub const RESULTS: &[&str] = &["correct", "incorrect"];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Outcome {
    Success,
    Failure,
}

/// Collapse an attempt into a Leitner outcome.
///
/// Only a first-try `correct` is a success; a correct answer after a retry and
/// `incorrect` both count as a miss.
pub fn outcome(result: &str, first_try: bool) -> Outcome {
    match result {
        "correct" if first_try => Outcome::Success,
        _ => Outcome::Failure,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ReviewTransition {
    /// Insert or update the review item.
    Upsert { r#box: i32, due_on: NaiveDate },
    /// Item graduated past box 4: delete it.
    Remove,
    /// Nothing to change.
    Unchanged,
}

/// Leitner transition for one attempt.
///
/// - miss → box 1, due tomorrow (whether or not an item existed)
/// - success on a *due* item → box+1, due in `LEITNER_INTERVALS[box-1]` days; past box 4 → removed
/// - success on a not-yet-due item, or on a problem with no item → unchanged
pub fn next_review(
    current: Option<(i32, NaiveDate)>,
    outcome: Outcome,
    today: NaiveDate,
) -> ReviewTransition {
    match (outcome, current) {
        (Outcome::Failure, _) => ReviewTransition::Upsert {
            r#box: 1,
            due_on: today + Duration::days(LEITNER_INTERVALS[0]),
        },
        (Outcome::Success, Some((b, due))) if due <= today => {
            let nb = b + 1;
            if nb > MAX_BOX {
                ReviewTransition::Remove
            } else {
                ReviewTransition::Upsert {
                    r#box: nb,
                    due_on: today + Duration::days(LEITNER_INTERVALS[(nb - 1) as usize]),
                }
            }
        }
        (Outcome::Success, _) => ReviewTransition::Unchanged,
    }
}

/// Whether a due Leitner review at `review_box` should substitute a sibling
/// problem to test skill transfer instead of repeating identical numbers.
/// Box 1 and 3 keep the exact problem; Box 2 and 4 substitute a sibling.
pub fn should_substitute_review(review_box: i32) -> bool {
    matches!(review_box, 2 | 4)
}

/// Stars for a completed lesson/challenge: ≥90% → 3, ≥70% → 2, completed → 1.
pub fn stars_for(correct: i32, total: i32) -> i32 {
    if total <= 0 {
        return 1;
    }
    let (c, t) = (correct as i64, total as i64);
    if c * 10 >= t * 9 {
        3
    } else if c * 10 >= t * 7 {
        2
    } else {
        1
    }
}

/// Mastery of a set of lessons: mean of stars/3 (unstarted lessons count 0).
pub fn mastery(stars: &[i32]) -> f64 {
    if stars.is_empty() {
        return 0.0;
    }
    let sum: f64 = stars.iter().map(|s| *s as f64 / 3.0).sum();
    round3(sum / stars.len() as f64)
}

pub fn round3(x: f64) -> f64 {
    (x * 1000.0).round() / 1000.0
}

/// Consecutive active days ending today, or ending yesterday if today has no
/// activity yet (the streak is still alive until the day is over).
/// `days` must be sorted descending and de-duplicated.
pub fn streak(days: &[NaiveDate], today: NaiveDate) -> i32 {
    let mut expected = match days.first() {
        Some(d) if *d == today => today,
        Some(d) if *d == today - Duration::days(1) => *d,
        _ => return 0,
    };
    let mut n = 0;
    for d in days {
        if *d > expected {
            continue; // future-dated rows (clock skew) are ignored
        }
        if *d == expected {
            n += 1;
            expected -= Duration::days(1);
        } else {
            break;
        }
    }
    n
}

/// Minimum attempts before a lesson is flagged as hint-heavy or slow (avoids single-attempt noise).
pub const MIN_LESSON_SIGNAL_ATTEMPTS: i64 = 3;
/// Maximum plausible attempt duration (ms) included in per-lesson duration stats (30 minutes).
pub const MAX_VALID_DURATION_MS: i32 = 1_800_000;

/// Level-scaled median duration threshold (ms) for flagging a lesson as slow:
/// L1–L2 → 60 s, L3–L4 → 90 s, L5–L6 → 150 s (defaults to 60 s if level is unknown).
pub fn slow_threshold_ms_for_level(level: Option<i32>) -> i64 {
    match level {
        Some(l) if l >= 5 => 150_000,
        Some(l) if l >= 3 => 90_000,
        _ => 60_000,
    }
}

/// True when a lesson has enough attempts and averages at least 1 hint per attempt.
pub fn is_lesson_hint_heavy(attempts: i64, total_hints: i64) -> bool {
    attempts >= MIN_LESSON_SIGNAL_ATTEMPTS && total_hints >= attempts
}

/// True when a lesson has enough timed attempts and median duration meets its level threshold.
pub fn is_lesson_slow(
    timed_attempts: i64,
    median_duration_ms: Option<i64>,
    level: Option<i32>,
) -> bool {
    let threshold = slow_threshold_ms_for_level(level);
    timed_attempts >= MIN_LESSON_SIGNAL_ATTEMPTS
        && median_duration_ms.is_some_and(|ms| ms >= threshold)
}

/// True when a unit is mastered: it has at least one lesson, every lesson is
/// completed (`stars >= 1`), and the mean star rating is at least 2
/// (equivalent to `mastery >= 2/3`).
///
/// Challenge-only units with no lessons (`lesson_stars.is_empty()`) return
/// `false` and are not counted toward unit-mastery stickers.
pub fn is_unit_mastered(lesson_stars: &[i32]) -> bool {
    if lesson_stars.is_empty() {
        return false;
    }
    let all_completed = lesson_stars.iter().all(|&s| s >= 1);
    let total_stars: i64 = lesson_stars.iter().map(|&s| i64::from(s)).sum();
    all_completed && total_stars >= (lesson_stars.len() as i64) * 2
}

// ---------------------------------------------------------------------------
// Effort & mastery stickers (non-streak, non-speed; DESIGN.md §2)
// ---------------------------------------------------------------------------

/// Default domain count used by [`StickerStats::default`] (7 SD math domains).
pub const DEFAULT_TOTAL_DOMAINS: u32 = 7;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum StickerCategory {
    Effort,
    Mastery,
}

/// Pure inputs for deterministic sticker evaluation.
///
/// Intentionally omits streaks, login counts, and attempt durations so stickers
/// can never reward streaks or speed (DESIGN.md §2).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct StickerStats {
    /// Total problem attempts recorded (pure effort, regardless of accuracy).
    pub total_attempts: u32,
    /// Distinct problems solved correctly after a mistake (either a retry on
    /// the problem `first_try = false` or solving a problem whose immediately
    /// preceding attempt was `incorrect`).
    pub comebacks: u32,
    /// Problems solved correctly after using at least one hint (`hints_used > 0`).
    pub hint_assisted_solves: u32,
    /// Distinct lessons completed in the active curriculum.
    pub lessons_completed: u32,
    /// Distinct lessons in the active curriculum with 3 stars.
    pub three_star_lessons: u32,
    /// Units in the active curriculum satisfying [`is_unit_mastered`].
    pub units_mastered: u32,
    /// Distinct curriculum domains with at least one completed lesson.
    pub domains_explored: u32,
    /// Total number of domains available in the active curriculum (clamped to >= 1).
    pub total_domains: u32,
    /// Distinct unit challenges (`tantangan`) completed.
    pub challenges_completed: u32,
    /// Distinct mixed-domain `simulasi` packages completed.
    pub simulasi_completed: u32,
}

impl Default for StickerStats {
    fn default() -> Self {
        Self {
            total_attempts: 0,
            comebacks: 0,
            hint_assisted_solves: 0,
            lessons_completed: 0,
            three_star_lessons: 0,
            units_mastered: 0,
            domains_explored: 0,
            total_domains: DEFAULT_TOTAL_DOMAINS,
            challenges_completed: 0,
            simulasi_completed: 0,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct StickerStatus {
    pub id: &'static str,
    pub title: &'static str,
    pub description: &'static str,
    pub emoji: &'static str,
    pub category: StickerCategory,
    pub earned: bool,
    pub progress: u32,
    pub target: u32,
}

struct StickerSpec {
    id: &'static str,
    title: &'static str,
    description: &'static str,
    emoji: &'static str,
    category: StickerCategory,
    target: fn(&StickerStats) -> u32,
    metric: fn(&StickerStats) -> u32,
}

const STICKER_CATALOG: &[StickerSpec] = &[
    // Effort / perseverance ("Ketekunan")
    StickerSpec {
        id: "pantang-menyerah-1",
        title: "Pantang Menyerah",
        description: "Kamu berhasil menjawab benar setelah sempat salah sekali.",
        emoji: "🌱",
        category: StickerCategory::Effort,
        target: |_| 1,
        metric: |s| s.comebacks,
    },
    StickerSpec {
        id: "bangkit-lagi",
        title: "Bangkit Lagi",
        description: "Kamu mencoba ulang setelah salah dan berhasil benar pada 5 soal berbeda.",
        emoji: "💪",
        category: StickerCategory::Effort,
        target: |_| 5,
        metric: |s| s.comebacks,
    },
    StickerSpec {
        id: "pejuang-tekun",
        title: "Pejuang Tekun",
        description: "Kamu pantang menyerah dan bangkit kembali pada 15 soal berbeda setelah salah.",
        emoji: "🦁",
        category: StickerCategory::Effort,
        target: |_| 15,
        metric: |s| s.comebacks,
    },
    StickerSpec {
        id: "berani-bertanya",
        title: "Berani Bertanya",
        description: "Kamu berani minta petunjuk lalu berhasil memecahkan soal!",
        emoji: "💡",
        category: StickerCategory::Effort,
        target: |_| 1,
        metric: |s| s.hint_assisted_solves,
    },
    StickerSpec {
        id: "penjelajah-latihan",
        title: "Penjelajah Latihan",
        description: "Kamu sudah mengerjakan 25 soal — setiap usaha membuat otakmu makin kuat!",
        emoji: "🎒",
        category: StickerCategory::Effort,
        target: |_| 25,
        metric: |s| s.total_attempts,
    },
    // Mastery ("Penguasaan")
    StickerSpec {
        id: "langkah-pertama",
        title: "Langkah Pertama",
        description: "Kamu menyelesaikan pelajaran pertamamu sampai tuntas.",
        emoji: "🚀",
        category: StickerCategory::Mastery,
        target: |_| 1,
        metric: |s| s.lessons_completed,
    },
    StickerSpec {
        id: "penguasa-unit",
        title: "Penguasa Unit",
        description: "Kamu menguasai 1 unit penuh dengan rata-rata minimal 2 bintang.",
        emoji: "🏅",
        category: StickerCategory::Mastery,
        target: |_| 1,
        metric: |s| s.units_mastered,
    },
    StickerSpec {
        id: "kolektor-3-unit",
        title: "Kolektor 3 Unit",
        description: "Kamu menguasai 3 unit penuh secara tuntas.",
        emoji: "👑",
        category: StickerCategory::Mastery,
        target: |_| 3,
        metric: |s| s.units_mastered,
    },
    StickerSpec {
        id: "bintang-tiga-3",
        title: "Bintang Tiga",
        description: "Kamu meraih 3 bintang pada 3 pelajaran berbeda.",
        emoji: "🌟",
        category: StickerCategory::Mastery,
        target: |_| 3,
        metric: |s| s.three_star_lessons,
    },
    StickerSpec {
        id: "penjelajah-3-bidang",
        title: "Penjelajah 3 Bidang",
        description: "Kamu menyelesaikan minimal 1 pelajaran di 3 bidang matematika berbeda.",
        emoji: "🧭",
        category: StickerCategory::Mastery,
        target: |_| 3,
        metric: |s| s.domains_explored,
    },
    StickerSpec {
        id: "penjelajah-semua-bidang",
        title: "Penjelajah Semua Bidang",
        description: "Kamu menyelesaikan minimal 1 pelajaran di semua bidang matematika.",
        emoji: "🌈",
        category: StickerCategory::Mastery,
        target: |s| s.total_domains.max(1),
        metric: |s| s.domains_explored,
    },
    StickerSpec {
        id: "penantang-berani",
        title: "Penantang Berani",
        description: "Kamu menyelesaikan paket Tantangan unit pertamamu.",
        emoji: "🛡️",
        category: StickerCategory::Mastery,
        target: |_| 1,
        metric: |s| s.challenges_completed,
    },
    StickerSpec {
        id: "bintang-simulasi",
        title: "Bintang Simulasi",
        description: "Kamu menyelesaikan Simulasi campuran pertamamu.",
        emoji: "🏆",
        category: StickerCategory::Mastery,
        target: |_| 1,
        metric: |s| s.simulasi_completed,
    },
];

/// Deterministically evaluate all effort & mastery stickers from profile stats.
pub fn evaluate_stickers(stats: &StickerStats) -> Vec<StickerStatus> {
    STICKER_CATALOG
        .iter()
        .map(|spec| {
            let target = (spec.target)(stats).max(1);
            let raw = (spec.metric)(stats);
            let earned = raw >= target;
            StickerStatus {
                id: spec.id,
                title: spec.title,
                description: spec.description,
                emoji: spec.emoji,
                category: spec.category,
                earned,
                progress: raw.min(target),
                target,
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn d(s: &str) -> NaiveDate {
        s.parse().unwrap()
    }

    #[test]
    fn stars_thresholds() {
        assert_eq!(stars_for(9, 10), 3);
        assert_eq!(stars_for(10, 10), 3);
        assert_eq!(stars_for(8, 10), 2);
        assert_eq!(stars_for(7, 10), 2);
        assert_eq!(stars_for(6, 10), 1);
        assert_eq!(stars_for(0, 10), 1);
        assert_eq!(stars_for(0, 0), 1);
    }

    #[test]
    fn leitner_cycle() {
        let t = d("2026-01-10");
        assert_eq!(
            next_review(None, Outcome::Failure, t),
            ReviewTransition::Upsert {
                r#box: 1,
                due_on: d("2026-01-11")
            }
        );
        assert_eq!(
            next_review(None, Outcome::Success, t),
            ReviewTransition::Unchanged
        );
        // not yet due
        assert_eq!(
            next_review(Some((1, d("2026-01-11"))), Outcome::Success, t),
            ReviewTransition::Unchanged
        );
        assert_eq!(
            next_review(Some((1, t)), Outcome::Success, t),
            ReviewTransition::Upsert {
                r#box: 2,
                due_on: d("2026-01-13")
            }
        );
        assert_eq!(
            next_review(Some((2, t)), Outcome::Success, t),
            ReviewTransition::Upsert {
                r#box: 3,
                due_on: d("2026-01-17")
            }
        );
        assert_eq!(
            next_review(Some((3, t)), Outcome::Success, t),
            ReviewTransition::Upsert {
                r#box: 4,
                due_on: d("2026-01-24")
            }
        );
        assert_eq!(
            next_review(Some((4, t)), Outcome::Success, t),
            ReviewTransition::Remove
        );
        assert_eq!(
            next_review(Some((3, t)), Outcome::Failure, t),
            ReviewTransition::Upsert {
                r#box: 1,
                due_on: d("2026-01-11")
            }
        );
    }

    #[test]
    fn sibling_substitution_boxes() {
        assert!(!should_substitute_review(0));
        assert!(!should_substitute_review(1));
        assert!(should_substitute_review(2));
        assert!(!should_substitute_review(3));
        assert!(should_substitute_review(4));
        assert!(!should_substitute_review(5));
    }

    #[test]
    fn outcomes() {
        assert_eq!(outcome("correct", true), Outcome::Success);
        assert_eq!(outcome("correct", false), Outcome::Failure);
        assert_eq!(outcome("incorrect", true), Outcome::Failure);
    }

    #[test]
    fn streaks() {
        let t = d("2026-01-10");
        assert_eq!(streak(&[], t), 0);
        assert_eq!(
            streak(&[t, d("2026-01-09"), d("2026-01-08"), d("2026-01-06")], t),
            3
        );
        assert_eq!(streak(&[d("2026-01-09"), d("2026-01-08")], t), 2);
        assert_eq!(streak(&[d("2026-01-08")], t), 0);
    }

    #[test]
    fn mastery_mean() {
        assert_eq!(mastery(&[3, 0]), 0.5);
        assert_eq!(mastery(&[]), 0.0);
    }

    #[test]
    fn lesson_signal_thresholds() {
        // Level-scaled slow thresholds
        assert_eq!(slow_threshold_ms_for_level(None), 60_000);
        assert_eq!(slow_threshold_ms_for_level(Some(1)), 60_000);
        assert_eq!(slow_threshold_ms_for_level(Some(2)), 60_000);
        assert_eq!(slow_threshold_ms_for_level(Some(3)), 90_000);
        assert_eq!(slow_threshold_ms_for_level(Some(4)), 90_000);
        assert_eq!(slow_threshold_ms_for_level(Some(5)), 150_000);
        assert_eq!(slow_threshold_ms_for_level(Some(6)), 150_000);

        // Below minimum attempt count -> never flagged
        assert!(!is_lesson_hint_heavy(0, 0));
        assert!(!is_lesson_hint_heavy(2, 6));
        assert!(!is_lesson_slow(0, Some(90_000), Some(1)));
        assert!(!is_lesson_slow(2, Some(200_000), Some(1)));

        // Hint-heavy requires avg_hints >= 1.0 (total_hints >= attempts)
        assert!(!is_lesson_hint_heavy(3, 2));
        assert!(is_lesson_hint_heavy(3, 3));
        assert!(is_lesson_hint_heavy(4, 5));

        // Slow requires timed_attempts >= 3 and median >= level threshold
        assert!(!is_lesson_slow(3, None, Some(1)));
        assert!(!is_lesson_slow(3, Some(59_999), Some(1)));
        assert!(is_lesson_slow(3, Some(60_000), Some(1)));
        assert!(is_lesson_slow(3, Some(60_000), None));

        assert!(!is_lesson_slow(3, Some(89_999), Some(4)));
        assert!(is_lesson_slow(3, Some(90_000), Some(4)));

        assert!(!is_lesson_slow(3, Some(149_999), Some(6)));
        assert!(is_lesson_slow(5, Some(150_000), Some(6)));
    }

    #[test]
    fn unit_mastered_rules() {
        assert!(!is_unit_mastered(&[]));
        assert!(!is_unit_mastered(&[0]));
        assert!(!is_unit_mastered(&[1]));
        assert!(is_unit_mastered(&[2]));
        assert!(is_unit_mastered(&[3]));
        // Must have ALL lessons completed (no 0s), even if total stars >= 2 * len.
        assert!(!is_unit_mastered(&[3, 3, 0]));
        assert!(!is_unit_mastered(&[3, 0]));
        // All lessons completed, check average >= 2 threshold.
        assert!(!is_unit_mastered(&[2, 2, 1]));
        assert!(is_unit_mastered(&[2, 2, 2]));
        assert!(is_unit_mastered(&[3, 2, 1]));
        assert!(is_unit_mastered(&[3, 1]));
    }

    #[test]
    fn stickers_catalog_invariants_and_empty_state() {
        let empty = evaluate_stickers(&StickerStats::default());
        assert_eq!(empty.len(), 13);

        let mut ids = std::collections::HashSet::new();
        let mut effort_count = 0;
        let mut mastery_count = 0;
        for s in &empty {
            assert!(ids.insert(s.id), "duplicate sticker id: {}", s.id);
            assert!(!s.title.is_empty());
            assert!(!s.description.is_empty());
            assert!(!s.emoji.is_empty());
            assert!(s.target > 0);
            assert!(!s.earned);
            assert_eq!(s.progress, 0);
            match s.category {
                StickerCategory::Effort => effort_count += 1,
                StickerCategory::Mastery => mastery_count += 1,
            }
        }
        assert_eq!(effort_count, 5);
        assert_eq!(mastery_count, 8);
    }

    #[test]
    fn stickers_effort_thresholds_and_clamping() {
        let find = |list: &[StickerStatus], id: &str| -> StickerStatus {
            list.iter().find(|s| s.id == id).unwrap().clone()
        };

        let s1 = evaluate_stickers(&StickerStats {
            comebacks: 1,
            hint_assisted_solves: 1,
            total_attempts: 24,
            ..Default::default()
        });
        assert!(find(&s1, "pantang-menyerah-1").earned);
        assert_eq!(find(&s1, "pantang-menyerah-1").progress, 1);
        assert!(!find(&s1, "bangkit-lagi").earned);
        assert_eq!(find(&s1, "bangkit-lagi").progress, 1);
        assert!(!find(&s1, "pejuang-tekun").earned);
        assert!(find(&s1, "berani-bertanya").earned);
        assert!(!find(&s1, "penjelajah-latihan").earned);
        assert_eq!(find(&s1, "penjelajah-latihan").progress, 24);

        let s2 = evaluate_stickers(&StickerStats {
            comebacks: 20,
            hint_assisted_solves: 4,
            total_attempts: 40,
            ..Default::default()
        });
        assert!(find(&s2, "pantang-menyerah-1").earned);
        assert_eq!(find(&s2, "pantang-menyerah-1").progress, 1); // clamped to target
        assert!(find(&s2, "bangkit-lagi").earned);
        assert_eq!(find(&s2, "bangkit-lagi").progress, 5);
        assert!(find(&s2, "pejuang-tekun").earned);
        assert_eq!(find(&s2, "pejuang-tekun").progress, 15);
        assert!(find(&s2, "berani-bertanya").earned);
        assert_eq!(find(&s2, "berani-bertanya").progress, 1);
        assert!(find(&s2, "penjelajah-latihan").earned);
        assert_eq!(find(&s2, "penjelajah-latihan").progress, 25);
        // Effort alone never unlocks mastery stickers.
        assert!(
            s2.iter()
                .filter(|s| s.category == StickerCategory::Mastery)
                .all(|s| !s.earned)
        );
    }

    #[test]
    fn stickers_mastery_thresholds_and_dynamic_domain_target() {
        let find = |list: &[StickerStatus], id: &str| -> StickerStatus {
            list.iter().find(|s| s.id == id).unwrap().clone()
        };

        let partial = evaluate_stickers(&StickerStats {
            lessons_completed: 2,
            three_star_lessons: 2,
            units_mastered: 1,
            domains_explored: 3,
            total_domains: 7,
            challenges_completed: 1,
            simulasi_completed: 0,
            ..Default::default()
        });
        assert!(find(&partial, "langkah-pertama").earned);
        assert!(find(&partial, "penguasa-unit").earned);
        assert!(!find(&partial, "kolektor-3-unit").earned);
        assert_eq!(find(&partial, "kolektor-3-unit").progress, 1);
        assert!(!find(&partial, "bintang-tiga-3").earned);
        assert_eq!(find(&partial, "bintang-tiga-3").progress, 2);
        assert!(find(&partial, "penjelajah-3-bidang").earned);
        assert!(!find(&partial, "penjelajah-semua-bidang").earned);
        assert_eq!(find(&partial, "penjelajah-semua-bidang").progress, 3);
        assert_eq!(find(&partial, "penjelajah-semua-bidang").target, 7);
        assert!(find(&partial, "penantang-berani").earned);
        assert!(!find(&partial, "bintang-simulasi").earned);

        // Dynamic domain target: 3-domain curriculum unlocks `penjelajah-semua-bidang` at 3/3.
        let small = evaluate_stickers(&StickerStats {
            domains_explored: 3,
            total_domains: 3,
            ..Default::default()
        });
        assert!(find(&small, "penjelajah-semua-bidang").earned);
        assert_eq!(find(&small, "penjelajah-semua-bidang").progress, 3);
        assert_eq!(find(&small, "penjelajah-semua-bidang").target, 3);

        // Defensive clamp: total_domains == 0 clamps target to 1 and stays unearned at 0.
        let zero_domains = evaluate_stickers(&StickerStats {
            domains_explored: 0,
            total_domains: 0,
            ..Default::default()
        });
        assert!(!find(&zero_domains, "penjelajah-semua-bidang").earned);
        assert_eq!(find(&zero_domains, "penjelajah-semua-bidang").target, 1);

        let full = evaluate_stickers(&StickerStats {
            total_attempts: 25,
            comebacks: 15,
            hint_assisted_solves: 1,
            lessons_completed: 10,
            three_star_lessons: 3,
            units_mastered: 3,
            domains_explored: 7,
            total_domains: 7,
            challenges_completed: 2,
            simulasi_completed: 1,
        });
        assert!(full.iter().all(|s| s.earned && s.progress == s.target));
    }
}
