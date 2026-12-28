<img src="revyl-banner.png" alt="Revyl">

# Revyl for GitHub Actions

Post proof and screenshots of your iOS or Android app on pull requests, upload
builds, and run tests and workflows.

| Action                                             | What it does                                                                                                                                                                    |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`proof`](./proof/README.md)                       | Finds the screens a PR changed, checks them on a cloud device, and posts a verdict with captioned screenshots. Skip it if you use the Revyl GitHub App, which already does this |
| [`pr-screenshots`](./pr-screenshots/README.md)     | Opens the PR's build on a cloud device, follows optional plain-English steps and deep links, and posts screenshots with a session replay. No test to write                      |
| Root action, or [`run-test`](./run-test/README.md) | Runs a Revyl test or workflow on iOS, Android or web and waits for the result                                                                                                   |
| [`upload-build`](./upload-build/README.md)         | Uploads an Android or iOS build to Revyl                                                                                                                                        |
| [`run-workflow`](./run-workflow/README.md)         | Runs a Revyl workflow and reports how many of its tests passed and failed                                                                                                       |

To get screenshots on every PR, add `pr-screenshots` after your build step
([full workflow](./examples/pr-screenshots.yml)):

```yaml
- uses: RevylAI/revyl-gh-action/pr-screenshots@v2
  with:
    app-path: app/build/outputs/apk/release/app-release.apk
    steps: |
      Tap Sign in
  env:
    REVYL_API_KEY: ${{ secrets.REVYL_API_KEY }}
```

