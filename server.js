const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, "public");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
};

function sendJson(response, status, value) {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  response.end(JSON.stringify(value));
}

async function readJson(request) {
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 1_000_000) throw new Error("Request body too large");
  }
  return body ? JSON.parse(body) : {};
}

function parseRepo(value) {
  const cleaned = String(value || "").trim();
  const match = cleaned.match(/^(?:https?:\/\/github\.com\/)?([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/);
  if (!match) return null;
  return { owner: match[1], repo: match[2].replace(/\.git$/, "") };
}

function conventionalSection(subject) {
  const message = subject || "Untitled change";
  const match = message.match(/^([a-z]+)(?:\([^)]*\))?(!)?:(.*)$/i);
  if (!match) return { section: "Other", breaking: false, message };

  const [, type, bang, detail] = match;
  const breaking = Boolean(bang);
  const sections = {
    feat: "Features",
    fix: "Fixes",
    perf: "Performance",
    refactor: "Maintenance",
    docs: "Documentation",
    test: "Tests",
    chore: "Maintenance",
  };
  return {
    section: sections[type.toLowerCase()] || "Other",
    breaking,
    message: detail.trim(),
  };
}

async function githubFetch(url, token) {
  const response = await fetch(url, {
    headers: {
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      "user-agent": "ReleasePulse-MVP",
    },
  });

  const text = await response.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { message: text };
  }

  if (!response.ok) {
    const error = new Error(data.message || `GitHub API returned ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return data;
}

function riskAssessment(compare) {
  let score = 0;
  const reasons = [];
  const files = compare.files || [];
  const commits = compare.commits || [];

  if (commits.length >= 50) {
    score += 3;
    reasons.push("Large release: 50 or more commits");
  } else if (commits.length >= 20) {
    score += 2;
    reasons.push("Moderately large release: 20 or more commits");
  }

  if (files.length >= 50) {
    score += 3;
    reasons.push("High change surface: 50 or more files");
  } else if (files.length >= 20) {
    score += 2;
    reasons.push("Medium change surface: 20 or more files");
  }

  const hasBreakingCommit = commits.some((commit) =>
    /^.+!?:/.test(commit.commit.message) && /!:/i.test(commit.commit.message)
  );
  if (hasBreakingCommit) {
    score += 3;
    reasons.push("A breaking-change commit is present");
  }

  const productionFiles = files.filter((file) => {
    const name = file.filename.toLowerCase();
    return !/(^|\/)(test|tests|spec|docs)(\/|$)|\.md$/.test(name);
  });
  if (productionFiles.length > 0 && !files.some((file) => /(^|\/)(test|tests|spec)(\/|$)/.test(file.filename.toLowerCase()))) {
    score += 2;
    reasons.push("No test files are changed in this comparison");
  }

  const additions = files.reduce((sum, file) => sum + (file.additions || 0), 0);
  const deletions = files.reduce((sum, file) => sum + (file.deletions || 0), 0);
  if (additions + deletions >= 1000) {
    score += 2;
    reasons.push("High diff volume: 1,000 or more changed lines");
  }

  const level = score >= 8 ? "High" : score >= 4 ? "Medium" : "Low";
  return { score: Math.min(score, 10), level, reasons };
}

async function analyzeRelease(requestBody) {
  const repo = parseRepo(requestBody.repo);
  const base = String(requestBody.base || "").trim();
  const head = String(requestBody.head || "").trim();
  if (!repo) throw Object.assign(new Error("Enter a repository as owner/repository or a GitHub URL"), { status: 400 });
  if (!base || !head) throw Object.assign(new Error("Base and head refs are required"), { status: 400 });

  const token = String(requestBody.token || process.env.GITHUB_TOKEN || "").trim();
  const encodedBase = encodeURIComponent(base);
  const encodedHead = encodeURIComponent(head);
  const url = `https://api.github.com/repos/${repo.owner}/${repo.repo}/compare/${encodedBase}...${encodedHead}`;
  const compare = await githubFetch(url, token);
  const commits = (compare.commits || []).map((commit) => {
    const parsed = conventionalSection(commit.commit.message.split("\n")[0]);
    return {
      sha: commit.sha,
      subject: commit.commit.message.split("\n")[0],
      ...parsed,
      url: commit.html_url,
    };
  });

  const grouped = {};
  for (const commit of commits) {
    if (!grouped[commit.section]) grouped[commit.section] = [];
    grouped[commit.section].push(commit);
  }

  const changelog = Object.entries(grouped)
    .map(([section, items]) => `## ${section}\n\n${items.map((item) => `- ${item.message} ([${item.sha.slice(0, 7)}](${item.url}))`).join("\n")}`)
    .join("\n\n");

  return {
    repository: `${repo.owner}/${repo.repo}`,
    base,
    head,
    status: compare.status,
    aheadBy: compare.ahead_by,
    behindBy: compare.behind_by,
    commitCount: commits.length,
    fileCount: (compare.files || []).length,
    changedLines: (compare.files || []).reduce((sum, file) => sum + (file.additions || 0) + (file.deletions || 0), 0),
    risk: riskAssessment(compare),
    changelog: changelog || "## Other\n\n- No commits found",
    commits,
  };
}

async function handler(request, response) {
  const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);

  if (request.method === "GET" && url.pathname === "/api/health") {
    sendJson(response, 200, { status: "ok", service: "ReleasePulse" });
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/analyze") {
    try {
      const body = await readJson(request);
      const analysis = await analyzeRelease(body);
      sendJson(response, 200, analysis);
    } catch (error) {
      sendJson(response, error.status || 400, { error: error.message });
    }
    return;
  }

  if (request.method !== "GET") {
    sendJson(response, 405, { error: "Method not allowed" });
    return;
  }

  const requested = url.pathname === "/" ? "/index.html" : url.pathname;
  const filePath = path.normalize(path.join(PUBLIC_DIR, requested));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    sendJson(response, 403, { error: "Forbidden" });
    return;
  }

  fs.readFile(filePath, (error, data) => {
    if (error) {
      response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      response.end("Not found");
      return;
    }
    response.writeHead(200, {
      "content-type": MIME_TYPES[path.extname(filePath)] || "application/octet-stream",
      "cache-control": "no-cache",
    });
    response.end(data);
  });
}

const server = http.createServer((request, response) => {
  handler(request, response).catch((error) => {
    sendJson(response, 500, { error: error.message || "Internal server error" });
  });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`ReleasePulse running at http://127.0.0.1:${PORT}`);
});
