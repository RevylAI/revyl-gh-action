

const MATCH_PARSE_TASK_ID_TASK_ID_PATTERN = /"task_id":"([^"]*)"/
const MATCH_PARSE_ERROR_ERROR_PATTERN = /"error":"([^"]*)"/
const TOTAL_MATCH_PARSE_WORKFLOW_METRICS_TOTAL_TESTS_PATTERN =
  /"total_tests":(\d+)/
const PASSED_MATCH_PARSE_WORKFLOW_METRICS_PASSED_TESTS_PATTERN =
  /"passed_tests":(\d+)/
const FAILED_MATCH_PARSE_WORKFLOW_METRICS_FAILED_TESTS_PATTERN =
  /"failed_tests":(\d+)/
/**
 * Tests for CLI-based execution mode in the GitHub Action.
 *
 * These tests verify the CLI integration logic including:
 * - Download URL construction for different platforms
 * - Command building with various flag combinations
 * - JSON output parsing
 * - Backend URL backward compatibility
 */

describe('CLI Integration', () => {
  describe('Download URL Construction', () => {
    /**
     * Helper to construct CLI download URL.
     *
     * @param {string} os - Operating system (linux, darwin, windows)
     * @param {string} arch - Architecture (amd64, arm64)
     * @param {string} version - CLI version (latest or specific version like v0.1.0)
     * @returns {string} The download URL
     */
    function buildDownloadUrl(os, arch, version) {
      const ext = os === 'windows' ? '.exe' : ''
      const binary = `revyl-${os}-${arch}${ext}`

      if (version === 'latest') {
        return `https://github.com/RevylAI/revyl-cli/releases/latest/download/${binary}`
      }
      return `https://github.com/RevylAI/revyl-cli/releases/download/${version}/${binary}`
    }

    it('constructs correct URL for latest version on linux-amd64', () => {
      const url = buildDownloadUrl('linux', 'amd64', 'latest')
      expect(url).toBe(
        'https://github.com/RevylAI/revyl-cli/releases/latest/download/revyl-linux-amd64'
      )
    })

    it('constructs correct URL for latest version on linux-arm64', () => {
      const url = buildDownloadUrl('linux', 'arm64', 'latest')
      expect(url).toBe(
        'https://github.com/RevylAI/revyl-cli/releases/latest/download/revyl-linux-arm64'
      )
    })

    it('constructs correct URL for latest version on darwin-amd64', () => {
      const url = buildDownloadUrl('darwin', 'amd64', 'latest')
      expect(url).toBe(
        'https://github.com/RevylAI/revyl-cli/releases/latest/download/revyl-darwin-amd64'
      )
    })

    it('constructs correct URL for latest version on darwin-arm64', () => {
      const url = buildDownloadUrl('darwin', 'arm64', 'latest')
      expect(url).toBe(
        'https://github.com/RevylAI/revyl-cli/releases/latest/download/revyl-darwin-arm64'
      )
    })

    it('constructs correct URL for specific version on darwin-arm64', () => {
      const url = buildDownloadUrl('darwin', 'arm64', 'v0.1.0')
      expect(url).toBe(
        'https://github.com/RevylAI/revyl-cli/releases/download/v0.1.0/revyl-darwin-arm64'
      )
    })

    it('adds .exe extension for windows', () => {
      const url = buildDownloadUrl('windows', 'amd64', 'latest')
      expect(url).toBe(
        'https://github.com/RevylAI/revyl-cli/releases/latest/download/revyl-windows-amd64.exe'
      )
    })

    it('constructs correct URL for specific version on windows', () => {
      const url = buildDownloadUrl('windows', 'amd64', 'v0.2.0')
      expect(url).toBe(
        'https://github.com/RevylAI/revyl-cli/releases/download/v0.2.0/revyl-windows-amd64.exe'
      )
    })
  })

  describe('JSON Output Parsing', () => {
    /**
     * Helper to parse task_id from CLI output.
     *
     * @param {string} output - CLI JSON output
     * @returns {string|null} The task ID or null if not found
     */
    function parseTaskId(output) {
      const match = output.match(MATCH_PARSE_TASK_ID_TASK_ID_PATTERN)
      return match ? match[1] : null
    }

    /**
     * Helper to parse error message from CLI output.
     *
     * @param {string} output - CLI JSON output
     * @returns {string|null} The error message or null if not found
     */
    function parseError(output) {
      const match = output.match(MATCH_PARSE_ERROR_ERROR_PATTERN)
      return match ? match[1] : null
    }

    /**
     * Helper to parse workflow metrics from CLI output.
     *
     * @param {string} output - CLI JSON output
     * @returns {Object} Object with total_tests, passed_tests, failed_tests
     */
    function parseWorkflowMetrics(output) {
      const totalMatch = output.match(TOTAL_MATCH_PARSE_WORKFLOW_METRICS_TOTAL_TESTS_PATTERN)
      const passedMatch = output.match(PASSED_MATCH_PARSE_WORKFLOW_METRICS_PASSED_TESTS_PATTERN)
      const failedMatch = output.match(FAILED_MATCH_PARSE_WORKFLOW_METRICS_FAILED_TESTS_PATTERN)

      return {
        total_tests: totalMatch ? parseInt(totalMatch[1]) : null,
        passed_tests: passedMatch ? parseInt(passedMatch[1]) : null,
        failed_tests: failedMatch ? parseInt(failedMatch[1]) : null
      }
    }
  })

  describe('Backend URL Override', () => {
    /**
     * Helper to build endpoint override env from backend-url input.
     *
     * @param {string} backendUrl - backend-url input
     * @returns {Object} environment overrides
     */
    function buildBackendEnv(backendUrl) {
      if (!backendUrl || backendUrl === 'https://backend.revyl.ai') return {}
      return { REVYL_BACKEND_URL: backendUrl }
    }

    it('sets override for staging URL', () => {
      expect(buildBackendEnv('https://backend-staging.revyl.ai')).toEqual({
        REVYL_BACKEND_URL: 'https://backend-staging.revyl.ai'
      })
    })

    it('sets override for localhost URL', () => {
      expect(buildBackendEnv('http://localhost:8000')).toEqual({
        REVYL_BACKEND_URL: 'http://localhost:8000'
      })
    })

    it('omits override for default production URL', () => {
      expect(buildBackendEnv('https://backend.revyl.ai')).toEqual({})
    })

    it('omits override when backend-url is empty', () => {
      expect(buildBackendEnv('')).toEqual({})
      expect(buildBackendEnv(undefined)).toEqual({})
    })
  })

  describe('Platform Detection', () => {
    /**
     * Helper to map runner.os to CLI os value.
     *
     * @param {string} runnerOs - GitHub runner OS (Linux, macOS, Windows)
     * @returns {string} CLI os value (linux, darwin, windows)
     */
    function mapOs(runnerOs) {
      const mapping = {
        Linux: 'linux',
        macOS: 'darwin',
        Windows: 'windows'
      }
      if (!mapping[runnerOs]) {
        throw new Error(`Unsupported runner.os: ${runnerOs}`)
      }
      return mapping[runnerOs]
    }

    /**
     * Helper to map runner.arch to CLI arch value.
     *
     * @param {string} runnerArch - GitHub runner arch (X64, ARM64, or act-compatible lowercase variants)
     * @returns {string} CLI arch value (amd64, arm64)
     */
    function mapArch(runnerArch) {
      const mapping = {
        X64: 'amd64',
        x64: 'amd64',
        AMD64: 'amd64',
        amd64: 'amd64',
        ARM64: 'arm64',
        arm64: 'arm64'
      }
      if (!mapping[runnerArch]) {
        throw new Error(`Unsupported runner.arch: ${runnerArch}`)
      }
      return mapping[runnerArch]
    }

    it('maps Linux to linux', () => {
      expect(mapOs('Linux')).toBe('linux')
    })

    it('maps macOS to darwin', () => {
      expect(mapOs('macOS')).toBe('darwin')
    })

    it('maps Windows to windows', () => {
      expect(mapOs('Windows')).toBe('windows')
    })

    it('maps X64 to amd64', () => {
      expect(mapArch('X64')).toBe('amd64')
    })

    it('maps ARM64 to arm64', () => {
      expect(mapArch('ARM64')).toBe('arm64')
    })

    it('maps lowercase arm64 to arm64 for act host runs', () => {
      expect(mapArch('arm64')).toBe('arm64')
    })

    it('throws for unknown OS', () => {
      expect(() => mapOs('Unknown')).toThrow('Unsupported runner.os: Unknown')
    })

    it('throws for unknown arch', () => {
      expect(() => mapArch('Unknown')).toThrow(
        'Unsupported runner.arch: Unknown'
      )
    })
  })
})