To run a whole job on a Revyl-hosted macOS machine instead, see
[Revyl computer CI](https://docs.revyl.com/integrations/github-actions-macos)
(`runs-on: revyl-macos`), a separate product.

## Quick Start

This repository's root action, the one GitHub Marketplace lists, runs one Revyl
test or workflow and waits for the result.

1. **Sign up** at [app.revyl.ai](https://app.revyl.ai) and create a test or
   workflow. Copy its ID.
2. **Add your API key** from the
   [API keys page](https://auth.revyl.ai/account/api_keys) as a repository
   secret named `REVYL_API_KEY`.
3. **Add a workflow** such as `.github/workflows/revyl.yml`:

   ```yaml
   name: Revyl
   on: pull_request

   jobs:
     test:
       runs-on: ubuntu-latest
       steps:
         - uses: RevylAI/revyl-gh-action@v2
           with:
             test-id: 'your-test-id' # or workflow-id: 'your-workflow-id'
           env:
             REVYL_API_KEY: ${{ secrets.REVYL_API_KEY }}
   ```

4. **Optional: test each PR's own build.** Build your app, upload it with
   `upload-build`, and pass its `build-id` to the test:

   ```yaml
   - uses: actions/checkout@v4
   # Build your app here
   - id: upload
     uses: RevylAI/revyl-gh-action/upload-build@v2
     with:
       app-id: 'your-app-id'
       version: ${{ github.event.pull_request.head.sha }}
       file-path: path/to/app.apk
     env:
       REVYL_API_KEY: ${{ secrets.REVYL_API_KEY }}
   - uses: RevylAI/revyl-gh-action@v2
     with:
       test-id: 'your-test-id'
       build-id: ${{ steps.upload.outputs.build-id }}
     env:
       REVYL_API_KEY: ${{ secrets.REVYL_API_KEY }}
   ```

The root action takes the same inputs and sets the same outputs as
[`run-test`](#run-test-action-run-test). Full pipelines for each framework are
in [examples](./examples/README.md).

## Upload via curl

The simplest way to upload a build to Revyl:

```bash
# Android APK
curl -X POST "https://backend.revyl.ai/api/v1/apps/{APP_ID}/builds/stream-upload?version={VERSION}&branch_name={BRANCH}" \
  -H "Authorization: Bearer $REVYL_API_KEY" \
  -F "file=@./app.apk"

# iOS App (zip)
curl -X POST "https://backend.revyl.ai/api/v1/apps/{APP_ID}/builds/stream-upload?version={VERSION}&branch_name={BRANCH}" \
  -H "Authorization: Bearer $REVYL_API_KEY" \
  -F "file=@./MyApp.zip"
```

**Parameters:**

- `APP_ID` - Your Revyl app ID (from the app's Overview page)
- `VERSION` - Version label, unique within the app (e.g., `1.0.0`, `build-123`)
- `BRANCH` - Revyl branch to upload to, URL-encoded; created if missing. Drop
  `&branch_name=...` to upload to the app's default branch
- `REVYL_API_KEY` - Your API key

**Response:**

```json
{
  "id": "abc-123",
  "version": "1.0.0",
  "branch_id": "def-456",
  "branch_name": "staging",
  "package_name": "com.example.app",
  "artifact_url": "...",
  "metadata": {
    "package_id": "com.example.app",
    "artifact_bytes": 12345678,
    "artifact_sha256": "..."
  }
}
```

### Helper Scripts

We also provide helper scripts in `./scripts/`:

```bash
# Bash script
./scripts/upload-build.sh <app-id> <file-path> [version]

# Node.js script
node scripts/upload-local-build.js --app-id <id> --file <path> --version <ver>
```

The scripts upload to the app's default branch.

## Available Actions

### Proof Action (`proof`)

Screenshots of whatever screens a pull request changed, for repositories without
the Revyl GitHub App. Runs Revyl's proof agent on the PR's build with its
description and diff, and posts the verdict, captioned screenshots of the
changed screens and the session recording as one PR comment that each run
updates. See the [proof README](./proof/README.md) and the
[example workflow](./examples/proof.yml).

### PR Screenshots Action (`pr-screenshots`)

Boot a pull request's build on a Revyl cloud device and post screenshots as a PR
comment, with no Revyl test, workflow or app to create first. Takes an Android
`.apk` or an iOS simulator `.app`, `.zip` or `.tar.gz`, optional plain-English
`steps` and `deep-links`, and posts one comment per platform that each run
updates. For example, screenshot the paywall on every PR that changes paywall
code ([example](./examples/pr-screenshots-paywall.yml)). See the
[pr-screenshots README](./pr-screenshots/README.md) and the
[example workflow](./examples/pr-screenshots.yml).

### Run Test Action (`run-test`)

Execute Revyl tests or workflows with real-time SSE monitoring and shareable
report generation.

**Key Features:**

- Real-time test execution monitoring via Server-Sent Events
- Pass the upload's `build-id` to test that exact build
- Rich GitHub Actions logging with progress tracking
- Shareable report links with authentication
- Support for both individual tests and multi-test workflows

**Input Parameters:**

| Parameter           | Required | Description                                   | Default      |
| ------------------- | -------- | --------------------------------------------- | ------------ |
| `api-key`           | No       | Revyl API key; falls back to `REVYL_API_KEY`  | -            |
| `test-id`           | No\*     | The ID of the test to run                     | -            |
| `workflow-id`       | No\*     | The ID of the workflow to run (preferred)     | -            |
| `workflow_id`       | No       | Deprecated alias for `workflow-id`            | -            |
| `build-id`          | No       | Exact build ID to run; test runs only         | -            |
| `build-version-id`  | No       | Deprecated alias for `build-id`               | -            |
| `branch`            | No       | Revyl branch to run on                        | Saved choice |
| `all-branches`      | No       | Run on the newest build across all branches   | `false`      |
| `from-checkout`     | No       | Run the checkout's test files (true/false)    | From config  |
| `working-directory` | No       | Folder to run the CLI in, such as a subfolder | Workspace    |
| `retries`           | No       | Deprecated; has no effect                     | -            |
| `timeout`           | No       | Timeout in seconds for the test execution     | `3600`       |
| `cli-version`       | No       | Revyl CLI version used by the action runtime  | `latest`     |

\* Either `test-id` or `workflow-id` (preferred) must be provided. `workflow_id`
is accepted as a deprecated alias.

`branch` runs on that Revyl branch's default build (its pin, or its Latest
build); a `build-id` given with it must belong to it. Without `branch`, the
test's saved choice applies; a test saved on Default branch runs on the job's
Git branch when automatic Git branch detection is on for the app and it has a
usable build; with detection off, it uses the app's default branch.
`all-branches: 'true'` runs on the newest build across all branches. See the
[run-test README](./run-test/README.md#run-on-a-branch) for the full rules.
`from-checkout: 'true'` runs the checked-out `.revyl` test, module and script
files instead of the saved copies; see
[Run the Checkout's Test Files](./run-test/README.md#run-the-checkouts-test-files).
It needs Revyl CLI 0.1.234 or later, and so does a `.revyl/config.yaml` that
sets `run_test_definitions_from_git`: with an older `cli-version`, the step
fails before the run starts. With `working-directory`, the step checks the
`.revyl/config.yaml` the CLI reads, the first one from that folder up to the
repository root. Without it, the step checks every `.revyl/config.yaml` in the
workspace, subfolders included, because Revyl refuses a run from an older CLI on
a project that runs tests from Git wherever the CLI runs. When the project is in
a subfolder, such as `apps/mobile/.revyl/`, set `working-directory: apps/mobile`
so the CLI reads its `.revyl/config.yaml`.

### Run Workflow Action (`run-workflow`)

Dedicated CLI-first entrypoint for running a Revyl workflow by `workflow-id`.
`branch` and `all-branches` work as in `run-test`, for every app in the
workflow, and so does `from-checkout`. See the
[run-workflow README](./run-workflow/README.md#run-on-a-branch) for its inputs
and branch rules.

```yaml
- name: Run Revyl Workflow
  uses: RevylAI/revyl-gh-action/run-workflow@main
  with:
    api-key: ${{ secrets.REVYL_API_KEY }}
    workflow-id: 'your-workflow-id'
    timeout: '3600'
```

### Upload Build Action (`upload-build`)

Upload mobile app builds (APK, ZIP, .app) with automatic CI/CD metadata
injection and multi-source support.

**Key Features:**

- Direct file uploads (APK, ZIP, .app)
- Expo URL ingestion with custom headers
- **Automatic CI/CD metadata injection** - no manual configuration needed
- **Automatic TAR to ZIP conversion** for iOS builds
- Package ID auto-extraction
- Secure artifact storage

**Input Parameters:**

| Parameter      | Required | Description                                                  | Example                               |
| -------------- | -------- | ------------------------------------------------------------ | ------------------------------------- |
| `app-id`       | Yes      | The Revyl app ID to upload to                                | `abc-123-def`                         |
| `build-var-id` | No       | Deprecated alias for `app-id`                                | `abc-123-def`                         |
| `version`      | Yes      | Version label for this build, unique within the app          | `1.0.0` or `${{ github.sha }}`        |
| `branch`       | No       | Revyl branch to upload to (default: app's detection setting) | `staging`                             |
| `file-path`    | No\*     | Path to the build file (APK/ZIP/.app)                        | `./dist/app.apk`                      |
| `expo-url`     | No\*     | Expo build URL to download from                              | `https://expo.dev/artifacts/...`      |
| `expo-headers` | No       | JSON headers for Expo URL download                           | `'{"Authorization": "Bearer token"}'` |
| `package-name` | No       | Package name/identifier (auto-extracted if not provided)     | `com.example.app`                     |
| `backend-url`  | No       | Revyl backend base URL                                       | `https://backend.revyl.ai`            |
| `timeout`      | No       | Upload timeout in seconds                                    | `1800` (30 min)                       |

\* Either `file-path` or `expo-url` must be provided (but not both)

Without `branch`, the upload follows the app's Automatic Git branch detection
setting on its Build branches page: on uses the run's Git branch; off uses the
app's default branch. Explicit `branch` always takes precedence. See the
[upload-build README](./upload-build/README.md#upload-to-a-branch).

### Environment Variables

| Variable            | Required        | Description                                                                      |
| ------------------- | --------------- | -------------------------------------------------------------------------------- |
| `REVYL_API_KEY`     | Yes             | Your Revyl API key (get from [settings](https://auth.revyl.ai/account/api_keys)) |
| `REVYL_BACKEND_URL` | No              | Backend override; the `backend-url` input takes precedence                       |
| `EXPO_TOKEN`        | For Expo builds | Your Expo access token (required when using `expo-url`)                          |

## Setting Up for Expo Builds

When using Expo/EAS builds, you'll need:

1. **Add EXPO_TOKEN to GitHub Secrets:**

   - Get your token from
     [Expo Access Tokens](https://expo.dev/accounts/[your-username]/settings/access-tokens)
   - Add as `EXPO_TOKEN` in your repository secrets

2. **Use in your workflow:**

```yaml
- name: Build with EAS
  run: eas build --platform ios --profile production --non-interactive --wait
  env:
    EXPO_TOKEN: ${{ secrets.EXPO_TOKEN }}

- name: Upload to Revyl
  uses: RevylAI/revyl-gh-action/upload-build@main
  with:
    app-id: ${{ vars.REVYL_APP_ID }}
    version: ${{ github.sha }}
    expo-url: ${{ env.BUILD_URL }} # From EAS build output
    expo-headers: '{"Authorization": "Bearer ${{ secrets.EXPO_TOKEN }}"}'
  env:
    REVYL_API_KEY: ${{ secrets.REVYL_API_KEY }}
```

Note: iOS `.tar.gz` files from EAS are automatically extracted and converted to
`.zip` format.

## 🚀 Complete Example

**Ready-to-use workflow for your Expo project:**

- **[📱 Expo Build Upload](./examples/upload-only-expo.yml)** - Simple EAS build
  → upload to Revyl

**[📚 View example with detailed setup instructions →](./examples/README.md)**

## Build-to-Test Pipeline

The most powerful way to use Revyl Actions - automatically test your freshly
built apps:

```yaml
name: Build and Test Pipeline

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

jobs:
  build-and-test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      # Your build steps here (React Native, Expo, Flutter, etc.)
      # See complete examples: ./examples/

      # With automatic Git branch detection on, lands on the source branch, or
      # main on a push. build-id below runs this exact build either way.
      - name: Upload Build to Revyl
        id: upload-build
        uses: RevylAI/revyl-gh-action/upload-build@main
        with:
          app-id: ${{ vars.REVYL_APP_ID }}
          version: ${{ github.event.pull_request.head.sha || github.sha }}
          file-path: path/to/your/app.apk
        env:
          REVYL_API_KEY: ${{ secrets.REVYL_API_KEY }}

      - name: Run Tests on New Build
        uses: RevylAI/revyl-gh-action/run-test@main
        with:
          test-id: ${{ env.TEST_ID }}
          build-id: ${{ steps.upload-build.outputs.build-id }}
        env:
          REVYL_API_KEY: ${{ secrets.REVYL_API_KEY }}
```

## Standalone Usage

### Upload Build Only

```yaml
- name: Upload Build
  uses: RevylAI/revyl-gh-action/upload-build@main
  with:
    app-id: 'your-revyl-app-id'
    version: '1.0.0'
    file-path: './dist/app.apk'
  env:
    REVYL_API_KEY: ${{ secrets.REVYL_API_KEY }}

# For Expo builds (iOS .tar.gz automatically converted to .zip)
- name: Upload Expo Build
  uses: RevylAI/revyl-gh-action/upload-build@main
  with:
    app-id: 'your-revyl-app-id'
    version: '1.0.0'
    expo-url: 'https://expo.dev/artifacts/eas/...' # .tar.gz files are handled automatically
    expo-headers: '{"Authorization": "Bearer ${{ secrets.EXPO_TOKEN }}"}'
  env:
    REVYL_API_KEY: ${{ secrets.REVYL_API_KEY }}
```

### Run Test Only

```yaml
# Basic test execution
- name: Run Revyl Test
  uses: RevylAI/revyl-gh-action/run-test@main
  with:
    test-id: 'your-test-id'
    timeout: 3600 # 60 minutes
  env:
    REVYL_API_KEY: ${{ secrets.REVYL_API_KEY }}

# Run a workflow instead of a single test
- name: Run Revyl Workflow
  uses: RevylAI/revyl-gh-action/run-test@main
  with:
    workflow-id: 'your-workflow-id'
    timeout: 7200 # 2 hours for longer workflows
  env:
    REVYL_API_KEY: ${{ secrets.REVYL_API_KEY }}

# With specific build (from upload-build output)
- name: Run Test with Specific Build
  uses: RevylAI/revyl-gh-action/run-test@main
  with:
    test-id: 'your-test-id'
    build-id: ${{ steps.upload.outputs.build-id }}
  env:
    REVYL_API_KEY: ${{ secrets.REVYL_API_KEY }}

# On the newest build across all of the app's branches
- name: Run Test on the Newest Build
  uses: RevylAI/revyl-gh-action/run-test@main
  with:
    test-id: 'your-test-id'
    all-branches: 'true'
  env:
    REVYL_API_KEY: ${{ secrets.REVYL_API_KEY }}
```

## Automatic CI/CD Metadata

The upload-build action automatically injects CI/CD metadata into every build -
no configuration required.

**Auto-injected metadata includes:**

- `ci_run_url`: Direct link to the GitHub Actions run
- `commit_sha`: Git commit SHA that triggered the build
- `branch`: The Git branch or tag the run is on (the pull request's source
  branch on pull request runs). It isn't always the Revyl branch; see the
  [upload-build README](./upload-build/README.md#upload-to-a-branch)
- `pr_number`: Pull request number (for PR builds)
- `ci_system`: 'github-actions'
- `ci_build_number`: GitHub run number
- `ci_build_attempt`: GitHub run attempt number

This provides excellent traceability without any manual setup.

## Action Outputs

The actions provide outputs for later workflow steps. `run-workflow` outputs are
listed in its [README](./run-workflow/README.md#outputs).

### Upload Build Outputs

| Output          | Description                         | Example Usage                               |
| --------------- | ----------------------------------- | ------------------------------------------- |
| `success`       | Whether upload was successful       | `${{ steps.upload.outputs.success }}`       |
| `build-id`      | **ID of the created build**         | `${{ steps.upload.outputs.build-id }}`      |
| `version-id`    | Deprecated alias for `build-id`     | `${{ steps.upload.outputs.version-id }}`    |
| `version`       | Version label of the uploaded build | `${{ steps.upload.outputs.version }}`       |
| `package-id`    | Extracted package ID from the build | `${{ steps.upload.outputs.package-id }}`    |
| `upload-time`   | Time taken for upload in seconds    | `${{ steps.upload.outputs.upload-time }}`   |
| `error-message` | Error message if upload failed      | `${{ steps.upload.outputs.error-message }}` |

### Run Test Outputs

**Test Outputs:**

| Output            | Description                         | Example Usage                               |
| ----------------- | ----------------------------------- | ------------------------------------------- |
| `success`         | Whether test completed successfully | `${{ steps.test.outputs.success }}`         |
| `task_id`         | Unique task ID for the execution    | `${{ steps.test.outputs.task_id }}`         |
| `execution_time`  | Total execution time in seconds     | `${{ steps.test.outputs.execution_time }}`  |
| `platform`        | Platform the test ran on            | `${{ steps.test.outputs.platform }}`        |
| `report_link`     | **Shareable link to test report**   | `${{ steps.test.outputs.report_link }}`     |
| `total_steps`     | Total number of test steps          | `${{ steps.test.outputs.total_steps }}`     |
| `completed_steps` | Number of completed steps           | `${{ steps.test.outputs.completed_steps }}` |
| `error_message`   | Error message if execution failed   | `${{ steps.test.outputs.error_message }}`   |

**Workflow-specific Outputs (when using `workflow-id`):**

| Output            | Description                       | Example Usage                               |
| ----------------- | --------------------------------- | ------------------------------------------- |
| `total_tests`     | Total number of tests in workflow | `${{ steps.test.outputs.total_tests }}`     |
| `completed_tests` | Number of tests completed         | `${{ steps.test.outputs.completed_tests }}` |
| `passed_tests`    | Number of tests that passed       | `${{ steps.test.outputs.passed_tests }}`    |
| `failed_tests`    | Number of tests that failed       | `${{ steps.test.outputs.failed_tests }}`    |

### Using Outputs in Subsequent Steps

```yaml
- name: Upload Build
  id: upload
  uses: RevylAI/revyl-gh-action/upload-build@main
  # ... configuration ...

- name: Use Upload Results
  if: steps.upload.outputs.success == 'true'
  run: |
    echo "Build uploaded successfully!"
    echo "Build ID: ${{ steps.upload.outputs.build-id }}"
    echo "Package: ${{ steps.upload.outputs.package-id }}"

- name: Run Test
  id: test
  uses: RevylAI/revyl-gh-action/run-test@main
  with:
    test-id: ${{ env.TEST_ID }}
    build-id: ${{ steps.upload.outputs.build-id }}
  # ... configuration ...

- name: Share Test Results
  if: always()
  run: |
    echo "Test Report: ${{ steps.test.outputs.report_link }}"
    echo "Success: ${{ steps.test.outputs.success }}"
```

## Documentation

For comprehensive documentation including framework-specific build guides:

- **[Run tests in CI/CD](https://docs.revyl.com/guides/run-tests-ci-cd)**
- **[Build branches](https://docs.revyl.com/builds/branches)**
- **[Framework build guides](https://docs.revyl.com/builds/frameworks)** - React
  Native, Expo, Flutter, etc.
- [PR Screenshots Action README](./pr-screenshots/README.md)
- [Run Test Action README](./run-test/README.md)
- [Run Workflow Action README](./run-workflow/README.md)
- [Upload Build Action README](./upload-build/README.md)

## Development

Each action is self-contained with its own dependencies and build process:

```bash
cd [action-name]  # e.g., run-test, upload-build
npm install
npm test
npm run package
```

## Framework Support

Works with any mobile framework that can produce APK/ZIP/.app files:

- React Native
- Expo
- Flutter
- Native iOS/Android
- Cordova/PhoneGap
- Ionic

See our [framework build guides](https://docs.revyl.com/builds/frameworks) for
framework-specific setup instructions.

## Why Choose Revyl Actions?

**Real-time monitoring** - Watch your tests execute live with SSE  
**Zero-config metadata** - Automatic CI/CD traceability  
**Build-to-test pipelines** - Test the exact build you just created  
**Rich reporting** - Shareable authenticated report links  
**Multi-framework support** - Works with any mobile build system  
**Enterprise ready** - Robust error handling and retry logic

Ready to supercharge your mobile CI/CD? Get started with the examples above.
