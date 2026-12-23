# Shield Decouple Rendering Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Skills write Markdown and JSON only, `/shield render` is the only HTML producer, and a folder scan replaces `manifest.json`.

**Architecture:** `shield_index.scan()` discovers features, documents and reviews from disk, including older numbered layouts. `/backlog` and the renderer both read it. Skills and commands lose every render and manifest step, and a CI check keeps them out.

**Tech Stack:** Python 3.11+ (stdlib for the index), `uv`, pytest, Bash, plain JS with `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-22-shield-decouple-rendering-design.md`

## Global Constraints

- Never move, rewrite or delete source files in a user's project. Never read, update or delete an existing `manifest.json`.
- `/shield render` keeps its name and arguments. The HTML's look does not change.
- Mermaid validation stays in the skills. `render_trd_section.py` writes Markdown and stays.
- Python runs through `uv`. No system pip. `shield_index.py` is stdlib-only.
- Version goes from 2.32.0 to 2.33.0 in `.claude-plugin/marketplace.json` only, never in `plugin.json`.
- Apply `shield:writing-style` to prose you write. Never set git `user.name` or `user.email`.
- Run independent test suites in parallel.
- **TDD:** no production code before a test that fails for the right reason. Watch every test fail, then pass.
- **Parity gate:** Tasks 4 to 9 do not start until Task 3's comparison shows that the folder-based render reproduces every page and link Shield renders today.

## Review Focus

1. **Ten or more runs.** `10-x` must beat `2-x`, and `2026-05-27_10` must beat `2026-05-27_2`. Text sorting gets both wrong. (Task 1)
2. **Leftover `outputs/` after a branch switch.** It is gitignored, so it survives. A folder holding only `outputs/` must not appear as a feature. (Task 1)
3. **Brand-new project with no output folder.** `/backlog view` must work, not crash. (Tasks 1 and 2)
4. **Output folder with spaces, or a relative path.** `/shield render` must still build. (Task 3)
5. **A review folder with no `summary.md`.** It must not produce a dead link. (Task 1)

## File Structure

| File | Change |
|---|---|
| `shield/scripts/shield_index.py` | Create. Only code that discovers features and documents. |
| `shield/scripts/site_pages.py` | Create. Maps indexed documents to HTML pages. Deleted in PR 2. |
| `shield/scripts/check_render_separation.py` | Create. CI check. |
| `shield/scripts/{rerender_all,write_shield_assets,migrate_outputs,verify_migration,backlog_store}.py` | Modify. Use the index and drop the manifest. |
| `shield/backlog/shield_backlog/triggers.py` | Modify. Use the index. |
| `shield/templates/shield-{nav,dashboard}.js` | Modify. Link from `pages`. |
| Skills, commands, registry, docs, evals | Modify. Remove render and manifest steps. |
| `shield/skills/general/manifest-schema.md`, `docs/shield/manifest.json`, `shield/scripts/test_migrate_outputs_manifest.py` | Delete. |

---

### Task 1: Feature index

**Files:**
- Create: `shield/scripts/shield_index.py`
- Test: `shield/scripts/test_shield_index.py`

**Interfaces:**
- Produces: `scan(output_dir: Path) -> dict`, returning `{"schema_version": "2.1", "features": [Feature]}` sorted by name, where `Feature` is:

```python
{
  "name": "vpc-20260322",
  "artifacts": {"research": bool, "prd": bool, "trd": bool,
                "plan_json": bool, "plan_md": bool, "plan_arch_md": bool},
  "documents": [{"kind": str, "path": str, "format": "md" | "html" | "json"}],
  "reviews": {"prd": R, "plan": R, "code": R},
  "updated": "2026-12-22T10:00:00+00:00",
}
# R = {"count": 0, "entries": []}
#  or {"latest": label, "count": n, "entries": [{"date": label, "path": str}]}
```

- `kind` is one of `research prd trd plan architecture plan_json lld`.
- Every `path` is POSIX and relative to `output_dir`. Review paths point at `summary.md`.
- CLI: `python shield_index.py --output-dir DIR` prints the scan as JSON.

- [ ] **Step 1: Write the failing tests**

Use a `tree(root, *relpaths)` helper that creates each file, and `feat(root)` that returns `scan(root)["features"][0]`.

