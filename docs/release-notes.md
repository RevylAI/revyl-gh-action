# Release Notes

## v2.8.1 - Keys of people in several organizations

### Changes

- `run-test` and `run-workflow` name the test or workflow they follow, so their
  live progress works with a personal API key that acts in several
  organizations. Before, the step failed while the run carried on.

## v2.8.0 - New Marketplace name and look

### Changes

- The GitHub Marketplace listing has a new name and description, and the README
  has a new banner and a shorter introduction. The listing's URL follows its
  name, so links to the old listing page stop working.
- Workflows need no change: `uses: RevylAI/revyl-gh-action@v2` and every action
  path, input and output stay the same.

## v2.7.0 - Proof of changes from GitHub Actions

### Changes

- New `proof` action: `uses: RevylAI/revyl-gh-action/proof@v2` runs Revyl's
  proof agent on the PR's build with the PR's description and diff, and posts
  the agent's verdict, captioned screenshots of the screens the PR changed and
  the session recording as one PR comment that each run updates. It takes a
  `build-id` (such as `upload-build`'s output) or an `app-path` to upload, an
  optional `instructions` prompt section for screens behind sign-in, and skips
  when the Revyl GitHub App already proves the PR. See `proof/README.md`.
- Each action's README now opens with a few suggested uses, and
  `examples/pr-screenshots-paywall.yml` screenshots a paywall on every PR that
  changes paywall code.

## v2.6.0 - PR screenshots with no test to set up

### Changes

- New `pr-screenshots` action: `uses: RevylAI/revyl-gh-action/pr-screenshots@v2`
  takes the PR's Android `.apk` or iOS simulator build, opens it on a Revyl
  cloud device, follows optional plain-English `steps` and `deep-links`, and
  posts the screenshots and a session replay link as one PR comment that each
  run updates. It creates the Revyl app on the first run, so it needs no test,
  workflow or app ID, only `REVYL_API_KEY`. It stops the device when it ends,
  including on failure or cancellation. See `pr-screenshots/README.md`.

## v2.5.0 - Root action for GitHub Marketplace

### Changes

- The repository root now has an `action.yml`, listed on GitHub Marketplace.
  `uses: RevylAI/revyl-gh-action@v2` runs a test or workflow with the same
  inputs and outputs as `run-test`. The sync workflow generates it from
  `run-test/action.yml`; the `run-test`, `run-workflow` and `upload-build` paths
  keep working.

### Security

- `run-test` and `run-workflow` no longer expand inputs into their shell
  scripts. Before, an input built from untrusted text, such as a PR title mapped
  into `test-id`, could run commands in the step that holds `REVYL_API_KEY`.
  Inputs now reach the step as environment variables, and the CLI arguments are
  built as arrays. The step fails before the run when `test-id`, `workflow-id`
  or `workflow_id` holds a line break or starts with `-` (names with spaces
  still work), when `build-id` or `build-version-id` has characters other than
  letters, digits, `.`, `_` and `-`, when `timeout` isn't a whole number, when
  `no-wait` isn't `true` or `false`, when a URL input isn't an http(s) URL, or
  when `cli-version` isn't `latest` or a version.
- `run-test` and `run-workflow` strip line breaks from the error message, task
  ID, report link, platform, duration and status they write as step outputs, so
  a value with a line break can't add a forged output such as `success=true`.

### Deprecations

- The `retries` input of `run-test` and `run-workflow` is deprecated and has no
  effect. The Revyl CLI no longer supports whole-test retries, so each test runs
  once; the actions no longer pass `--retries` to it. Workflows that still set
  `retries` keep working and get a deprecation warning. The input will be
  removed in a future major release, so remove it from your workflows.

### Changes

- The actions warn (`::warning::`) when Revyl reports that the API key expires
  within 14 days, so a key is replaced before CI starts failing. `run-test` and
  `run-workflow` get the warning from the Revyl CLI, and `upload-build` reads it
  from the API response. Revyl reports an expiry only for org API keys and
  personal keys limited to one organization; a key created before those, or
  one that never expires, gets no warning.

### Fixes

- `run-test` and `run-workflow` no longer report a usage notice as the run's
  error. When the CLI's output carried a `billing_notice` and no error, the
  notice's text was written to `error_message` and to the job summary's
  **Error** line, on passing runs too. `error_message` now stays empty for those
  runs, and a failed run still reports its own error.

---

## v2.4.0 - Run the checkout's test files (2026-11-12)

### Changes

- Added an optional `from-checkout` input to `run-test` and `run-workflow`.
  `'true'` runs the checked-out `.revyl/tests`, `.revyl/modules` and
  `.revyl/scripts` files instead of the saved copies, `'false'` sends no files
  (the run reads Git when the project runs tests from Git, else the saved
  copies), and leaving it out lets the CLI decide from
  `run_test_definitions_from_git` in `.revyl/config.yaml`. It needs
  `actions/checkout` earlier in the job and Revyl CLI 0.1.234 or newer. With an
  older `cli-version`, the step fails before the run with
  `The from-checkout input needs Revyl CLI 0.1.234 or newer (found 0.1.210).`
- `run-test` and `run-workflow` also fail before the run when a
  `.revyl/config.yaml` in the checkout sets `run_test_definitions_from_git`,
  `true` or `false`, and `cli-version` is older than 0.1.234, because older CLIs
  reject the key or run without the checkout's files. With `working-directory`,
  the step checks the first one from that folder up to the repository root, the
  one the CLI reads; without it, every one in the workspace, subfolders
  included:
  `The run_test_definitions_from_git key in .revyl/config.yaml needs Revyl CLI 0.1.234 or newer (found 0.1.210). Set cli-version to 0.1.234 or newer, or remove the key.`
- Added an optional `working-directory` input to `run-test` and `run-workflow`:
  the folder to run the Revyl CLI in, relative to the workspace, such as
  `apps/mobile` for a project in `apps/mobile/.revyl/`. The CLI and the step's
  CLI version check look for `.revyl/config.yaml` from that folder up. A folder
  that doesn't exist fails before the run with
  `The working-directory input names apps/mobile, which isn't a folder in the workspace.`
- Without `branch`, `upload-build` leaves the destination to each app's
  Automatic Git branch detection setting on its Build branches page. Off uploads
  to the app's default branch; on (the initial setting) uploads to the run's Git
  branch, as in v2.3.0. The log names the detected Git branch, then the branch
  the upload went to. The step no longer checks the Git branch's name itself:
  with detection off, a name that can't be a Revyl branch no longer fails it;
  with detection on, it still fails before upload.
- The same setting decides where tests saved on Default branch run in `run-test`
  and `run-workflow`: with detection off, on the app's default branch. Revyl
  applies the setting on its side, so uploads and runs from v2.3.0 follow it
  too.

### Fixes

- `cli-version` takes a version with or without its `v`, such as `0.1.234` or
  `v0.1.234`. A version without the `v` used to fail to download with a 404,
  because the Revyl CLI's release tags start with `v`. On v2.3.0 and earlier,
  write the `v`.

### Upgrading

- Workflows on `@v2` or `@main` get this release without edits. Pin `@v2.3.0` to
  stay on the previous release.
- A job that pins `cli-version` older than 0.1.234 now fails before the run when
  a `.revyl/config.yaml` the step checks sets `run_test_definitions_from_git`.
  Set `cli-version` to 0.1.234 or newer, or remove the key; the default
  `cli-version: latest` already passes.

---

## v2.3.0 - Uploads follow the Git branch (2026-10-19)

### Changes

- Without `branch`, `upload-build` uploads to the run's Git branch: the pull
  request's source branch (`owner:branch` for forks) or the branch the run is
  on, even without a checkout, and creates it if needed. Tag runs, and jobs with
  no branch to read, still upload to the app's default branch. A detected name
  that can't be a Revyl branch fails before upload. Uploads don't pin the
  branch.
- Every branch you upload from becomes a Revyl branch, and branches can't be
  deleted. Merge queue runs (`gh-readonly-queue/...`, one per entry) and bot
  branches create one each; set `branch` in those workflows.
- With CLI 0.1.177 or later, tests saved on Default branch run on the job's Git
  branch in `run-test` and `run-workflow` when it has a usable build, otherwise
  on the app's default branch. Older CLIs use the app's default branch. Saved
  branches, exact builds, `branch` and `all-branches` aren't affected.
- Tests and workflow app overrides created in the dashboard start on All
  branches · Latest build, so a pull request job can run another pull request's
  upload. To test a pull request's own build, pass the upload's `build-id` to
  `run-test`, or save the test on Default branch; see
  [New saved choices](https://docs.revyl.com/builds/branches#new-saved-choices).

### Upgrading

- A job on `main` now uploads to a Revyl branch named `main`, not to the app's
  default branch (`base` unless you changed it). Embeds, the app's preview link,
  and dashboard and scheduled runs saved on Default branch use the default
  branch, so they stop picking up new CI builds. Make `main` the default branch
  (`revyl app branch default main --app <app>`), or set `branch: base` (your
  default branch's name, if you changed it) to keep the old destination.
- Workflows on `@v2` or `@main` get this change without edits. Pin `@v2.2.1`, or
  set `branch`, to keep the old destination.
- Runs follow the Git branch through the CLI, not the Action, so with the
  default `cli-version: latest` every Action version does from CLI 0.1.177 on.
  To keep the old run behavior, pin `cli-version` to an earlier release, such as
  `v0.1.174`.

See
[Keep a source-of-truth branch current](https://docs.revyl.com/builds/branches#keep-a-source-of-truth-branch-current)
and
[Choose where CI uploads go](https://docs.revyl.com/builds/ci-builds#choose-where-ci-uploads-go).

---

## v2.2.1 - Literal summary text (2026-10-13)

### Changes

- `run-test` and `run-workflow` preserve literal HTML and Markdown characters in
  job-summary names, errors, build details, and result tables. CLI JSON, console
  logs, and Action outputs keep their original values.

---

## v2.2.0 - All-branches input (2026-10-12)

### Changes

- Added an optional `all-branches` input to `run-test` and `run-workflow`. Set
  to `true`, a run uses the newest build across all of the app's branches (All
  branches · Latest build) for this run only; in a workflow, each app uses its
  own newest build.
- `all-branches` defaults to `false`, so existing workflows run as before. It
  accepts only `true` or `false`; a blank value means `false`.
- `all-branches` can't be combined with `branch`, or with `build-id` in
  `run-test`. The action stops before the run and says so in `error_message`,
  for example
  `The all-branches input can't be combined with branch. Remove one of them.`
- `all-branches` needs Revyl CLI 0.1.149 or newer. With an older `cli-version`,
  the action stops before the run with
  `The all-branches input needs Revyl CLI 0.1.149 or newer (found 0.1.148).` in
  `error_message`. `branch` still needs Revyl CLI 0.1.148 or newer.
- `upload-build` never pins a branch. When the branch is already pinned to the
  uploaded build, its summary now says `Branch: staging (pinned to this build)`
  instead of `default build is now <version>`. When it is pinned to another
  build, the summary says
  `Branch: staging (pinned to v1.2; runs that don't choose a build keep using v1.2)`
  instead of `default build stays v1.2; runs won't use this upload`.
- `run-test` and `run-workflow` name the branch each build came from, as
  `Build: v1.3 from branch main` or
  `Builds: v1.3 from branch main, v2.0 from branch staging`, instead of
  `v1.3 on main`.

```yaml
- uses: RevylAI/revyl-gh-action/run-workflow@v2.2.0
  with:
    api-key: ${{ secrets.REVYL_API_KEY }}
    workflow-id: 'your-workflow-id'
    all-branches: 'true'
```

---

## v2.1.0 - Branch input (2026-10-11)

### Changes

- Added an optional `branch` input to `upload-build`, `run-test`, and
  `run-workflow`. `upload-build` uploads to that Revyl branch and creates it if
  it does not exist. `run-test` and `run-workflow` run on that branch for this
  run only.
- Without `branch`, every action behaves as before: uploads go to the app
  default branch and runs use their saved selections.
- In `run-test`, a `build-id` given with `branch` must belong to that branch, or
  the run fails before it starts.
- `branch` in `run-test` and `run-workflow` needs Revyl CLI 0.1.148 or newer.
  With an older `cli-version`, the action stops before the run with
  `The branch input needs Revyl CLI 0.1.148 or newer (found 0.1.147).` in
  `error_message`.
- Every action ignores whitespace around `branch`; a blank value means no
  branch.
- `run-test` and `run-workflow` say which build ran, as `Build: v1.3 on main` or
  `Builds: v1.3 on main, v2.0 on staging`, in the log and the job summary. A
  branch that doesn't exist fails the run before it starts, with the reason in
  `error_message`.
- `upload-build` logs which build runs on the branch after the upload, for
  example
  `Branch: staging (default build stays v1.2; runs won't use this upload)`.
- `upload-build` records the pull request's branch as build metadata `branch` on
  `pull_request` runs, instead of `<pr_number>/merge`.

```yaml
- uses: RevylAI/revyl-gh-action/upload-build@v2.1.0
  with:
    app-id: ${{ vars.REVYL_APP_ID }}
    version: ${{ github.sha }}
    file-path: ./app.apk
    branch: staging
  env:
    REVYL_API_KEY: ${{ secrets.REVYL_API_KEY }}
```

---

## v2.0.5 - Workflow action API-key input (2026-08-10)

### Changes

- Added an optional `api-key` input to `run-workflow`; when omitted, the action
  continues to read `REVYL_API_KEY` from the environment.
- Kept input authentication consistent with `run-test` while preserving the
  existing environment-variable contract.
- Documented the exact `v2.0.5` release pin for reproducible CI workflows.

### Upgrade note for v2.0.0

Customers pinned to `v2.0.0` should upgrade to `v2.0.5`. The older Node runner
connected to the legacy `backend.cognisim.io` SSE endpoint; its cross-origin
redirect to `backend.revyl.ai` could discard the authorization header and fail
monitoring with `401 Unauthorized` after a workflow had already queued. `v2.0.5`
ships the CLI-first runner with the canonical backend endpoint.

Both authentication forms are supported:

```yaml
- uses: RevylAI/revyl-gh-action/run-workflow@v2.0.5
  with:
    api-key: ${{ secrets.REVYL_API_KEY }}
    workflow-id: 'your-workflow-id'
```

```yaml
- uses: RevylAI/revyl-gh-action/run-workflow@v2.0.5
  with:
    workflow-id: 'your-workflow-id'
  env:
    REVYL_API_KEY: ${{ secrets.REVYL_API_KEY }}
```

---

## v2.0.4 - Canonical Build API for upload-build (2026-07-18)

### 🔧 Changes

**upload-build: migrate off the deprecated `/api/v1/builds` mount**

- The published `v2` bundle still called the deprecated `/api/v1/builds/*`
  endpoints; this release ships the already-migrated source, which calls the
  canonical `/api/v1/apps/*` build endpoints.
- No input/output contract changes — drop-in for `@v2` users.

---

## v2.0.0 - Unified Monitoring Endpoint (2025-01-21)

### 🚀 Major Changes

**Unified SSE Monitoring**

- Migrated to unified SSE monitoring endpoint (`/api/v1/monitor/stream/unified`)
- Single efficient stream for both tests and workflows
- Reduced server load and improved performance
- Better real-time event delivery

**Enhanced Failure Detection**

- Workflows that fail now correctly trigger `workflow_failed` events
- Tests that fail now correctly trigger `test_failed_with_data` events
- Proper status reporting in GitHub Actions outputs
- Failed workflows/tests no longer appear as successful

**Improved Error Handling**

- Better SSE connection error messages
- Graceful handling of connection drops
- Non-JSON error event handling
- More descriptive error outputs

### 🔧 Technical Improvements

**Backend Integration**

- Updated to use `GlobalStreamingContext` on backend
- Redis pub/sub for event-driven updates (no polling)
- Cached initial state for faster connection
- Race condition fix: subscribes before sending initial state

**Event Handling**

- `connection_ready` - Connection established
- `initial_state` - Current running tests and workflows
- `workflow_started`, `workflow_updated` - Real-time progress
- `workflow_completed`, `workflow_failed`, `workflow_cancelled` - Terminal
  states
- `test_started`, `test_updated` - Test progress
- `test_completed_with_data`, `test_failed_with_data` - Test results
- `heartbeat` - Connection keep-alive

### ⚠️ Breaking Changes

**Backend Requirements**

- Requires backend with unified monitoring service
- Old endpoints no longer supported:
  - ❌ `/api/v1/tests/monitor/stream`
  - ❌ `/api/v1/workflows/monitor/stream`
  - ✅ `/api/v1/monitor/stream/unified` (new)

**Migration Guide** No action needed if using latest backend. The action
automatically uses the new endpoint.

### 🐛 Bug Fixes

- Fixed workflow failures being incorrectly reported as successful
- Fixed test failures being incorrectly reported as completed
- Improved SSE connection stability
- Better handling of edge cases in initial state parsing
- Fixed race condition in workflow monitoring initialization

### 📊 Outputs

All existing outputs remain the same:

- `task_id` - Unique task identifier
- `success` - `true`/`false` completion status
- `status` - Final status (completed/failed/cancelled)
- `total_tests` - Total tests in workflow
- `completed_tests` - Tests completed
- `passed_tests` - Tests that passed
- `failed_tests` - Tests that failed
- `error_message` - Error details on failure
- `report_link` - Link to test/workflow report

### 🎯 Usage

```yaml
- name: Run Revyl Workflow
  uses: RevylAI/revyl-gh-action/run-test@v2.0.0
  with:
    workflow-id: 'your-workflow-id'
    timeout: '3600'
  env:
    REVYL_API_KEY: ${{ secrets.REVYL_API_KEY }}
```

Or use `@main` for latest:

```yaml
uses: RevylAI/revyl-gh-action/run-test@main
```

### 📝 Related Changes

- Backend: Unified monitoring service implementation
- Frontend: GlobalStreamingContext integration
- Schemas: OrgWorkflowMonitorItem and OrgTestMonitorItem types

---

## Previous Releases

### v1.x - Legacy Monitoring

- Separate SSE endpoints for tests and workflows
- Polling-based status updates
- Basic error handling
