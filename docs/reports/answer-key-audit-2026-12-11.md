# Answer-Key Audit — 2026-12-11

Bead: `suugaku-wdo` · Spec: `.internal/specs/2026-12-11-answer-key-audit-design.md` · Tool: `scripts/answer_audit.py`

## Scope

| Set | Problems |
|---|---:|
| Challenge problems (`content/challenges/*.json`) | 280 |
| Difficulty-3 practice (`content/lessons/*.json`) | 233 |
| **Total** | **513** |

## Method

1. **Extract.** `answer_audit.py extract` wrote 41 blind batches. Each batch keeps the prompt, the visual JSON, the options and the unit, and drops the key, explanation and hints.
2. **Blind solve.** Every batch was solved independently twice, once by a Sonnet subagent and once by an Opus subagent. That makes 82 solves.
3. **Compare.** `answer_audit.py compare` normalizes answers before matching: choice index, numeric equality, and fraction value.
4. **Adjudicate.** Any problem where a solver disagreed with the key would go to an Opus adjudicator. There were none. As an addition to the spec, the 14 problems where a solver agreed with the key but marked its answer medium or low confidence were also sent to the adjudicator, to check for ambiguity.
5. **Explanation check.** Sonnet subagents checked all 513 explanations against their keys in 13 chunks.

## Results

| Stage | Outcome |
|---|---|
| Blind solve agreement with key | **513 / 513** both solvers (Sonnet 100%, Opus 100%) |
| Key mismatches | 0 |
| Low-confidence items adjudicated | 14 → 12 `key_correct`, **2 `ambiguous`**, 0 `key_wrong` |
| Explanations contradicting key | 0 |
| Content edits | **None.** No key or explanation errors were confirmed. |

### Ambiguous problems (filed, not edited)

| Problem | File | Issue | Bead |
|---|---|---|---|
| `ratusan-puluhan-satuan-p08` | `content/lessons/ratusan-puluhan-satuan.json` | "Ada berapa puluhan dalam 340?" expects 34 (total tens). Place-value teaching (3 ratusan + 4 puluhan) and the `base_ten` visual, which shows 4 tens rods, both lead to 4. | `suugaku-djl` |
| `tantangan-pola-l3-p09` | `content/challenges/tantangan-pola-l3.json` | The 2×2 square on a hundreds chart sums to 102, giving 20. On a 1–100 chart, 20 is in the rightmost column, so the square can't exist. Suggested fix: sum 98 → answer 19 (index 2). | `suugaku-4qs` |

### Optional wording polish (key correct, not filed)

- `tantangan-logika-l3-p05`: add "Ini persegi ajaib." because the magic-square rule is only implied.
- `tantangan-pola-l3-p06`: state the fill order, "berurutan per baris dari kiri ke kanan". The hint already implies it.

## Caveats

- **Blindness is by instruction, not enforcement.** Solvers were told to read only their batch file. The per-solver tool-call counts the orchestrator observed (3–4 each: instructions, batch, write, sometimes a JSON check) leave no room for reading `content/`, but nothing technically prevented it.
- **Correlated error.** Claude models wrote the content, and Claude models (Sonnet and Opus) solved it. If the author and both solvers misread a problem the same way, this audit would not catch it. Using two model tiers reduces that risk but does not remove it. A human or a non-Claude solver pass would be the stronger check.
- **Visuals were read as JSON/SVG markup**, not rendered. A problem that is only wrong in its rendered form could be missed.

## Gates

- `python3 -B scripts/validate_content.py`: pass.
- `python3 -B -m unittest scripts/test_answer_audit.py`: 11/11 pass.
- `cargo test`: unit tests pass. The DB integration tests fail locally because `TEST_DATABASE_URL` password authentication fails for the local Postgres. That is environmental, and this change touches no Rust code or content.