```python
def test_flat_layout(tmp_path):
    tree(tmp_path, "f/research.md", "f/prd.md", "f/trd.md", "f/plan.md", "f/plan.json",
         "f/plan-architecture.md", "f/lld-store.md", "f/reviews/plan/2026-05-21/summary.md")
    f = feat(tmp_path)
    assert all(f["artifacts"].values())
    assert {"kind": "lld", "path": "f/lld-store.md", "format": "md"} in f["documents"]
    assert f["reviews"]["plan"] == {"latest": "2026-05-21", "count": 1, "entries": [
        {"date": "2026-05-21", "path": "f/reviews/plan/2026-05-21/summary.md"}]}
    assert f["reviews"]["code"] == {"count": 0, "entries": []}

def test_older_layout_read_in_place_highest_run_wins(tmp_path):
    tree(tmp_path, "f/research/1-a/findings.md", "f/prd/2-x/prd.md", "f/prd/10-x/prd.md",
         "f/plan/1-a/plan.html", "f/plan/1-a/architecture.html")
    paths = {d["kind"]: (d["path"], d["format"]) for d in feat(tmp_path)["documents"]}
    assert paths == {"research": ("f/research/1-a/findings.md", "md"),
                     "prd": ("f/prd/10-x/prd.md", "md"),
                     "plan": ("f/plan/1-a/plan.html", "html"),
                     "architecture": ("f/plan/1-a/architecture.html", "html")}

def test_html_only_plan_is_not_a_markdown_artifact(tmp_path):
    tree(tmp_path, "f/plan/1-a/plan.html")
    assert feat(tmp_path)["artifacts"]["plan_md"] is False

def test_flat_file_beats_older_run(tmp_path):
    tree(tmp_path, "f/prd.md", "f/prd/3-x/prd.md")
    assert [d["path"] for d in feat(tmp_path)["documents"]] == ["f/prd.md"]

def test_older_and_dated_reviews_are_all_listed(tmp_path):
    tree(tmp_path, "f/plan-review/2-a/summary.md", "f/plan-review/10-a/summary.md",
         "f/code-review/1-main/summary.md", "f/prd-review/1-a/summary.md",
         "f/reviews/plan/2026-05-27_2/summary.md", "f/reviews/plan/2026-05-27_10/summary.md",
         "f/reviews/plan/2026-05-27/summary.md")
    r = feat(tmp_path)["reviews"]
    assert [e["date"] for e in r["plan"]["entries"]] == [
        "2-a", "10-a", "2026-05-27", "2026-05-27_2", "2026-05-27_10"]
    assert r["plan"]["latest"] == "2026-05-27_10"
    assert r["code"]["count"] == r["prd"]["count"] == 1

def test_review_without_summary_is_skipped(tmp_path):
    tree(tmp_path, "f/prd.md", "f/reviews/code/2026-01-01/detailed/sre.md")
    assert feat(tmp_path)["reviews"]["code"]["count"] == 0

def test_migrated_html_in_outputs_is_listed_beside_a_source(tmp_path):
    tree(tmp_path, "f/plan.json", "f/outputs/plan.html")
    assert {"kind": "plan", "path": "f/outputs/plan.html", "format": "html"} in feat(tmp_path)["documents"]

def test_rendered_html_is_not_listed_beside_its_markdown(tmp_path):
    tree(tmp_path, "f/plan.md", "f/outputs/plan.html")
    assert [d["path"] for d in feat(tmp_path)["documents"]] == ["f/plan.md"]

def test_non_features_are_skipped(tmp_path):
    (tmp_path / "empty").mkdir()
    tree(tmp_path, "leftover/outputs/plan.html", "outputs/index.html", ".hidden/prd.md", "notes.md")
    assert scan(tmp_path)["features"] == []

def test_missing_output_dir_is_empty(tmp_path):
    assert scan(tmp_path / "nope") == {"schema_version": "2.1", "features": []}

def test_updated_ignores_rendered_output(tmp_path):
    tree(tmp_path, "f/prd.md", "f/outputs/prd.html")
    os.utime(tmp_path / "f/prd.md", (1_700_000_000, 1_700_000_000))
    assert feat(tmp_path)["updated"] == "2023-11-14T22:13:20+00:00"

def test_existing_manifest_is_ignored(tmp_path):
    tree(tmp_path, "f/prd.md")
    (tmp_path / "manifest.json").write_text("{ not json")
    assert [f["name"] for f in scan(tmp_path)["features"]] == ["f"]
```

