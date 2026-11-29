//! Pure progress rules: Leitner boxes, stars, mastery, streaks (DESIGN.md §6).

use chrono::{Duration, NaiveDate};

/// Review interval in days for boxes 1..=4.
pub const LEITNER_INTERVALS: [i64; 4] = [1, 3, 7, 14];
pub const MAX_BOX: i32 = 4;

pub const SOURCES: &[&str] = &["lesson", "practice", "daily", "challenge"];
pub const RESULTS: &[&str] = &[
    "correct",
    "incorrect",
    "self_full",
    "self_partial",
    "self_none",
];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Outcome {
    Success,
    Failure,
}

/// Collapse an attempt into a Leitner outcome.
///
/// Only a first-try `correct` (or a proof self-graded `self_full`) is a success;
/// a correct answer after a retry, `incorrect`, `self_partial` and `self_none`
/// all count as a miss.
pub fn outcome(result: &str, first_try: bool) -> Outcome {
    match result {
        "correct" if first_try => Outcome::Success,
        "self_full" => Outcome::Success,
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
    fn outcomes() {
        assert_eq!(outcome("correct", true), Outcome::Success);
        assert_eq!(outcome("correct", false), Outcome::Failure);
        assert_eq!(outcome("self_full", false), Outcome::Success);
        assert_eq!(outcome("self_partial", true), Outcome::Failure);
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
}
