import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ACTION_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..'
)
const DOCS_URL =
  'https://github.com/RevylAI/revyl-gh-action/tree/main/pr-screenshots'
const API_KEYS_URL = 'https://auth.revyl.ai/account/api_keys'
const CLI_INTENT =
  'revyl-gh-action/pr-screenshots: boot the pull request build on a cloud device and screenshot it'
const SCREENSHOTS_PER_ROW = 3
const MAX_CAPTION_CHARS = 90
const MINUTE_MS = 60 * 1000

const CLI_TIMEOUT_MS = {
  upload: 30 * MINUTE_MS,
  start: 10 * MINUTE_MS,
  instruction: 5 * MINUTE_MS,
  stop: 2 * MINUTE_MS,
  other: 2 * MINUTE_MS
}

class ActionError extends Error {}

function readInput(name) {
  return (
    process.env[`INPUT_${name.replace(/ /g, '_').toUpperCase()}`] ?? ''
  ).trim()
}

function readBooleanInput(name) {
  const value = readInput(name).toLowerCase()
  if (value === 'true' || value === 'false') return value === 'true'
  throw new ActionError(`The ${name} input must be true or false.`)
}

function readWholeSecondsInput(name) {
  const value = readInput(name)
  if (!/^[0-9]+$/.test(value)) {
    throw new ActionError(
      `The ${name} input must be a whole number of seconds.`
    )
  }
  return Number(value)
}

function readLinesInput(name) {
  return readInput(name)
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(line => line !== '' && !line.startsWith('#'))
}

function escapeCommandData(text) {
  return String(text)
    .replace(/%/g, '%25')
    .replace(/\r/g, '%0D')
    .replace(/\n/g, '%0A')
}

function logError(message) {
  console.log(`::error::${escapeCommandData(message)}`)
}

function logWarning(message) {
  console.log(`::warning::${escapeCommandData(message)}`)
}

function logNotice(message) {
  console.log(`::notice::${escapeCommandData(message)}`)
}

function setOutput(name, value) {
  const outputFile = process.env.GITHUB_OUTPUT
  if (!outputFile) return
  const delimiter = `revyl_${Math.random().toString(36).slice(2)}`
  fs.appendFileSync(
    outputFile,
    `${name}<<${delimiter}\n${value}\n${delimiter}\n`
  )
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function parseJsonObject(text) {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start === -1 || end < start) return null
  try {
    return JSON.parse(text.slice(start, end + 1))
  } catch {
    return null
  }
}

function runProcess(command, args, { env, cwd, timeoutMs }) {
  return new Promise(resolve => {
    const child = spawn(command, args, {
      env,
      cwd,
      stdio: ['ignore', 'pipe', 'pipe']
    })
    let stdout = ''
    let stderr = ''
    let timedOut = false
    child.stdout.on('data', chunk => {
      stdout += chunk
    })
    child.stderr.on('data', chunk => {
      stderr += chunk
    })
    const timer = setTimeout(() => {
      timedOut = true
      child.kill('SIGTERM')
    }, timeoutMs)
    child.on('error', error => {
      clearTimeout(timer)
      resolve({ code: 1, stdout, stderr: `${stderr}${error.message}` })
    })
    child.on('close', code => {
      clearTimeout(timer)
      resolve({
        code: timedOut ? 124 : (code ?? 1),
        stdout,
        stderr: timedOut
          ? `${stderr}\nTimed out after ${Math.round(timeoutMs / 1000)}s`
          : stderr
      })
    })
  })
}