- [ ] **Step 2: Run them.** `cd shield/scripts && uv run --quiet --with pytest pytest test_shield_index.py -q`. Expected: FAIL, `No module named 'shield_index'`.

- [ ] **Step 3: Implement `scan` and the CLI.** Rules the tests do not spell out:
  - A folder is a feature if it holds a recognised document or review **outside** `outputs/`.
  - Lookup order per kind: flat Markdown, older numbered Markdown, older numbered HTML, then `outputs/{plan,plan-architecture,trd,prd}.html`. The first match wins.
  - Sort older runs by their integer prefix. Sort dated runs by `(date, integer counter)`, with no counter as 1. Older runs come before dated runs.
  - A folder that holds only reviews is still a feature.

- [ ] **Step 4: Run them again.** Expected: 12 passed.

- [ ] **Step 5: Commit.** `feat(shield): add shield_index folder scan`

---

### Task 2: Backlog reads the index

**Files:**
- Modify: `shield/backlog/shield_backlog/triggers.py`, `shield/scripts/backlog_store.py`
- Modify: `shield/backlog/tests/test_triggers.py`, `shield/evals/run-backlog.py`
- Modify: `shield/commands/backlog.md`, `shield/skills/general/backlog/SKILL.md`, `.github/workflows/eval-backlog.yml`
- Test: `shield/backlog/tests/test_backlog_store_cli.py` (create)

**Interfaces:**
- Consumes: `scan(output_dir)`.
- Produces: `eager_prune(entry_id, *, backlog_path, output_dir, shield_json_path, removed_log_path)` and `lazy_sweep(*, backlog_path, output_dir, shield_json_path, removed_log_path)`. All keyword arguments still default to `None`. `load_plans(index: dict, output_dir: Path)` stays public. `load_manifest` is removed.
- `reconcile`, `render` and `suggest_feature` keep their `manifest=` parameter, because the scan has the same shape.

- [ ] **Step 1: Convert the fixtures.** In `test_triggers.py` and `run-backlog.py`, replace `manifest_path=` with `output_dir=` and delete `write_manifest`. `write_plan` already creates the folder. The badge case creates real `research.md` and `prd.md` files and passes `scan(output_dir)`.

- [ ] **Step 2: Write the failing CLI tests.** They call `backlog_store.py` with `subprocess`.

```python
def test_view_badges_come_from_folders_not_manifest(world):
    # auth/prd.md exists; manifest.json claims there are no features
    r = cli("view", "--path", world.backlog, "--output-dir", world.out)
    assert "research –  prd ✓  plan –" in r.stdout

def test_manifest_flag_still_works_with_deprecation_note(world):
    r = cli("view", "--path", world.backlog, "--manifest", world.out / "manifest.json")
    assert r.returncode == 0 and "prd ✓" in r.stdout
    assert "--manifest is deprecated; use --output-dir" in r.stderr

def test_view_in_new_project_does_not_crash(world):
    r = cli("view", "--path", world.backlog, "--output-dir", world.root / "missing")
    assert r.returncode == 0 and "not started" in r.stdout

def test_sweep_sees_a_plan_the_manifest_missed(world):
    # auth/plan.json contains the entry's epic; manifest.json omits auth
    cli("sweep", "--path", world.backlog, "--output-dir", world.out)
    assert read_entries(world.backlog) == []
```

The sweep test must keep the recovery log inside `tmp_path`. If the CLI cannot redirect it, call `lazy_sweep` directly for that test.

- [ ] **Step 3: Run them.** `uv run --with jsonschema --with pytest pytest shield/backlog/tests -q`. Expected: the new and converted tests FAIL on unknown arguments.

- [ ] **Step 4: Implement.** `view`, `sweep` and `eager-prune` take `--output-dir`, then fall back to the parent of `--manifest`, then `REPO_ROOT/docs/shield`. Delete the duplicate `_load_manifest` and `_load_plans_from_manifest` in `backlog_store.py` and import `load_plans` from `triggers`. `triggers.py` adds `shield/scripts` to `sys.path` to import the index.

