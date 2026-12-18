import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ACTION_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..'
)
const API_KEYS_URL = 'https://auth.revyl.ai/account/api_keys'
const TRY_REVYL_URL =
  'https://revyl.com/?utm_source=github&utm_medium=pr_comment&utm_campaign=proof-action'
const FOOTER_LEAD = `Screenshots by Revyl proof of changes — [try Revyl free](${TRY_REVYL_URL})`
const CLI_INTENT =
  'revyl-gh-action/proof: prove a pull request build from its description and diff in GitHub Actions'
const MINUTE_MS = 60 * 1000
const MAX_PROMPT_BYTES = 250_000
const MAX_DESCRIPTION_CHARS = 20_000
const MAX_INSTRUCTIONS_CHARS = 4_000
const MAX_LISTED_FILES = 300
const MAX_PULL_REQUEST_FILE_PAGES = 30
const MAX_COMMENT_CHARS = 65_000
const REVYL_APP_REPORT_MARKER = '<!-- revyl:github:'
const PATCH_WITHHELD_PATTERNS = [
  /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|Podfile\.lock|Gemfile\.lock|Cargo\.lock|composer\.lock|Package\.resolved|gradle\.lockfile|poetry\.lock|uv\.lock)$/,
  /\.(min\.js|min\.css|map|snap)$/,
  /(^|\/)\.env(\.[^/]*)?$/,
  /\.(pem|key|p8|p12|pfx|jks|keystore|mobileprovision)$/,
  /(^|\/)(google-services\.json|GoogleService-Info\.plist)$/
]

const CLI_TIMEOUT_MS = {
  upload: 30 * MINUTE_MS,
  start: 5 * MINUTE_MS,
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
  const fromJson =
    json?.error?.message || json?.error || json?.detail || json?.message
  const text =
    typeof fromJson === 'string' ? fromJson : result.stderr || result.stdout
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
      'The cli-version input must be latest or a version such as 0.3.54.'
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
  return { ios: 'iOS', android: 'Android' }[platform] || 'app'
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

async function githubRequest(token, method, url, body) {
  const response = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
      'User-Agent': 'revyl-gh-action-proof'
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30 * 1000)
  })
  if (!response.ok) {
    const text = await response.text()
    const hint =
      response.status === 403 || response.status === 404
        ? ' Give the job permissions: contents: read and pull-requests: write.'
        : ''
    throw new ActionError(
      `GitHub ${method} ${new URL(url).pathname} returned ${response.status}: ${text.slice(0, 300)}.${hint}`
    )
  }
  return response.json()
}

class PullRequest {
  constructor({ token, repository, number }) {
    this.token = token
    this.number = number
    const apiUrl = process.env.GITHUB_API_URL || 'https://api.github.com'
    this.pullUrl = `${apiUrl}/repos/${repository}/pulls/${number}`
    this.commentsUrl = `${apiUrl}/repos/${repository}/issues/${number}/comments`
  }

  async read() {
    return githubRequest(this.token, 'GET', this.pullUrl)
  }

  async readFiles() {
    const files = []
    for (let page = 1; page <= MAX_PULL_REQUEST_FILE_PAGES; page += 1) {
      const batch = await githubRequest(
        this.token,
        'GET',
        `${this.pullUrl}/files?per_page=100&page=${page}`
      )
      files.push(...batch)
      if (batch.length < 100) break
    }
    return files
  }

  async readComments() {
    const comments = []
    for (let page = 1; page <= 30; page += 1) {
      const batch = await githubRequest(
        this.token,
        'GET',
        `${this.commentsUrl}?per_page=100&page=${page}`
      )
      comments.push(...batch)
      if (batch.length < 100) break
    }
    return comments
  }

  async upsertComment(marker, body) {
    const existing = (await this.readComments()).find(comment =>
      comment.body?.startsWith(marker)
    )
    if (existing) {
      const updated = await githubRequest(this.token, 'PATCH', existing.url, {
        body
      })
      return updated.html_url
    }
    const created = await githubRequest(this.token, 'POST', this.commentsUrl, {
      body
    })
    return created.html_url
  }
}

function hasRevylAppProof(text) {
  return (
    typeof text === 'string' &&
    text.includes(REVYL_APP_REPORT_MARKER) &&
    text.includes('Proof of changes')
  )
}

function isPatchWithheld(filename) {
  return PATCH_WITHHELD_PATTERNS.some(pattern => pattern.test(filename))
}

