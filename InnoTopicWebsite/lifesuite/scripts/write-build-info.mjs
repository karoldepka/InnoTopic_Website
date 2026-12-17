import { mkdtempSync, rmSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const branch = (process.env.VERCEL_GIT_COMMIT_REF || process.env.GIT_BRANCH || 'local').trim() || 'local';
const fullCommit = (process.env.VERCEL_GIT_COMMIT_SHA || process.env.GIT_COMMIT || '').trim();
const commit = fullCommit ? fullCommit.slice(0, 8) : 'local';
const gitCommit = fullCommit || 'HEAD';
const recentCommitsLimit = 100;

/** Directory that git history is read from; replaced by a temporary repo when the checkout has none. */
let historyDir = repoRoot;
let temporaryHistoryDir;

function availableCommitCount(cwd) {
  try {
    return Number(execFileSync('git', ['rev-list', '--count', gitCommit], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim());
  } catch {
    return 0;
  }
}

function fetchHistory(cwd, args) {
  execFileSync('git', ['fetch', '--quiet', ...args], {
    cwd,
    stdio: ['ignore', 'ignore', 'pipe'],
    timeout: 60_000,
    // Fail instead of waiting for credentials.
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  });
}

/** Vercel builds may run on a shallow checkout, or on one without any `.git` directory at all.
 * Deepen the checkout when possible; otherwise fetch just the commit objects (no files) from the
 * public GitHub repo into a temporary repo. Failures only warn, so they never fail the build. */
function ensureRecentGitHistory() {
  const localCount = availableCommitCount(repoRoot);
  if (localCount >= recentCommitsLimit) {
    return;
  }
  if (localCount > 0) {
    try {
      fetchHistory(repoRoot, [`--deepen=${recentCommitsLimit}`, 'origin', gitCommit]);
    } catch (error) {
      console.warn(`[build-info] Could not deepen git history: ${error.message}`);
    }
    if (availableCommitCount(repoRoot) >= recentCommitsLimit) {
      return;
    }
  }

  const { VERCEL_GIT_PROVIDER, VERCEL_GIT_REPO_OWNER, VERCEL_GIT_REPO_SLUG } = process.env;
  if (VERCEL_GIT_PROVIDER !== 'github' || !VERCEL_GIT_REPO_OWNER || !VERCEL_GIT_REPO_SLUG || !fullCommit) {
    return;
  }
  try {
    temporaryHistoryDir = mkdtempSync(join(tmpdir(), 'build-info-'));
    execFileSync('git', ['init', '--quiet', '--bare'], { cwd: temporaryHistoryDir, stdio: 'ignore' });
    fetchHistory(temporaryHistoryDir, [
      `--depth=${recentCommitsLimit}`,
      '--filter=tree:0',
      `https://github.com/${VERCEL_GIT_REPO_OWNER}/${VERCEL_GIT_REPO_SLUG}.git`,
      fullCommit,
    ]);
    historyDir = temporaryHistoryDir;
  } catch (error) {
    console.warn(`[build-info] Could not fetch git history from GitHub: ${error.message}`);
  }
}

function gitShow(format, fallback) {
  try {
    return execFileSync('git', ['show', '-s', `--format=${format}`, gitCommit], {
      cwd: historyDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return fallback?.trim() || 'unknown';
  }
}

const builtAt = new Date().toISOString();

function recentGitCommits(limit = recentCommitsLimit) {
  try {
    const output = execFileSync(
      'git',
      ['log', gitCommit, `--max-count=${limit}`, '--format=%H%x1f%h%x1f%an%x1f%aI%x1f%s%x1e'],
      {
        cwd: historyDir,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      },
    );
    return output
      .split('\x1e')
      .map(record => record.trim())
      .filter(Boolean)
      .map(record => {
        const [hash, shortHash, author, committedAt, ...messageParts] = record.split('\x1f');
        return {
          hash,
          shortHash,
          author,
          committedAt,
          message: messageParts.join('\x1f'),
        };
      });
  } catch {
    return [];
  }
}

ensureRecentGitHistory();
const commitAuthor = gitShow('%an', process.env.VERCEL_GIT_COMMIT_AUTHOR_NAME);
const commitMessage = gitShow('%s', process.env.VERCEL_GIT_COMMIT_MESSAGE?.split('\n')[0]);
const recentCommits = recentGitCommits();
if (temporaryHistoryDir) {
  rmSync(temporaryHistoryDir, { recursive: true, force: true });
}
console.log(`[build-info] ${branch} @ ${commit}, ${recentCommits.length} recent commits`);

const targetFile = resolve(repoRoot, 'src/environments/build-info.ts');

await writeFile(
  targetFile,
  `export const buildInfo = {
  branch: ${JSON.stringify(branch)},
  commit: ${JSON.stringify(commit)},
  commitAuthor: ${JSON.stringify(commitAuthor)},
  commitMessage: ${JSON.stringify(commitMessage)},
  builtAt: ${JSON.stringify(builtAt)},
  recentCommits: ${JSON.stringify(recentCommits, null, 2)} as { hash: string; shortHash: string; author: string; committedAt: string; message: string }[],
};
`,
);