- [ ] **Step 5: Update the docs.** In the backlog command and skill, badges and suggestions come from the folders, and `shield_index.py` lists feature names. Add `shield/scripts/shield_index.py` to both path filters in `eval-backlog.yml`.

- [ ] **Step 6: Run both suites in parallel.** Step 3's command, and `uv run --with jsonschema shield/evals/run-backlog.py`. Expected: all pass, `17/17 cases passed`.

- [ ] **Step 7: Commit.** `refactor(shield): backlog reads the folder index instead of manifest.json`

---

### Task 3: `/shield render` builds from the index

**Files:**
- Create: `shield/scripts/site_pages.py`
- Modify: `shield/scripts/rerender_all.py`, `shield/scripts/write_shield_assets.py`
- Modify: `shield/templates/shield-nav.js`, `shield/templates/shield-dashboard.js`
- Test: `shield/scripts/test_{site_pages,rerender_all,render_output,write_shield_assets}.py`, `shield/templates/shield-nav.test.js`

**Interfaces:**
- Consumes: `scan(output_dir)`.
- Produces:
  - `render_jobs(output_dir: Path) -> list[tuple[Path, Path, str]]`: Markdown source, HTML target, page title.
  - `site_manifest(output_dir: Path) -> dict`: the scan, plus `pages: [{"label", "href", "tag"}]` on each feature, with review entry paths pointing at their HTML.
- `href` is relative to `output_dir`.

Page rules:

| Source | Page | Label / tag |
|---|---|---|
| research, prd, trd, plan | `{feature}/outputs/{kind}.html` | Research, PRD, TRD, Plan / kind |
| architecture | `{feature}/outputs/plan-architecture.html` | Architecture / arch |
| lld | `{feature}/outputs/lld-{component}.html` | `LLD: {component}` / lld |
| any HTML-only document | its existing file, never rendered | as above |
| plan_json | `{feature}/plan.json`, linked only | Sidecar JSON / json |
| review `summary.md`, `enhanced-*.md`, `detailed/*.md` | `{feature}/outputs/reviews/{type}/{label}/…` | — |

- [ ] **Step 1: Write the failing Python tests**

```python
def test_older_prd_renders_to_outputs(tmp_path):
    tree(tmp_path, "f/prd/2-x/prd.md")
    assert (tmp_path/"f/prd/2-x/prd.md", tmp_path/"f/outputs/prd.html", "PRD — f") in render_jobs(tmp_path)

def test_html_only_plan_is_linked_not_rendered(tmp_path):
    tree(tmp_path, "f/plan/1-a/plan.html")
    assert render_jobs(tmp_path) == []
    assert site_manifest(tmp_path)["features"][0]["pages"] == [
        {"label": "Plan", "href": "f/plan/1-a/plan.html", "tag": "plan"}]

def test_older_review_page_path(tmp_path):
    tree(tmp_path, "f/code-review/1-main/summary.md", "f/code-review/1-main/detailed/sre.md")
    assert {j[1].relative_to(tmp_path).as_posix() for j in render_jobs(tmp_path)} == {
        "f/outputs/reviews/code/1-main/summary.html",
        "f/outputs/reviews/code/1-main/detailed/sre.html"}
    entry = site_manifest(tmp_path)["features"][0]["reviews"]["code"]["entries"][0]
    assert entry["path"] == "f/outputs/reviews/code/1-main/summary.html"
```

In `test_render_output.py`, drop the manifest fixture and use an output folder named `my docs`, passed as a relative path with `cwd` set. Assert that `prd.html` and all five assets exist and that no `manifest.json` was created. In `test_write_shield_assets.py`, assert that `manifest.js` equals `site_manifest(out)`.

- [ ] **Step 2: Convert the nav tests.** Give the `MANIFEST` fixture `pages` instead of `artifacts`. Keep every existing assertion. Add: a page `{label: "LLD: store", href: "backlog/outputs/lld-store.html", tag: "lld"}` comes back with the root prefix added to `href`.