function buildProofPrompt({ pull, files, repository, instructions }) {
  const description = (pull.body || '').trim()
  const header = [
    `Prove the change in pull request ${repository}#${pull.number} on the build this run names.`,
    '',
    `Title: ${pull.title}`,
    `Head commit: ${pull.head?.sha}; base branch: ${pull.base?.ref}.`,
    '',
    '## Pull request description',
    '',
    description
      ? description.length > MAX_DESCRIPTION_CHARS
        ? `${description.slice(0, MAX_DESCRIPTION_CHARS)}\n\n(The description is cut at ${MAX_DESCRIPTION_CHARS} characters.)`
        : description
      : '(No description.)',
    ''
  ]
  if (instructions) {
    header.push('## How to reach the change', '', instructions, '')
  }
  const additions = files.reduce((sum, file) => sum + (file.additions || 0), 0)
  const deletions = files.reduce((sum, file) => sum + (file.deletions || 0), 0)
  header.push(
    '## Changed files',
    '',
    `${files.length} ${files.length === 1 ? 'file' : 'files'} changed, +${additions} -${deletions}.`,
    ''
  )
  for (const file of files.slice(0, MAX_LISTED_FILES)) {
    header.push(
      `- ${file.status} ${file.filename} (+${file.additions} -${file.deletions})`
    )
  }
  if (files.length > MAX_LISTED_FILES) {
    header.push(`- … and ${files.length - MAX_LISTED_FILES} more files`)
  }
  header.push('', '## Diff', '')

  let prompt = `${header.join('\n')}\n`
  const withheld = []
  const omitted = []
  let included = 0
  for (const file of files) {
    if (!file.patch) {
      omitted.push(file.filename)
      continue
    }
    if (isPatchWithheld(file.filename)) {
      withheld.push(file.filename)
      continue
    }
    const fromName = file.previous_filename || file.filename
    const longestBacktickRun = Math.max(
      0,
      ...(file.patch.match(/`+/g) || []).map(run => run.length)
    )
    const fence = '`'.repeat(Math.max(3, longestBacktickRun + 1))
    const section = `${fence}diff\ndiff --git a/${fromName} b/${file.filename}\n${file.patch}\n${fence}\n\n`
    if (
      Buffer.byteLength(prompt + section, 'utf8') >
      MAX_PROMPT_BYTES - 2_000
    ) {
      omitted.push(file.filename)
      continue
    }
    prompt += section
    included += 1
  }
  const notes = []
  if (withheld.length > 0) {
    notes.push(
      `Patches not sent (lockfiles, generated or credential files): ${withheld.slice(0, 50).join(', ')}${withheld.length > 50 ? ', …' : ''}.`
    )
  }
  if (omitted.length > 0) {
    notes.push(
      `Patches not included (binary, too large for GitHub to show, or past the ${Math.round(MAX_PROMPT_BYTES / 1000)} KB prompt limit): ${omitted.slice(0, 50).join(', ')}${omitted.length > 50 ? ', …' : ''}.`
    )
  }
  if (notes.length > 0) prompt += `${notes.join('\n')}\n`
  return { prompt, included, withheld, omitted }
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

async function uploadBuild({ cli, appPath, platform, repository, commit }) {
  let appId = readInput('app-id')
  if (!appId) {
    const repoName = repository.split('/').pop() || 'app'
    const appName =
      readInput('app-name') || `${repoName} ${platformLabel(platform)}`
    appId = await findOrCreateApp(cli, appName, platform)
  }
  setOutput('app-id', appId)
  const run = process.env.GITHUB_RUN_ID || String(Date.now())
  const attempt = process.env.GITHUB_RUN_ATTEMPT || '1'
  const job = (process.env.GITHUB_JOB || 'job').replace(/[^A-Za-z0-9._-]/g, '-')
  const upload = await cli.runJson(
    [
      'build',
      'upload',
      '--file',
      appPath,
      '--app',
      appId,
      '--version',
      `${commit.slice(0, 7)}-${run}.${attempt}-${job}`
    ],
    `Uploading ${path.basename(appPath)}`,
    CLI_TIMEOUT_MS.upload
  )
  const buildId = upload.build?.build_id
  if (!buildId) throw new ActionError('The upload returned no build ID.')
  console.log(`Uploaded ${path.basename(appPath)} as build ${buildId}.`)
  return buildId
}

function renderRunningComment({ marker, commit, runUrl, workflowRunUrl }) {
  return [
    marker,
    '#### Proof of changes',
    '',
    `Revyl is proving \`${commit}\` on a cloud device. This comment updates with screenshots and a verdict when the proof ends.`,
    '',
    [
      runUrl ? `[Follow the proof in Revyl](${runUrl})` : '',
      workflowRunUrl ? `[Workflow run](${workflowRunUrl})` : ''
    ]
      .filter(Boolean)
      .join(' · '),
    '',
    `<sub>${FOOTER_LEAD}. Each run updates this comment.</sub>`
  ].join('\n')
}

const VERDICT_LABELS = {
  passed: '✅ Passed',
  failed: '❌ Found a problem',
  inconclusive: "⚠️ Couldn't verify"
}

function renderFinalComment({
  marker,
  commit,
  verdict,
  score,
  writeUp,
  problem,
  runUrl,
  workflowRunUrl
}) {
  const lines = [marker]
  if (writeUp) {
    const verdictLabel = VERDICT_LABELS[verdict] || verdict
    const scoreLabel = score !== '' ? ` · verification ${score}/5` : ''
    lines.push(
      `#### Proof of changes for \`${commit}\`: ${verdictLabel}${scoreLabel}`,
      ''
    )
    lines.push(
      writeUp.length > MAX_COMMENT_CHARS
        ? `${writeUp.slice(0, MAX_COMMENT_CHARS)}\n\n…`
        : writeUp
    )
  } else {
    lines.push('#### Proof of changes', '', `> **Problem:** ${problem}`)
  }
  lines.push('')
  const links = [
    runUrl ? `[See full proof run](${runUrl})` : '',
    workflowRunUrl ? `[Workflow run](${workflowRunUrl})` : ''
  ].filter(Boolean)
  lines.push(
    `<sub>${FOOTER_LEAD}.${links.length ? ` ${links.join(' · ')}.` : ''} Each run updates this comment.</sub>`
  )
  return lines.join('\n')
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
      setOutput('skipped', 'true')
      return
    }
    throw new ActionError(
      `REVYL_API_KEY is not set. A person on the team creates a Revyl API key at ${API_KEYS_URL} and saves it as a repository secret named REVYL_API_KEY; the workflow passes it with env: REVYL_API_KEY: \${{ secrets.REVYL_API_KEY }}.`
    )
  }

  const repository = process.env.GITHUB_REPOSITORY || ''
  const pullRequestNumber = resolvePullRequestNumber(event)
  if (!pullRequestNumber || !repository) {
    throw new ActionError(
      'Proof needs a pull request: run it on pull_request, or set pr-number.'
    )
  }
  const token = readInput('github-token')
  if (!token) throw new ActionError('The github-token input is empty.')
  const postComment = readBooleanInput('comment')
  const skipIfAppProof = readBooleanInput('skip-if-app-proof')
  const failOnError = readBooleanInput('fail-on-error')
  const timeoutMinutes = readInput('timeout-minutes')
  if (!/^[0-9]+$/.test(timeoutMinutes) || Number(timeoutMinutes) < 1) {
    throw new ActionError(
      'The timeout-minutes input must be a whole number of minutes.'
    )
  }
  const instructions = readInput('instructions')
  if (instructions.length > MAX_INSTRUCTIONS_CHARS) {
    throw new ActionError(
      `The instructions input is longer than ${MAX_INSTRUCTIONS_CHARS} characters.`
    )
  }
  const buildIdInput = readInput('build-id')
  const appPathInput = readInput('app-path')
  if (Boolean(buildIdInput) === Boolean(appPathInput)) {
    throw new ActionError(
      'Set exactly one of build-id (a Revyl build, such as the upload-build output) or app-path (a build file to upload).'
    )
  }
  if (buildIdInput && !/^[0-9a-fA-F-]{36}$/.test(buildIdInput)) {
    throw new ActionError('The build-id input must be a Revyl build ID.')
  }

  const pullRequest = new PullRequest({
    token,
    repository,
    number: pullRequestNumber
  })
  const pull = await pullRequest.read()
  if (skipIfAppProof) {
    const comments = await pullRequest.readComments()
    if (
      hasRevylAppProof(pull.body) ||
      comments.some(comment => hasRevylAppProof(comment.body))
    ) {
      logNotice(
        'Skipped: the Revyl GitHub App already proves this pull request (its Proof of changes report is on the PR). Set skip-if-app-proof: false to run anyway.'
      )
      setOutput('skipped', 'true')
      return
    }
  }
  const files = await pullRequest.readFiles()
  const commit = String(pull.head?.sha || process.env.GITHUB_SHA || '')

  let platform = readInput('platform').toLowerCase()
  let appPath = ''
  if (appPathInput) {
    appPath = resolveAppPath(appPathInput)
    platform ||= inferPlatform(appPath)
  }
  if (platform && platform !== 'ios' && platform !== 'android') {
    throw new ActionError('The platform input must be ios or android.')
  }
  const commentKey = readInput('comment-key') || platform || 'default'
  if (!/^[A-Za-z0-9._-]+$/.test(commentKey)) {
    throw new ActionError(
      'The comment-key input may hold only letters, digits, dots, dashes and underscores.'
    )
  }
  const marker = `<!-- revyl-proof key=${commentKey} -->`

  const workDir = path.join(
    process.env.RUNNER_TEMP || fs.mkdtempSync('/tmp/revyl-'),
    `revyl-proof-${commentKey}`
  )
  fs.rmSync(workDir, { recursive: true, force: true })
  fs.mkdirSync(workDir, { recursive: true })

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

  let buildId = buildIdInput
  if (appPath) {
    console.log('::group::Upload the build to Revyl')
    buildId = await uploadBuild({ cli, appPath, platform, repository, commit })
    console.log('::endgroup::')
  }
  setOutput('build-id', buildId)

  const { prompt, included, withheld, omitted } = buildProofPrompt({
    pull,
    files,
    repository,
    instructions
  })
  const promptPath = path.join(workDir, 'proof-prompt.md')
  fs.writeFileSync(promptPath, prompt)
  console.log(
    `Prompt: ${Buffer.byteLength(prompt, 'utf8')} bytes, the description and ${included} of ${files.length} file patches (${withheld.length} withheld, ${omitted.length} not included).`
  )

  console.log('::group::Start the proof')
  const started = await cli.runJson(
    [
      'agent',
      'run',
      '--template',
      'proof',
      '--input',
      `build_id=${buildId}`,
      '--prompt-file',
      promptPath,
      '--no-wait',
      '--intent',
      CLI_INTENT
    ],
    'Starting the proof',
    CLI_TIMEOUT_MS.start
  )
  const runId = started.agent_run_id
  if (!runId)
    throw new ActionError('The proof started without an agent run ID.')
  const runUrl = started.agent_run_url || ''
  setOutput('run-id', runId)
  setOutput('run-url', runUrl)
  console.log(`Proof run ${runId}: ${runUrl}`)
  console.log('::endgroup::')

  const workflowRunUrl = process.env.GITHUB_RUN_ID
    ? `${process.env.GITHUB_SERVER_URL || 'https://github.com'}/${repository}/actions/runs/${process.env.GITHUB_RUN_ID}`
    : ''
  if (postComment) {
    await pullRequest.upsertComment(
      marker,
      renderRunningComment({
        marker,
        commit: commit.slice(0, 7),
        runUrl,
        workflowRunUrl
      })
    )
  }

  const onSignal = signal => {
    logWarning(`Received ${signal}; stopping proof run ${runId}.`)
    cli.run(['agent', 'stop', runId, '--json']).finally(() => process.exit(1))
  }
  process.once('SIGINT', onSignal)
  process.once('SIGTERM', onSignal)

  console.log('::group::Wait for the proof')
  const waited = await cli.run(
    ['agent', 'wait', runId, '--wait-timeout', `${timeoutMinutes}m`, '--json'],
    (Number(timeoutMinutes) + 2) * MINUTE_MS
  )
  const finalRun = await cli.runJson(
    ['agent', 'get', runId],
    'Reading the proof run'
  )
  const finished = Boolean(finalRun.finished_at)
  process.removeListener('SIGINT', onSignal)
  process.removeListener('SIGTERM', onSignal)
  console.log(`Proof run ${runId}: ${finalRun.agent_run_status}.`)
  console.log('::endgroup::')

  const output = finalRun.agent_run_output || null
  const verdict = output?.change_verdict || ''
  const verdictReason = output?.change_verdict_reason || ''
  const score = output?.verification_score ?? ''
  setOutput('verdict', verdict)
  setOutput('verdict-reason', verdictReason)
  setOutput('verification-score', String(score))

  let problem = ''
  if (!finished) {
    problem =
      waited.code === 124
        ? `The proof was still running after ${timeoutMinutes} minutes; it keeps going in Revyl.`
        : `Waiting for the proof failed: ${cliErrorText(waited)}`
  } else if (!output) {
    problem = `The proof run ended ${finalRun.agent_run_status} without a write-up${finalRun.agent_run_error_message ? `: ${finalRun.agent_run_error_message}` : '.'}`
  }

  const body = renderFinalComment({
    marker,
    commit: commit.slice(0, 7),
    verdict,
    score,
    writeUp: output?.write_up_markdown || '',
    problem,
    runUrl,
    workflowRunUrl
  })
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${body}\n`)
  }
  if (postComment) {
    const commentUrl = await pullRequest.upsertComment(marker, body)
    setOutput('comment-url', commentUrl)
    console.log(`PR comment: ${commentUrl}`)
  }

  if (problem) {
    if (failOnError) throw new ActionError(problem)
    logWarning(problem)
    return
  }
  const summary = `Proof verdict: ${verdict}${score !== '' ? ` (verification ${score}/5)` : ''}${verdictReason ? `. ${verdictReason}` : '.'}`
  if (verdict === 'failed') {
    if (failOnError) throw new ActionError(summary)
    logWarning(summary)
  } else if (verdict === 'inconclusive') {
    logWarning(summary)
  } else {
    logNotice(summary)
  }
}

run().catch(error => {
  logError(
    error instanceof ActionError ? error.message : error.stack || String(error)
  )
  process.exitCode = 1
})
