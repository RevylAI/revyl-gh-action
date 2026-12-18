# Revyl PR Screenshots

Post screenshots of every pull request's mobile build as a PR comment.

The action takes the build your workflow already makes, an Android `.apk` or an
iOS simulator `.app`, and opens it on a Revyl cloud device: an iOS simulator or
an Android emulator. It takes a screenshot when the app opens, follows any
plain-English steps you give it, opens any deep links you list, and posts one PR
comment with the screenshots and a link to the session replay (video and step
timeline). Each run updates the same comment.

- No Revyl test, workflow or app to set up first. The action creates a Revyl app
  for the repository on the first run.
- No Mac, simulator or emulator on the runner: `ubuntu-latest` can run it. Only
  building an iOS app needs a macOS runner.
- One secret, `REVYL_API_KEY`.
- Reviewers open the screenshots and replay without a Revyl account.

## Use it for

- **The same screens on every PR that touches them.** Limit the workflow with
  `on: pull_request: paths:` to your paywall code, and give it the steps or deep
  links that open the paywall, so every paywall PR shows the paywall screens.
  Copy
  [examples/pr-screenshots-paywall.yml](../examples/pr-screenshots-paywall.yml).
- **Onboarding or sign-up screens on every PR,** to catch copy and layout
  regressions in the first screens new users see, on iOS and Android.
- **A screen you reach by deep link,** such as `myapp://settings`, screenshotted
  on each build without writing a test.

For screenshots of whatever screens a PR changed, without listing steps, use
[`proof`](../proof/README.md): Revyl's proof agent reads the PR's diff and picks
the screens itself.

## Setup