- [ ] **Step 3: Run both in parallel.** Expected: FAIL.
  - `cd shield/scripts && uv run --quiet --with pytest --with "markdown-it-py>=3,<4" --with "mdit-py-plugins>=0.4,<1" pytest test_site_pages.py test_rerender_all.py test_render_output.py test_write_shield_assets.py -q`
  - `node --test shield/templates/shield-nav.test.js`

- [ ] **Step 4: Implement.** `rerender_all` loops over `render_jobs` and drops `DOC_MAP`. `write_assets` writes `site_manifest` and no longer needs or raises for `manifest.json`. Both JS files build document links from `f.pages`. The dashboard's Plan step also counts as done when a page has the tag `plan`.

- [ ] **Step 5: Run Step 3 again, plus the existing `test_render_markdown_*.py` and `test_shared_shell_render.py`.** Expected: all pass, with the renderer tests unedited.

- [ ] **Step 6: Parity gate. Compare with what Shield renders today.** Create `shield/scripts/compare_render.py OLD_SHIELD NEW_SHIELD SOURCE_DIR`, test-first in `test_compare_render.py`. It copies `SOURCE_DIR` twice, builds one copy with each version's `render-output.sh`, and reports:
  - **Missing pages:** HTML the old build produced and the new one did not. Must be empty.
  - **Changed pages:** same path, different bytes. Must be empty, except `manifest.js`, `shield-nav.js` and `shield-dashboard.js`.
  - **Missing links:** document and review links in the old menu and dashboard that the new `pages` and reviews lack. Must be empty.
  - **New pages and links:** listed for review. Only LLDs, older layouts and features the old manifest missed are expected.

  The old copy gets a fresh manifest from the old `build_manifest()`, so a stale file cannot hide a gap. Its tests must prove it catches a missing page, a changed page and a missing link.

- [ ] **Step 7: Run the comparison** with `OLD_SHIELD` as a detached worktree of `origin/main`, against the main checkout's `docs/shield` (which includes the uncommitted Buzz and competitive-landscape docs) and the `python-api` example. Also list every HTML output the skills declare in `output-paths.yaml` and confirm that each has a page rule. Record the results in `shield/evals/output-paths/RED-GREEN.md`. Fix any gap before continuing.

- [ ] **Step 8: Commit.** `refactor(shield): build the HTML site from the folder index`. `compare_render.py` is one-off evidence, so keep it and its tests out of the commit.

---

### Task 4: Remove the manifest file and prove old projects still work

**Files:**
- Modify: `shield/scripts/migrate_outputs.py`, `shield/scripts/verify_migration.py`, `shield/scripts/test_migrate_outputs.py`, `.pre-commit-config.yaml`
- Delete: `docs/shield/manifest.json`, `shield/scripts/test_migrate_outputs_manifest.py`
- Test: `shield/scripts/test_existing_project_compat.py` (create)

**Interfaces:**
- Consumes: `render-output.sh`, `backlog_store.py view --output-dir`, `scan`.
- Produces: `migrate_outputs.py` without `build_manifest`, `TRACKED_ARTIFACTS` or `_summarize_reviews`.

- [ ] **Step 1: Write the compatibility test.** The python-api example is a real old project: numbered folders, an HTML-only plan and a version-1 manifest.

```python
EXAMPLE = ROOT / "shield/examples/python-api/docs/shield"
GENERATED = {"index.html", "manifest.js", "shield.css", "shield-nav.js", "shield-dashboard.js"}

def test_old_project_works_and_sources_are_untouched(tmp_path):
    out = tmp_path / "docs" / "shield"
    shutil.copytree(EXAMPLE, out)
    before = hashes(out)          # sha256 by path; skips GENERATED at the root and any outputs/ folder
    assert "manifest.json" in before
    run([RENDER, out]); run([*BACKLOG, "view", "--path", backlog, "--output-dir", out])
    assert hashes(out) == before
    feature = "input-validation-and-auth-20260320"
    pages = json_from_manifest_js(out)["features"][0]["pages"]
    assert {"label": "Plan", "href": f"{feature}/plan/1-input-validation-and-auth/plan.html", "tag": "plan"} in pages
    assert (out / feature / "outputs/reviews/code/1-master/summary.html").is_file()
```