function cliErrorText(result) {
  const json = parseJsonObject(result.stdout)
  const fromJson = json?.error || json?.detail || json?.message
  const text = fromJson || result.stderr || result.stdout
  return String(text)
    .replace(/\x1B\[[0-9;?]*[A-Za-z]/g, '')
    .trim()
    .split('\n')
    .slice(-6)
    .join(' ')
}

class RevylCli {
  constructor({ cliPath, env, workDir }) {
    this.cliPath = cliPath
    this.env = env
    this.workDir = workDir
  }

  async run(args, timeoutMs = CLI_TIMEOUT_MS.other) {
    const result = await runProcess(this.cliPath, args, {
      env: this.env,
      cwd: this.workDir,
      timeoutMs
    })
    return { ...result, json: parseJsonObject(result.stdout) }
  }

  async runJson(args, description, timeoutMs) {
    const result = await this.run([...args, '--json'], timeoutMs)
    if (result.code !== 0 || !result.json) {
      throw new ActionError(`${description} failed: ${cliErrorText(result)}`)
    }
    return result.json
  }
}

async function downloadCli(version, workDir) {
  if (!/^(latest|v?[0-9]+\.[0-9]+\.[0-9]+)$/.test(version)) {
    throw new ActionError(
      'The cli-version input must be latest or a version such as 0.3.39.'
    )
  }
  const osName = { linux: 'linux', darwin: 'darwin' }[process.platform]
  const arch = { x64: 'amd64', arm64: 'arm64' }[process.arch]
  if (!osName || !arch) {
    throw new ActionError(
      `Runs on Linux and macOS runners (x64 or arm64); this runner is ${process.platform} ${process.arch}.`
    )
  }
  const result = await runProcess(
    'bash',
    [
      path.join(ACTION_ROOT, 'scripts', 'download-cli.sh'),
      '--os',
      osName,
      '--arch',
      arch,
      '--version',
      version,
      '--output-dir',
      path.join(workDir, 'cli')
    ],
    { env: process.env, cwd: workDir, timeoutMs: 5 * MINUTE_MS }
  )
  process.stderr.write(result.stderr)
  if (result.code !== 0) {
    throw new ActionError(`Downloading the Revyl CLI failed: ${result.stderr}`)
  }
  return result.stdout.trim().split('\n').pop()
}

function resolveAppPath(pattern) {
  if (!pattern) throw new ActionError('The app-path input is required.')
  const workspace = process.env.GITHUB_WORKSPACE || process.cwd()
  if (!/[*?[{]/.test(pattern)) {
    const resolved = path.resolve(workspace, pattern)
    if (!fs.existsSync(resolved)) {
      throw new ActionError(
        `app-path ${pattern} does not exist. Build the app earlier in the job, or download its artifact, and pass the path to the .apk or iOS simulator .app.`
      )
    }
    return resolved
  }
  const matches = fs
    .globSync(pattern, { cwd: workspace })
    .filter(match => !/\.app[\\/]/.test(match))
    .sort()
  if (matches.length === 0) {
    throw new ActionError(`app-path ${pattern} matched no files.`)
  }
  if (matches.length > 1) {
    logNotice(`app-path matched ${matches.length} files; using ${matches[0]}.`)
  }
  return path.resolve(workspace, matches[0])
}

function inferPlatform(appPath) {
  const lower = appPath.toLowerCase().replace(/[\\/]+$/, '')
  return lower.endsWith('.apk') || lower.endsWith('.aab') ? 'android' : 'ios'
}

function platformLabel(platform) {
  return platform === 'ios' ? 'iOS' : 'Android'
}

function readEventPayload() {
  const eventPath = process.env.GITHUB_EVENT_PATH
  if (!eventPath || !fs.existsSync(eventPath)) return {}
  try {
    return JSON.parse(fs.readFileSync(eventPath, 'utf8'))
  } catch {
    return {}
  }
}

function resolvePullRequestNumber(event) {
  const explicit = readInput('pr-number')
  if (explicit) {
    if (!/^[0-9]+$/.test(explicit)) {
      throw new ActionError('The pr-number input must be a number.')
    }
    return Number(explicit)
  }
  if (event.pull_request?.number) return event.pull_request.number
  if (event.issue?.pull_request && event.issue.number) return event.issue.number
  return null
}

function isForkPullRequest(event) {
  const head = event.pull_request?.head?.repo?.full_name
  const base = event.repository?.full_name
  return Boolean(head && base && head !== base)
}

function shortCommit(event) {
  return (
    event.pull_request?.head?.sha ||
    process.env.GITHUB_SHA ||
    'local'
  ).slice(0, 7)
}

function buildVersionLabel(event) {
  const run = process.env.GITHUB_RUN_ID || String(Date.now())
  const attempt = process.env.GITHUB_RUN_ATTEMPT || '1'
  const job = (process.env.GITHUB_JOB || 'job').replace(/[^A-Za-z0-9._-]/g, '-')
  return `${shortCommit(event)}-${run}.${attempt}-${job}`
}

async function findOrCreateApp(cli, name, platform) {
  const listed = await cli.runJson(
    ['app', 'list', '--platform', platform, '--search', name],
    'Listing Revyl apps'
  )
  const wanted = name.toLowerCase()
  const existing = (listed.apps || []).find(
    app => String(app.name).toLowerCase() === wanted
  )
  if (existing) return existing.id
  const created = await cli.runJson(
    ['app', 'create', '--name', name, '--platform', platform],
    `Creating the Revyl app "${name}"`
  )
  console.log(`Created Revyl app "${name}" (${created.id}).`)
  return created.id
}

function captionFor(shot) {
  if (shot.kind === 'launch') return 'App opened'
  const text =
    shot.text.length > MAX_CAPTION_CHARS
      ? `${shot.text.slice(0, MAX_CAPTION_CHARS - 1)}…`
      : shot.text
  const prefix = shot.kind === 'step' ? `Step ${shot.index}` : 'Link'
  return `${prefix}: ${text}`
}

function escapeMarkdown(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/\|/g, '&#124;')
    .replace(/[\r\n]+/g, ' ')
    .replace(/([\\`*_[\]~])/g, '\\$1')
}

function renderScreenshotTable(shots) {
  const rows = []
  const pad = cells =>
    [...cells, ...Array(SCREENSHOTS_PER_ROW - cells.length).fill(' ')].join(
      ' | '
    )
  for (let start = 0; start < shots.length; start += SCREENSHOTS_PER_ROW) {
    const row = shots.slice(start, start + SCREENSHOTS_PER_ROW)
    const captions = row.map(shot => {
      const mark = shot.status === 'failed' ? ' ❌' : ''
      return `${escapeMarkdown(captionFor(shot))}${mark}`
    })
    rows.push(`| ${pad(captions)} |`)
    if (start === 0) rows.push(`|${' --- |'.repeat(SCREENSHOTS_PER_ROW)}`)
    const images = row.map(shot =>
      shot.url
        ? `<img src="${shot.url}" width="240" alt="${escapeMarkdown(captionFor(shot))}">`
        : '_not published_'
    )
    rows.push(`| ${pad(images)} |`)
  }
  return rows.join('\n')
}

function renderComment(report) {
  const lines = [report.marker]
  const verdict = report.success
    ? 'opened, and every step worked'
    : 'had a problem'
  lines.push(
    `### Revyl: ${platformLabel(report.platform)} build of \`${report.commit}\` ${verdict}`
  )
  lines.push('')
  const device = [report.deviceModel, report.osVersion]
    .filter(Boolean)
    .join(', ')
  const facts = [`Ran on ${escapeMarkdown(device || 'a Revyl cloud device')}`]
  if (report.reportUrl) {
    facts.push(`[Watch the session replay](${report.reportUrl})`)
  }
  if (report.runUrl) facts.push(`[Workflow run](${report.runUrl})`)
  lines.push(facts.join(' · '))
  lines.push('')

  for (const error of report.errors) {
    lines.push(`> **Problem:** ${escapeMarkdown(error)}`)
  }
  if (report.errors.length > 0) lines.push('')

  const captured = report.shots.filter(shot => shot.path)
  if (captured.length > 0 && report.publicLinks) {
    lines.push(renderScreenshotTable(captured))
    lines.push('')
  } else if (captured.length > 0) {
    lines.push(
      `${captured.length} screenshots are private to your Revyl organization: open the session replay, or upload the job's screenshots-dir output.`
    )
    lines.push('')
  }

  const outcomes = report.shots.filter(shot => shot.kind !== 'launch')
  if (outcomes.length > 0) {
    lines.push('<details><summary>Steps and links</summary>')
    lines.push('')
    for (const shot of outcomes) {
      const mark = { passed: '✅', failed: '❌', skipped: '⏭️' }[shot.status]
      const detail = shot.detail ? `: ${escapeMarkdown(shot.detail)}` : ''
      lines.push(`- ${mark} ${escapeMarkdown(captionFor(shot))}${detail}`)
    }
    lines.push('')
    lines.push('</details>')
    lines.push('')
  }

  lines.push(
    `<sub>Posted by [Revyl PR Screenshots](${DOCS_URL}). The device session has ended. Each run updates this comment.</sub>`
  )
  return lines.join('\n')
}

async function githubRequest(token, method, url, body) {
  const response = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
      'User-Agent': 'revyl-gh-action-pr-screenshots'
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30 * 1000)
  })
  if (!response.ok) {
    const text = await response.text()
    const hint =
      response.status === 403 || response.status === 404
        ? ' Give the job permissions: pull-requests: write.'
        : ''
    throw new ActionError(
      `GitHub ${method} ${new URL(url).pathname} returned ${response.status}: ${text.slice(0, 300)}.${hint}`
    )
  }
  return response.json()
}

async function upsertPullRequestComment({
  token,
  repository,
  number,
  marker,
  body
}) {
  const apiUrl = process.env.GITHUB_API_URL || 'https://api.github.com'
  const commentsUrl = `${apiUrl}/repos/${repository}/issues/${number}/comments`
  for (let page = 1; page <= 30; page += 1) {
    const comments = await githubRequest(
      token,
      'GET',
      `${commentsUrl}?per_page=100&page=${page}`
    )
    const existing = comments.find(comment => comment.body?.startsWith(marker))
    if (existing) {
      const updated = await githubRequest(token, 'PATCH', existing.url, {
        body
      })
      return updated.html_url
    }
    if (comments.length < 100) break
  }
  const created = await githubRequest(token, 'POST', commentsUrl, { body })
  return created.html_url
}

async function captureScreenshot(cli, sessionId, shot, screenshotsDir) {
  const suffix = shot.index ? `-${shot.index}` : ''
  const fileName = `${String(shot.order).padStart(2, '0')}-${shot.kind}${suffix}.png`
  const filePath = path.join(screenshotsDir, fileName)
  const result = await cli.run([
    'device',
    'screenshot',
    '-s',
    sessionId,
    '--out',
    filePath,
    '--json'
  ])
  if (result.code !== 0 || !fs.existsSync(filePath)) {
    shot.detail = [shot.detail, `screenshot failed: ${cliErrorText(result)}`]
      .filter(Boolean)
      .join('; ')
    return
  }
  shot.path = filePath
}

async function stopDevice(cli, sessionId) {
  const result = await cli.run(
    ['device', 'stop', '-s', sessionId, '--wait', '--json'],
    CLI_TIMEOUT_MS.stop
  )
  const status = result.json?.status
  if (result.code !== 0 || status === 'failed') {
    logWarning(
      `Stopping device session ${sessionId} failed: ${cliErrorText(result)}. Revyl ends it after idle-timeout.`
    )
    return
  }
  console.log(`Device session ${sessionId}: ${status || 'stopped'}.`)
}

async function exerciseApp({
  cli,
  sessionId,
  report,
  screenshotsDir,
  steps,
  deepLinks,
  launchWaitSeconds
}) {
  let order = 1
  await sleep(launchWaitSeconds * 1000)
  const launch = { order: order++, kind: 'launch', text: '', status: 'passed' }
  report.shots.push(launch)
  await captureScreenshot(cli, sessionId, launch, screenshotsDir)
  if (!launch.path) {
    launch.status = 'failed'
    report.errors.push('No screenshot of the opened app could be taken.')
  }

  let stepFailed = false
  for (const [position, text] of steps.entries()) {
    const shot = { order: order++, kind: 'step', index: position + 1, text }
    report.shots.push(shot)
    if (stepFailed) {
      shot.status = 'skipped'
      shot.detail = 'an earlier step failed'
      continue
    }
    console.log(`Step ${position + 1}: ${text}`)
    const result = await cli.run(
      ['device', 'instruction', text, '-s', sessionId, '--json'],
      CLI_TIMEOUT_MS.instruction
    )
    const passed = result.code === 0 && result.json?.success === true
    shot.status = passed ? 'passed' : 'failed'
    shot.detail =
      result.json?.step_output?.status_reason ||
      (passed ? '' : cliErrorText(result))
    console.log(`  ${shot.status}: ${shot.detail}`)
    if (!passed) {
      stepFailed = true
      report.errors.push(`Step ${position + 1} failed: ${text}`)
    }
    await captureScreenshot(cli, sessionId, shot, screenshotsDir)
  }

  for (const [position, url] of deepLinks.entries()) {
    const shot = {
      order: order++,
      kind: 'link',
      index: position + 1,
      text: url
    }
    report.shots.push(shot)
    console.log(`Link ${position + 1}: ${url}`)
    const result = await cli.run([
      'device',
      'navigate',
      '--url',
      url,
      '-s',
      sessionId,
      '--json'
    ])
    shot.status = result.code === 0 ? 'passed' : 'failed'
    if (shot.status === 'failed') {
      shot.detail = cliErrorText(result)
      report.errors.push(`Could not open ${url}`)
    }
    await sleep(2000)
    await captureScreenshot(cli, sessionId, shot, screenshotsDir)
  }
}

async function run() {
  const event = readEventPayload()
  const apiKey =
    readInput('api-key') || (process.env.REVYL_API_KEY ?? '').trim()
  if (!apiKey) {
    if (isForkPullRequest(event)) {
      logWarning(
        'Skipped: GitHub does not give pull requests from forks the REVYL_API_KEY secret.'
      )
      setOutput('success', 'false')
      return
    }
    throw new ActionError(
      `REVYL_API_KEY is not set. A person on the team creates a Revyl API key at ${API_KEYS_URL} and saves it as a repository secret named REVYL_API_KEY; the workflow passes it with env: REVYL_API_KEY: \${{ secrets.REVYL_API_KEY }}.`
    )
  }

  const steps = readLinesInput('steps')
  const deepLinks = readLinesInput('deep-links')
  const postComment = readBooleanInput('comment')
  const publicLinks = readBooleanInput('public-links')
  const failOnError = readBooleanInput('fail-on-error')
  const launchWaitSeconds = readWholeSecondsInput('launch-wait')
  const idleTimeoutSeconds = readWholeSecondsInput('idle-timeout')
  const commentKey = readInput('comment-key') || 'default'
  if (!/^[A-Za-z0-9._-]+$/.test(commentKey)) {
    throw new ActionError(
      'The comment-key input may hold only letters, digits, dots, dashes and underscores.'
    )
  }
  const pullRequestNumber = resolvePullRequestNumber(event)
  const repository = process.env.GITHUB_REPOSITORY || ''

  const appPath = resolveAppPath(readInput('app-path'))
  const platform = (
    readInput('platform') || inferPlatform(appPath)
  ).toLowerCase()
  if (platform !== 'ios' && platform !== 'android') {
    throw new ActionError('The platform input must be ios or android.')
  }

  const workDir = path.join(
    process.env.RUNNER_TEMP || fs.mkdtempSync('/tmp/revyl-'),
    `revyl-pr-screenshots-${platform}-${commentKey}`
  )
  const screenshotsDir = path.join(workDir, 'screenshots')
  fs.rmSync(workDir, { recursive: true, force: true })
  fs.mkdirSync(screenshotsDir, { recursive: true })
  setOutput('screenshots-dir', screenshotsDir)

  const cliPath =
    process.env.REVYL_CLI_PATH ||
    (await downloadCli(readInput('cli-version') || 'latest', workDir))
  const cliEnv = {
    ...process.env,
    REVYL_API_KEY: apiKey,
    NO_COLOR: '1',
    TERM: 'dumb'
  }
  for (const key of Object.keys(cliEnv)) {
    if (key.startsWith('INPUT_')) delete cliEnv[key]
  }
  const backendUrl = readInput('backend-url')
  if (backendUrl) {
    if (
      !/^https?:\/\/[A-Za-z0-9.-]+(:[0-9]+)?(\/[A-Za-z0-9._~/-]*)?$/.test(
        backendUrl
      )
    ) {
      throw new ActionError('The backend-url input must be an http(s) URL.')
    }
    cliEnv.REVYL_BACKEND_URL = backendUrl
  }
  const cli = new RevylCli({ cliPath, env: cliEnv, workDir })

  const report = {
    marker: `<!-- revyl-pr-screenshots key=${commentKey} platform=${platform} -->`,
    platform,
    commit: shortCommit(event),
    runUrl: process.env.GITHUB_RUN_ID
      ? `${process.env.GITHUB_SERVER_URL || 'https://github.com'}/${repository}/actions/runs/${process.env.GITHUB_RUN_ID}`
      : '',
    publicLinks,
    shots: [],
    errors: [],
    success: false
  }

  console.log('::group::Upload the build to Revyl')
  let appId = readInput('app-id')
  if (!appId) {
    const repoName = repository.split('/').pop() || 'app'
    const appName =
      readInput('app-name') || `${repoName} ${platformLabel(platform)}`
    appId = await findOrCreateApp(cli, appName, platform)
  }
  setOutput('app-id', appId)
  const upload = await cli.runJson(
    [
      'build',
      'upload',
      '--file',
      appPath,
      '--app',
      appId,
      '--version',
      buildVersionLabel(event)
    ],
    `Uploading ${path.basename(appPath)}`,
    CLI_TIMEOUT_MS.upload
  )
  const buildId = upload.build?.build_id
  if (!buildId) throw new ActionError('The upload returned no build ID.')
  setOutput('build-id', buildId)
  console.log(`Uploaded ${path.basename(appPath)} as build ${buildId}.`)
  console.log('::endgroup::')

  console.log('::group::Start a cloud device')
  const startArgs = [
    'device',
    'start',
    '--platform',
    platform,
    '--build-version-id',
    buildId,
    '--timeout',
    String(idleTimeoutSeconds),
    '--no-open',
    '--intent',
    CLI_INTENT
  ]
  const deviceModel = readInput('device-model')
  const osVersion = readInput('os-version')
  if (deviceModel) startArgs.push('--device-model', deviceModel)
  if (osVersion) startArgs.push('--os-version', osVersion)
  const session = await cli.runJson(
    startArgs,
    'Starting the device',
    CLI_TIMEOUT_MS.start
  )
  const sessionId = session.session_id
  if (!sessionId) {
    throw new ActionError('The device started without a session ID.')
  }
  report.deviceModel = session.device_model
  report.osVersion = session.os_version
  setOutput('session-id', sessionId)
  console.log(
    `Session ${sessionId} on ${session.device_model} (${session.os_version}). Live view while it runs: ${session.viewer_url}`
  )
  console.log('::endgroup::')

  let stopped = false
  const stopOnce = async () => {
    if (stopped) return
    stopped = true
    await stopDevice(cli, sessionId)
  }
  const onSignal = signal => {
    logWarning(`Received ${signal}; stopping device session ${sessionId}.`)
    stopOnce().finally(() => process.exit(1))
  }
  process.once('SIGINT', onSignal)
  process.once('SIGTERM', onSignal)
  console.log('::group::Screenshot the app')
  try {
    await exerciseApp({
      cli,
      sessionId,
      report,
      screenshotsDir,
      steps,
      deepLinks,
      launchWaitSeconds
    })
  } finally {
    await stopOnce()
    process.removeListener('SIGINT', onSignal)
    process.removeListener('SIGTERM', onSignal)
    console.log('::endgroup::')
  }

  console.log('::group::Publish the screenshots and replay')
  if (publicLinks) {
    for (const shot of report.shots.filter(item => item.path)) {
      const published = await cli.run([
        'session',
        'publish',
        shot.path,
        '--session',
        sessionId,
        '--json'
      ])
      if (published.code === 0 && published.json?.public_url) {
        shot.url = published.json.public_url
      } else {
        logWarning(
          `Publishing ${path.basename(shot.path)} failed: ${cliErrorText(published)}`
        )
      }
    }
  }
  const shareArgs = ['session', 'share', sessionId, '--json']
  if (!publicLinks) shareArgs.push('--private')
  const share = await cli.run(shareArgs)
  report.reportUrl = share.json?.shareable_link || ''
  if (report.reportUrl) {
    console.log(`Session replay: ${report.reportUrl}`)
  } else {
    logWarning(
      `Creating the session replay link failed: ${cliErrorText(share)}`
    )
  }
  setOutput('report-url', report.reportUrl)
  console.log('::endgroup::')

  report.success = report.errors.length === 0
  setOutput('success', String(report.success))
  setOutput(
    'screenshots',
    JSON.stringify(
      report.shots.map(shot => ({
        label: captionFor(shot),
        kind: shot.kind,
        status: shot.status,
        path: shot.path || null,
        url: shot.url || null
      }))
    )
  )

  const body = renderComment(report)
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${body}\n`)
  }

  if (postComment && pullRequestNumber && repository) {
    const token = readInput('github-token')
    if (!token) throw new ActionError('The github-token input is empty.')
    const commentUrl = await upsertPullRequestComment({
      token,
      repository,
      number: pullRequestNumber,
      marker: report.marker,
      body
    })
    setOutput('comment-url', commentUrl)
    console.log(`PR comment: ${commentUrl}`)
  } else if (postComment) {
    logNotice(
      'No pull request to comment on, so the screenshots are in the job summary. Set pr-number for workflow_dispatch runs.'
    )
  }

  if (!report.success) {
    const message = report.errors.join(' ')
    if (failOnError) throw new ActionError(message)
    logWarning(message)
  }
}

run().catch(error => {
  logError(
    error instanceof ActionError ? error.message : error.stack || String(error)
  )
  setOutput('success', 'false')
  process.exitCode = 1
})
