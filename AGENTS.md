> **`AGENTS.md` Instruction Precedence (DO NOT EDIT)**
>
> Hierarchical and additive - apply this file plus all parent `AGENTS.md` files up to repo root. Most specific wins on conflict.
>
> **Chain:** `revyl-gh-action/AGENTS.md` _(this file)_ > `AGENTS.md` _(root)_

---

# `revyl-gh-action/` Guide For AI Contributors

`revyl-gh-action/` owns GitHub Actions for running Revyl tests/workflows, uploading builds, and posting PR screenshots from a build.

---

# `revyl-gh-action/` Guidance & Rules

The rules below are binding for this directory and every subdirectory beneath it. All agents operating in this scope must follow them, subject to the instruction precedence above.

## GitHub Action Rules

### Action Contracts

- **[STRICT]** Action contract changes must update source, metadata, tests, and docs/examples. The owning sync workflow builds the distribution bundles and commits them to the standalone action repository; do not hand-edit generated bundles.
- **[STRICT]** The sync to the standalone repository and its release tags run only on pushes to `main` (the production promotion) or a dispatch on `main`; merging to `staging` publishes nothing. Bumping `VERSION` cuts `vX.Y.Z` and moves `vX` when that change reaches `main`.
- **[STRICT]** Preserve deprecated aliases and output fields until intentionally removed with a migration plan.
- **[GUIDELINE]** Keep execution CLI-first and preserve output parsing tests for action entrypoints.
- **[STRICT]** The standalone repository's root `action.yml` is its GitHub Marketplace listing and is generated from `run-test/action.yml` by `scripts/build-marketplace-action.sh` during sync. Don't add a root `action.yml` here.
- **[STRICT]** Rename the listing (`MARKETPLACE_NAME`) only as a deliberate decision. Workflows and the listing itself follow the repository, so neither breaks, but the listing's URL is built from its name: publishing under a new name makes the old URL a 404 with no redirect and lets anyone else claim the old name. Update every link to the listing in the same change. The listing changes only when someone publishes a release with GitHub's Marketplace box ticked, which the sync can't do.

### Validation

- **[GUIDELINE]** Validate the touched metadata, runtime, sync/build, output, and documentation contract surfaces.