- [ ] **Step 2: Run it.** Expected: PASS, since Tasks 1 to 3 provide the behaviour. To prove it can fail, temporarily write to `manifest.json` in `write_assets`, see it FAIL, then revert.

- [ ] **Step 3: Update the migration tests.** Delete `test_build_manifest_v2_structure`. Rename `test_cli_apply_moves_and_writes_manifest` to `test_cli_apply_moves_without_writing_manifest` and assert `not (output_dir / "manifest.json").exists()`. Run `test_migrate_outputs.py`. Expected: the renamed test FAILS.

- [ ] **Step 4: Implement.** Remove the manifest code from `migrate_outputs.py`. In `verify_migration.py`, drop check 3 and the manifest exclusion in check 5. Delete the two files listed above.

- [ ] **Step 5: Update the pre-commit renderer hook.** Replace `test_migrate_outputs_manifest.py` with `test_shield_index.py test_site_pages.py test_existing_project_compat.py`. Add `shield_index\.py|site_pages\.py|rerender_all\.py` to its `files` pattern. The compatibility test calls the backlog through `uv run --with jsonschema`.

- [ ] **Step 6: Run the whole scripts suite.** `cd shield/scripts && uv run --quiet --with pytest --with pyyaml --with jsonschema --with "markdown-it-py>=3,<4" --with "mdit-py-plugins>=0.4,<1" pytest -q`. Expected: all pass.

- [ ] **Step 7: Commit.** `refactor(shield)!: stop writing manifest.json`

---

### Task 5: Separation check, render ownership and RED evals

**Files:**
- Create: `shield/scripts/check_render_separation.py`, `shield/scripts/test_check_render_separation.py`
- Modify: `shield/commands/render.md`, `shield/commands/migrate.md`, `shield/schema/output-paths.yaml`, `shield/scripts/test_path_resolver.py`
- Modify: `shield/evals/run-eval.sh`, `shield/evals/output-paths/*.eval.md`, `shield/evals/prd-docs/05-end-to-end-render.md`, `shield/evals/README.md`
- Create: `shield/evals/output-paths/RED-GREEN.md`

**Interfaces:**
- Produces: `find_violations(root: Path) -> list[tuple[str, int, str]]` (relative path, line number, matched text). The CLI takes `--root`, prints each violation and exits 1 if there are any.

- [ ] **Step 1: Write the failing check tests.** One parametrised test for flagged lines, one for allowed lines:

```python
FLAGGED = ["run render-markdown.sh", "write_shield_assets.py", "templates/shell.html", "`{plan_html}`",
           "  - review_summary_html", "update `{output_dir}/manifest.json`", "`{manifest}`",
           "regenerate index.html", "outputs/prd.html"]
ALLOWED = [".release-please-manifest.json", "Kubernetes manifest", "render_trd_section.py",
           "validate_mermaid.py --fix", "View it with `/shield render`", 'resp["html_url"]',
           "read `{plan_html}` <!-- render-check: allow -->"]
```

Also assert that `commands/render.md` and `commands/migrate.md` are exempt, and that `agents/` and `hooks/scripts/` are scanned.

- [ ] **Step 2: Implement with this pattern.** It was tried on the current tree and has no false positives.

```python
PATTERN = re.compile(
    r"render-markdown|render-output|rerender_all|write_shield_assets|templates/shell\.html|\.shell\.html"
    r"|shield-(?:nav|dashboard)\.js|(?<![\w.-])manifest\.(?:json|js)\b|\{manifest\}|manifest-schema"
    r"|\bindex\.html\b|\b\w+_html\b|outputs/[^\s`]*\.html")
