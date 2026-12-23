import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(ROOT, 'projects.config.json');
const OUTPUT_PATH = path.join(ROOT, 'data', 'projects.json');

const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';

function buildHeaders() {
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'cesarovies-portfolio-sync',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function fetchJson(url) {
  const res = await fetch(url, { headers: buildHeaders() });
  if (!res.ok) {
    throw new Error(`GitHub API ${res.status} for ${url}: ${await res.text()}`);
  }
  return { data: await res.json(), link: res.headers.get('link') || '' };
}

function getNextLink(linkHeader) {
  const match = linkHeader.match(/<([^>]+)>;\s*rel="next"/);
  return match ? match[1] : null;
}

async function fetchAllOwnerRepos(username) {
  const repos = [];
  let nextUrl = `https://api.github.com/users/${encodeURIComponent(username)}/repos?per_page=100&type=owner&sort=pushed`;
  while (nextUrl) {
    const { data, link } = await fetchJson(nextUrl);
    repos.push(...data);
    nextUrl = getNextLink(link);
  }
  return repos;
}

function extractSummaryFromReadme(markdown) {
  if (!markdown) return '';
  let text = markdown.replace(/^\uFEFF/, '');
  text = text.replace(/<!--[\s\S]*?-->/g, '');
  text = text.replace(/```[\s\S]*?```/g, '');
  text = text.replace(/<(?!\/?(?:b|i|em|strong|code)\b)[^>]+>/gi, '\n');

  const blocks = text
    .split(/\r?\n\s*\r?\n/)
    .map((block) => block.trim())
    .filter(Boolean);

  for (const raw of blocks) {
    const lines = raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;

    const cleanedLines = lines.filter((line) => {
      if (/^#{1,6}\s/.test(line)) return false;
      if (/^[-*_]{3,}$/.test(line)) return false;
      if (/^!\[[^\]]*\]\([^)]*\)$/.test(line)) return false;
      if (/^\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)$/.test(line)) return false;
      if (/^[>|]/.test(line)) return false;
      if (/^[-*+]\s/.test(line) || /^\d+\.\s/.test(line)) return false;
      return true;
    });

    if (cleanedLines.length === 0) continue;

    const joined = cleanedLines
      .join(' ')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/<\/?(?:b|i|em|strong|code)>/gi, '')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/&amp;/g, '&')
      .replace(/&bull;/g, '·')
      .replace(/&nbsp;/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (joined.length >= 25) {
      return joined.length > 240 ? `${joined.slice(0, 237).trimEnd()}...` : joined;
    }
  }
  return '';
}

async function fetchReadmeSummary(username, repoName) {
  try {
    const url = `https://api.github.com/repos/${encodeURIComponent(username)}/${encodeURIComponent(repoName)}/readme`;
    const res = await fetch(url, { headers: buildHeaders() });
    if (!res.ok) return '';
    const json = await res.json();
    if (!json.content || json.encoding !== 'base64') return '';
    const decoded = Buffer.from(json.content, 'base64').toString('utf8');
    return extractSummaryFromReadme(decoded);
  } catch {
    return '';
  }
}

function normalizeUrl(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

async function readExistingSnapshot() {
  try {
    const content = await readFile(OUTPUT_PATH, 'utf8');
    return JSON.parse(content);
  } catch {
    return null;
  }
}

async function main() {
  const config = JSON.parse(await readFile(CONFIG_PATH, 'utf8'));
  const username = config.username;
  const excludeSet = new Set((config.exclude || []).map((name) => name.toLowerCase()));
  const featuredOrder = new Map(
    (config.featured || []).map((name, idx) => [name.toLowerCase(), idx])
  );
  const overrides = config.overrides || {};

  const [{ data: user }, repos] = await Promise.all([
    fetchJson(`https://api.github.com/users/${encodeURIComponent(username)}`),
    fetchAllOwnerRepos(username),
  ]);

  const filtered = repos.filter(
    (repo) => !repo.private && !excludeSet.has(repo.name.toLowerCase())
  );

  const projects = [];
  for (const repo of filtered) {
    const override = overrides[repo.name] || {};
    let description = (override.summary ?? repo.description ?? '').trim();

    if (!description) {
      description = await fetchReadmeSummary(username, repo.name);
    }

    const liveUrl =
      override.liveUrl !== undefined
        ? normalizeUrl(override.liveUrl)
        : normalizeUrl(repo.homepage) ||
          (repo.has_pages
            ? `https://${username.toLowerCase()}.github.io/${repo.name}/`
            : null);

    const topics = Array.isArray(override.tags)
      ? override.tags
      : Array.isArray(repo.topics)
        ? repo.topics
        : [];

    const isFeatured =
      override.featured !== undefined
        ? Boolean(override.featured)
        : featuredOrder.has(repo.name.toLowerCase());

    projects.push({
      name: repo.name,
      title: override.title || repo.name,
      description,
      language: repo.language || null,
      topics,
      stars: Number(repo.stargazers_count || 0),
      isFork: Boolean(repo.fork),
      isArchived: Boolean(repo.archived),
      featured: isFeatured,
      hasPages: Boolean(repo.has_pages),
      liveUrl,
      repoUrl: repo.html_url,
      createdAt: repo.created_at,
      pushedAt: repo.pushed_at,
      updatedAt: repo.updated_at,
    });
  }

  projects.sort((a, b) => {
    if (a.featured !== b.featured) return a.featured ? -1 : 1;
    if (a.featured && b.featured) {
      const idxA = featuredOrder.get(a.name.toLowerCase()) ?? Number.MAX_SAFE_INTEGER;
      const idxB = featuredOrder.get(b.name.toLowerCase()) ?? Number.MAX_SAFE_INTEGER;
      if (idxA !== idxB) return idxA - idxB;
    }
    return new Date(b.pushedAt).getTime() - new Date(a.pushedAt).getTime();
  });

  const profile = {
    login: user.login,
    name: user.name || user.login,
    avatarUrl: user.avatar_url,
    bio: user.bio || null,
    url: user.html_url,
  };

  const existing = await readExistingSnapshot();
  const payloadChanged =
    !existing ||
    JSON.stringify(existing.profile) !== JSON.stringify(profile) ||
    JSON.stringify(existing.projects) !== JSON.stringify(projects);

  const output = {
    generatedAt: payloadChanged ? new Date().toISOString() : existing.generatedAt,
    profile,
    projects,
  };

  await mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await writeFile(OUTPUT_PATH, `${JSON.stringify(output, null, 2)}\n`, 'utf8');

  console.log(
    `${payloadChanged ? 'Updated' : 'Unchanged'} data/projects.json (${projects.length} repos: ${projects.filter((p) => !p.isFork).length} own, ${projects.filter((p) => p.isFork).length} forks)`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