1. **A person creates the API key.** Someone on your team signs in or signs up
   at [app.revyl.ai](https://app.revyl.ai), creates an API key on the
   [API keys page](https://auth.revyl.ai/account/api_keys), and saves it as a
   repository secret named `REVYL_API_KEY` (Settings → Secrets and variables →
   Actions). A coding agent can't do this step: Revyl accounts and keys are
   created by a person in the browser. The Free plan has up to 1,200 device
   minutes a month and needs no card; a run with a couple of steps uses one or
   two device minutes.
2. **Add the step after the build** in the workflow that builds your PR, and
   give the job `pull-requests: write` permission.

### Android

```yaml
name: PR screenshots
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
      - uses: RevylAI/revyl-gh-action/pr-screenshots@v2
        with:
          app-path: app/build/outputs/apk/**/*.apk
          steps: |
            Sign in with the demo account
            Open Settings
          deep-links: |
            myapp://profile
        env:
          REVYL_API_KEY: ${{ secrets.REVYL_API_KEY }}
```

### iOS

Build for the simulator, not for a device: an `.ipa` from an App Store or ad hoc
archive won't open on a simulator.

```yaml
jobs:
  ios:
    runs-on: macos-latest
    permissions:
      contents: read
      pull-requests: write
    steps:
      - uses: actions/checkout@v4
      - run: |
          xcodebuild -scheme MyApp -configuration Release \
            -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' \
            -derivedDataPath build CODE_SIGNING_ALLOWED=NO build
      - uses: RevylAI/revyl-gh-action/pr-screenshots@v2
        with:
          app-path: build/Build/Products/Release-iphonesimulator/MyApp.app
          steps: |
            Tap Get started
        env:
          REVYL_API_KEY: ${{ secrets.REVYL_API_KEY }}
```

React Native and Expo apps need a build with the JavaScript bundled in (a
release build, or an EAS build profile with `"ios": { "simulator": true }`). A
debug or dev-client build waits for a Metro server the device can't reach. An
EAS simulator build's `.tar.gz` works as `app-path` as it is.

A complete workflow with both platforms is in
[examples/pr-screenshots.yml](../examples/pr-screenshots.yml).

## What the comment shows

- A heading saying whether the app opened and every step worked
- The device and OS it ran on, a link to the session replay and the workflow run
- A screenshot when the app opened, one after each step, and one for each deep
  link
- What Revyl saw after each step, under "Steps and links"

## Steps and deep links

`steps` is one plain-English instruction per line, the way you'd tell a tester:
"Tap Sign in", "Type hello in the search field", "Scroll down to Reviews". Revyl
does each one on the device and takes a screenshot after it. If a step can't be
done, the steps after it are skipped and the step is marked failed.

`deep-links` is one URL per line, such as `myapp://orders/42` or an `https://`
universal link. Each one opens after the steps.

Lines starting with `#` are ignored in both.

## Inputs

| Input           | Default                       | Description                                                                                     |
| --------------- | ----------------------------- | ----------------------------------------------------------------------------------------------- |
| `app-path`      | required                      | `.apk`, or iOS simulator `.app`, `.app.zip`, `.zip` or `.tar.gz`. A glob picks the first match. |
| `steps`         |                               | Plain-English steps, one per line                                                               |
| `deep-links`    |                               | URLs or deep links, one per line                                                                |
| `platform`      | from `app-path`               | `ios` or `android`. `.apk` is Android; everything else is iOS                                   |
| `app-name`      | `<repo> iOS`/`<repo> Android` | Revyl app that stores the builds, created on the first run                                      |
| `app-id`        |                               | Existing Revyl app ID to use instead of `app-name`                                              |
| `device-model`  | Revyl's default               | Such as `iPhone 16` or `Pixel 8`                                                                |
| `os-version`    | newest for the model          | Such as `iOS 18.5`                                                                              |
| `launch-wait`   | `5`                           | Seconds to wait after the app opens before the first screenshot                                 |
| `comment`       | `true`                        | Post or update the PR comment                                                                   |
| `comment-key`   | `default`                     | One comment per key and platform; set it when two jobs screenshot the same platform             |
| `pr-number`     | the triggering PR             | PR to comment on, for `workflow_dispatch` or `push` runs                                        |
| `public-links`  | `true`                        | See [Who can see the screenshots](#who-can-see-the-screenshots)                                 |
| `fail-on-error` | `true`                        | Fail the job when a step fails or a link doesn't open. The comment is posted either way         |
| `idle-timeout`  | `300`                         | Seconds after which Revyl ends the session if the job dies before stopping it                   |
| `api-key`       | `REVYL_API_KEY` env           | Revyl API key                                                                                   |
| `github-token`  | `github.token`                | Token for the PR comment                                                                        |
| `backend-url`   |                               | Revyl backend override                                                                          |
| `cli-version`   | `latest`                      | Revyl CLI version                                                                               |

## Outputs

| Output            | Description                                               |
| ----------------- | --------------------------------------------------------- |
| `success`         | `true` when the app opened and every step and link worked |
| `session-id`      | Revyl device session ID                                   |
| `report-url`      | Session replay: video, steps and screenshots              |
| `build-id`        | Revyl build ID of the uploaded artifact                   |
| `app-id`          | Revyl app ID                                              |
| `comment-url`     | URL of the PR comment                                     |
| `screenshots`     | JSON array of `{label, kind, status, path, url}`          |
| `screenshots-dir` | Folder with the PNG files, for `actions/upload-artifact`  |

## Who can see the screenshots

With `public-links: true`, the default, the screenshots and the session replay
are published at unguessable links that anyone holding the link can open, so
they render in the PR comment for reviewers without a Revyl account. Anyone who
can read the PR can follow them. Don't use it for an app whose screens show
secrets or customer data, or on a public repository whose app you don't want
seen.

With `public-links: false`, nothing is published. The comment links the replay,
which opens only for members of your Revyl organization, and the screenshots
stay in `screenshots-dir`; upload them with `actions/upload-artifact` if you
want them on the run.

## Behaviour to know

- **Forks:** GitHub doesn't give pull requests from forks your secrets, so the
  step skips with a warning there.
- **The device is always stopped** when the step ends, including when it fails
  or the job is cancelled. If the runner dies, Revyl ends the session after
  `idle-timeout`.
- **Each run uploads a build** to the Revyl app, labelled with the commit, run
  and job. The app's builds are listed at [app.revyl.ai](https://app.revyl.ai).
- **Logs** show a live view link for the device while the step runs.

To run saved Revyl tests or workflows on the build instead, use
[`run-test`](../run-test/README.md) with the `build-id` output.