```

It scans `shield/commands`, `shield/skills`, `shield/agents` and `shield/hooks/scripts`. A line containing `render-check: allow` is skipped.

- [ ] **Step 3: Run it on the repo.** `python3 shield/scripts/check_render_separation.py --root .`. Expected: exit 1, about 180 lines across about 30 files. Record the count in `RED-GREEN.md`.

- [ ] **Step 4: Move ownership to `render.md`.** Its frontmatter declares `outputs: [prd_html, plan_html, plan_trd_html, review_summary_html, review_enhanced_html, review_detailed_html]`. Its body says it reads the folders and needs no manifest.

- [ ] **Step 5: Update the registry and `migrate.md`.** Remove the `manifest` path and its resolver test row. `migrate.md` declares `outputs: [plan_json]`, still copies old HTML plans, no longer writes `index.html` or a manifest, and ends by pointing to `/shield render`. Run `uv run --with pyyaml shield/scripts/lint_output_paths.py --root .`. Expected: `Lint clean`.

- [ ] **Step 6: Tighten the evals.** In `run-eval.sh`, reduce the exemption regex to `(^|/)changes\.md$`, so any HTML or manifest an agent writes is an `EXTRA FAIL`. In each output-path eval, delete the clauses about rendered HTML and skipping `.html`. Do not tell the agent to avoid HTML, because that would hide a regression.

- [ ] **Step 7: Rewrite the render eval.** The prompt authors the PRD, then follows `{{SHIELD_ROOT}}/commands/render.md`. Add structural lines for `docs/shield/render-e2e-20260522/` and `docs/shield/(index\.html|manifest\.js|shield[-a-z]*\.(js|css))`, and set the threshold to 8 of 8 structural and 2 of 2 qualitative.

- [ ] **Step 8: Record RED.** Set `EVAL_PLUGIN_DIR` to the main checkout's `shield/` (`/Users/ashwinimanoj/projects/tesseract/shield`, read-only) and run `plan-outputs`, `prd-outputs`, `prd-review-outputs`, `plan-review-outputs` and `review-outputs` through `run-eval.sh`, up to three at a time. Expected: `EXTRA FAIL` for HTML or `manifest.json`. Record the actual results, including any failure unrelated to HTML.

- [ ] **Step 9: Commit.** `test(shield): add render separation check and no-HTML evals`

---

### Task 6: Authoring skills stop rendering

**Files:**
- Modify skills in `shield/skills/general/`: `prd-docs/{SKILL,templates}.md`, `plan-docs/{SKILL,templates}.md`, `implement-feature/SKILL.md`, `research/SKILL.md`, `summarize/SKILL.md`, `mermaid-authoring.md`
- Modify commands: `shield/commands/{prd,plan,implement,pm-sync}.md`

**Interfaces:**
- Consumes: `check_render_separation.py`.

- [ ] **Step 1: List this task's violations.** Run the check and filter to these files.

- [ ] **Step 2: Edit the PRD files.** Remove `prd_html` from `outputs:`, tables and folder trees. Step 15 writes `prd.md` and `prd.meta.json` only, so the `uv` install prompt goes. Remove step 16 (dashboard) and renumber step 17 and any references to it. Remove the HTML template section and the three HTML rows in Common Mistakes.

- [ ] **Step 3: Edit the plan files.** Remove the "HTML Render" and "CSS & HTML Templates" sections. Keep the story content rules, retitled "Story Format". The rule "all five tracked artifacts" becomes three: `{plan_json}`, `{plan_md}`, `{plan_trd_md}`. The heading becomes "Sidecar First, Markdown Second". Remove checklist rows 6 and 7 and renumber.

- [ ] **Step 4: Edit the rest.**
  - `implement`, `implement-feature` and `pm-sync` regenerate `{plan_md}` from the sidecar where they re-rendered HTML. The sidecar and Markdown must stay in step.
  - `research` and `summarize` drop the manifest and dashboard sentence.
  - `mermaid-authoring.md` refers to "the Mermaid version `/shield render` uses".

- [ ] **Step 5: Add one closing line to the PRD, plan and research reports:** ``To view it in a browser, run `/shield render`.``

- [ ] **Step 6: Verify.** The check reports nothing for these files. The path lint is clean. `test_mermaid_authoring_wiring.py` passes. Read each edited file once for broken numbering or references to removed steps.

- [ ] **Step 7: Commit.** `refactor(shield): authoring skills write Markdown and JSON only`

---

### Task 7: Review skills stop rendering

**Files:**
- Modify skills in `shield/skills/general/`: `prd-review/SKILL.md`, `plan-review/SKILL.md`, `review/SKILL.md`
- Modify commands: `shield/commands/{prd-review,plan-review,review,review-ai,review-backend,review-cost,review-helm,review-k8s,review-security,review-well-architected,analyze-plan}.md`

**Interfaces:**
- Consumes: `check_render_separation.py`.

- [ ] **Step 1: List this task's violations.**

- [ ] **Step 2: Edit.** Remove `review_*_html` from `outputs:`, tables and folder trees. Remove the render steps, the manifest and dashboard steps, and `prd-review` step 7b. Renumber. In `review/SKILL.md`, applied fixes no longer trigger an HTML re-render.

- [ ] **Step 3: Keep HTML as an input.** In `plan-review/SKILL.md`, input 3 becomes: an HTML-only plan from an older project, either `plan/{N}-{slug}/plan.html` or one of the registry's HTML paths, read only when no sidecar or Markdown exists. Mark that line with `<!-- render-check: allow -->`. User-supplied HTML documents still work in both review skills.

- [ ] **Step 4: Verify.** The check now reports only shared docs and hooks. The path lint is clean.

- [ ] **Step 5: Commit.** `refactor(shield): review skills write Markdown and JSON only`

---

### Task 8: Shared docs, setup text and CI

**Files:**
- Delete: `shield/skills/general/manifest-schema.md`
- Modify: `shield/docs/artifacts.md`, `shield/commands/init.md`, `shield/hooks/scripts/session-start.sh`, `README.md`, `shield/README.md`
- Modify: `shield/tests/run-all.sh`, `.pre-commit-config.yaml`, `shield/tests/e2e/phases/{plan,plan-review}.sh`

- [ ] **Step 1: Update the docs.** `artifacts.md` replaces the manifest section with the folder layout and `shield_index.py`. README and the session-start message drop the manifest and describe HTML as built by `/shield render`.

- [ ] **Step 2: Fix `init.md`.** `uv` is needed for `/shield render`, `/backlog` and the PM adapters. Missing `uv` no longer makes `/prd` fail. `outputs/` is gitignored, not committed, and the suggested `.gitignore` block contains `**/docs/shield/*/outputs/`, `**/docs/shield/index.html`, `**/docs/shield/manifest.js`, `**/docs/shield/shield*.css` and `**/docs/shield/shield*.js`.

- [ ] **Step 3: Fix the e2e plan phase.** Assert `docs/shield/*/plan.json`, `docs/shield/*/plan.md` and `docs/shield/*/trd.md`, and that no `.html` file exists.

- [ ] **Step 4: Wire CI.** `run-all.sh` runs the separation check, `test_check_render_separation.py`, `test_shield_index.py`, `test_site_pages.py`, `test_render_output.py` and `test_existing_project_compat.py`. Pre-commit runs the separation check on changes under `shield/(commands|skills|agents|hooks)/`.

- [ ] **Step 5: Verify.** The check exits 0 on the whole repo. `git grep -n manifest-schema -- shield` returns only the check's own pattern and tests. `make ci` passes.

- [ ] **Step 6: Commit.** `ci(shield): enforce render separation and update docs`

---

### Task 9: GREEN evals and release

**Files:**
- Modify: `.claude-plugin/marketplace.json`, `shield/CHANGELOG.md`, `shield/evals/output-paths/RED-GREEN.md`

- [ ] **Step 1: Run GREEN.** With `EVAL_PLUGIN_DIR="$PWD/shield"`, run the five evals from Task 5 plus `prd-docs/05-end-to-end-render`, up to three at a time. Expected: no `EXTRA FAIL` for HTML or a manifest, and nothing that passed in RED now fails. Fix the skill and rerun if needed. Record the results.

- [ ] **Step 2: Render this repo's docs.** Run `shield/scripts/render-output.sh`. Open `docs/shield/index.html` and check that every committed feature appears, the three backlog LLDs are linked, a review link opens, and Mermaid diagrams draw.

- [ ] **Step 3: Bump to 2.33.0 and write the changelog.** Cover: HTML no longer refreshes on its own, `/shield render` rebuilds it, `manifest.json` is ignored and can be deleted, `--manifest` is deprecated, and the first `/backlog` cleanup may remove items whose plans a stale manifest was hiding.

- [ ] **Step 4: Run everything, in parallel.** `make ci`, the full scripts pytest suite, the backlog tests, `run-backlog.py`, the path lint, and `node --test shield/templates/shield-nav.test.js`. Expected: all pass.

- [ ] **Step 5: Commit.** `chore(shield): release 2.33.0`
