# Revyl Proof of Changes

Screenshots of whatever screens a pull request changed, for repositories without
the Revyl GitHub App.

The action hands Revyl's proof agent the PR's build, description and diff. The
agent works out which behaviour the PR changes, opens the build on a cloud iOS
simulator or Android emulator, gets to the changed screens from launch, and
writes up what it saw. The action posts that write-up as one PR comment: a
verdict, a verification score from 1 to 5, captioned screenshots of the changed
screens, what it couldn't reach and why, and a link to the full session
recording. Each run updates the same comment.

**Already use the Revyl GitHub App?** Then don't add this action. The App
already proves each PR and posts the same report on it
([Proof of changes](https://docs.revyl.com/agents/proof)). To be safe, the
action skips with a notice when it finds the App's Proof of changes report on
the PR.

## Use it for

- **Screenshots of what this PR changed.** A PR that edits the checkout screen
  gets screenshots of the checkout screen, captioned, with no steps to keep up
  to date.
- **A device check of a change before review,** from the CI you already have:
  GitHub Actions builds the app, Revyl proves it, and reviewers read the verdict
  on the PR.
- **Gating merges on a working change:** with `fail-on-error: true` (the
  default) the job fails when the proof finds the change broken.

For a fixed set of screens on every PR, such as always screenshotting the
paywall, use [`pr-screenshots`](../pr-screenshots/README.md) instead: it follows
steps you write, takes a minute or two of device time and uses no agent credits.

## Setup

1. **A person creates the API key.** Someone on your team signs in or signs up
   at [app.revyl.ai](https://app.revyl.ai), creates an API key on the
   [API keys page](https://auth.revyl.ai/account/api_keys) with the Member role
   or higher, and saves it as a repository secret named `REVYL_API_KEY`. A
   coding agent can't do this step.
2. **Add the step after the build** in the workflow that builds your PR, with
   `contents: read` and `pull-requests: write` permissions.

```yaml
name: Revyl proof
on: pull_request

jobs:
  android:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      pull-requests: write
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: '17'
      - run: ./gradlew assembleRelease # or assembleDebug with a bundled JS build
      - uses: RevylAI/revyl-gh-action/proof@v2
        with:
          app-path: app/build/outputs/apk/**/*.apk
        env:
          REVYL_API_KEY: ${{ secrets.REVYL_API_KEY }}
```

For iOS, build for the simulator on a macOS runner and pass the `.app`; see
[`pr-screenshots`](../pr-screenshots/README.md#ios) for the build command. If
you already upload builds with `upload-build`, pass its output instead of
`app-path`:

```yaml
- id: upload
  uses: RevylAI/revyl-gh-action/upload-build@v2
  with:
    app-id: 'your-app-id'
    file-path: path/to/app.apk
  env:
    REVYL_API_KEY: ${{ secrets.REVYL_API_KEY }}
- uses: RevylAI/revyl-gh-action/proof@v2
  with:
    build-id: ${{ steps.upload.outputs.build-id }}
  env:
    REVYL_API_KEY: ${{ secrets.REVYL_API_KEY }}
```

A complete workflow is in [examples/proof.yml](../examples/proof.yml).

## Screens behind sign-in

The agent starts the app signed out. The project settings in
`.revyl/config.yaml`, such as `session.auth_bypass` and `session.before_script`,
don't apply to proofs this action starts. If the changed screens are behind
sign-in, tell the agent how to get there in `instructions`, for example a demo
account or a test-only deep link:

```yaml
- uses: RevylAI/revyl-gh-action/proof@v2
  with:
    app-path: app/build/outputs/apk/**/*.apk
    instructions: |
      Sign in with the demo account: tap "Try the demo" on the welcome screen.
      Orders are under Account > Orders.
```

`instructions` reaches the agent as plain text. Never put a password, token or
other secret in it.

## What leaves the repository

The prompt is the PR's title, description (at most 20,000 characters), the list
of changed files, and their patches, cut to stay under 250 KB. Patches of
lockfiles, minified or generated files, and files that usually hold credentials
(`.env` files, keys, keystores, provisioning profiles, Firebase config) are
never sent, only their names. It goes to Revyl, the same data the Revyl GitHub
App's proof reads from your PRs.

## Inputs

| Input               | Default                       | Description                                                                          |
| ------------------- | ----------------------------- | ------------------------------------------------------------------------------------ |
| `build-id`          |                               | Revyl build to prove, such as the `upload-build` output. Set this or `app-path`      |
| `app-path`          |                               | `.apk`, or iOS simulator `.app`, `.app.zip`, `.zip` or `.tar.gz` to upload and prove |
| `platform`          | from `app-path`               | `ios` or `android`                                                                   |
| `app-name`          | `<repo> iOS`/`<repo> Android` | With `app-path`, the Revyl app that stores the builds, created on the first run      |
| `app-id`            |                               | With `app-path`, an existing Revyl app ID                                            |
| `instructions`      |                               | Guidance added to the prompt, such as how to get past sign-in. No secrets            |
| `timeout-minutes`   | `90`                          | Minutes to wait. After that the comment links the proof, which keeps running         |
| `comment`           | `true`                        | Post or update the PR comment                                                        |
| `comment-key`       | the platform                  | One comment per key; set it when two jobs prove builds on the same PR                |
| `skip-if-app-proof` | `true`                        | Skip when the Revyl GitHub App's Proof of changes report is already on the PR        |
| `pr-number`         | the triggering PR             | PR to prove, for `workflow_dispatch` runs                                            |
| `fail-on-error`     | `true`                        | Fail the job when the proof finds the change broken or ends without a write-up       |
| `api-key`           | `REVYL_API_KEY` env           | Revyl API key, Member role or higher                                                 |
| `github-token`      | `github.token`                | Token for reading the diff and posting the comment                                   |
| `backend-url`       |                               | Revyl backend override                                                               |
| `cli-version`       | `latest`                      | Revyl CLI version                                                                    |

## Outputs

| Output               | Description                                                            |
| -------------------- | ---------------------------------------------------------------------- |
| `verdict`            | `passed`, `failed` or `inconclusive`; empty when there's no write-up   |
| `verdict-reason`     | Why the proof failed or was inconclusive                               |
| `verification-score` | How much of the change the proof exercised, 1 to 5                     |
| `run-id`             | Revyl agent run ID of the proof                                        |
| `run-url`            | The proof run in Revyl                                                 |
| `build-id`           | Revyl build ID that was proven                                         |
| `app-id`             | Revyl app ID, when the action uploaded the build                       |
| `comment-url`        | URL of the PR comment                                                  |
| `skipped`            | `true` for a fork PR without the secret, or when the App proves the PR |

## Behaviour to know

- **Time and cost:** a proof is an agent run. It usually takes several minutes,
  can take up to an hour, and uses device minutes and agent credits. For a
  quick, fixed set of screenshots use `pr-screenshots`.
- **Verdicts:** `passed` and `inconclusive` don't fail the job; `inconclusive`
  warns. `failed` fails it when `fail-on-error` is `true`.
- **Cancelling** the job stops the proof run. When `timeout-minutes` runs out
  first, the proof keeps running in Revyl and the comment links it.
- **Forks:** GitHub doesn't give pull requests from forks your secrets, so the
  step skips with a warning there.
- **Comment author:** the comment is posted by whoever owns `github-token`. With
  the default `github.token` that is `github-actions[bot]`; pass a GitHub App or
  bot account's token to post under that name instead.
