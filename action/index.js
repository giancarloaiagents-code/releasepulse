const fs = require("node:fs");

function input(name, fallback = "") {
  const key = `INPUT_${name.toUpperCase().replace(/ /g, "_")}`;
  return (process.env[key] || fallback).trim();
}

function setOutput(name, value) {
  if (!process.env.GITHUB_OUTPUT) return;
  fs.appendFileSync(process.env.GITHUB_OUTPUT, `${name}<<__RELEASEPULSE_EOF__\n${value}\n__RELEASEPULSE_EOF__\n`);
}

function appendSummary(markdown) {
  if (!process.env.GITHUB_STEP_SUMMARY) return;
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
}

function getEvent() {
  if (!process.env.GITHUB_EVENT_PATH) return {};
  return JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
}

async function githubFetch(url, token) {
  const response = await fetch(url, {
    headers: {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${token}`,
      "x-github-api-version": "2022-11-28",
      "user-agent": "ReleasePulse-Action",
    },
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(`GitHub API ${response.status}: ${data.message || "Request failed"}`);
  }
  return data;
}

function parseCommit(subject) {
  const match = String(subject || "Untitled change").match(/^([a-z]+)(?:\([^)]*\))?(!)?:(.*)$/i);
  if (!match) return { section: "Other", breaking: false, message: subject };

  const [, type, bang, detail] = match;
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
    breaking: Boolean(bang),
    message: detail.trim(),
  };
}

function assessRisk(compare) {
  let score = 0;
  const reasons = [];
  const commits = compare.commits || [];
  const files = compare.files || [];

  if (commits.length >= 50) {
    score += 3;
    reasons.push("Large release: 50 or more commits.");
  } else if (commits.length >= 20) {
    score += 2;
    reasons.push("Moderately large release: 20 or more commits.");
  }

  if (files.length >= 50) {
    score += 3;
    reasons.push("High change surface: 50 or more files.");
  } else if (files.length >= 20) {
    score += 2;
    reasons.push("Medium change surface: 20 or more files.");
  }

  if (commits.some((commit) => parseCommit(commit.commit.message.split("\n")[0]).breaking)) {
    score += 3;
    reasons.push("A breaking-change commit is present.");
  }

  const hasTestFile = files.some((file) => /(^|\/)(test|tests|spec)(\/|$)/i.test(file.filename));
  const hasProductionFile = files.some((file) => !/(^|\/)(test|tests|spec|docs)(\/|$)|\.md$/i.test(file.filename));
  if (hasProductionFile && !hasTestFile) {
    score += 2;
    reasons.push("No test files are changed in this comparison.");
  }

  const changedLines = files.reduce((sum, file) => sum + (file.additions || 0) + (file.deletions || 0), 0);
  if (changedLines >= 1000) {
    score += 2;
    reasons.push("High diff volume: 1,000 or more changed lines.");
  }

  score = Math.min(score, 10);
  return {
    score,
    level: score >= 8 ? "High" : score >= 4 ? "Medium" : "Low",
    reasons,
    changedLines,
  };
}

function buildChangelog(commits) {
  const grouped = {};
  for (const commit of commits) {
    const subject = commit.commit.message.split("\n")[0];
    const parsed = parseCommit(subject);
    if (!grouped[parsed.section]) grouped[parsed.section] = [];
    grouped[parsed.section].push({
      ...parsed,
      sha: commit.sha,
      url: commit.html_url,
    });
  }

  return Object.entries(grouped)
    .map(([section, items]) =>
      `## ${section}\n\n${items.map((item) => `- ${item.message} ([${item.sha.slice(0, 7)}](${item.url}))`).join("\n")}`
    )
    .join("\n\n") || "## Other\n\n- No commits found";
}

async function run() {
  const event = getEvent();
  const repository = input("repo", process.env.GITHUB_REPOSITORY);
  const token = input("token", process.env.GITHUB_TOKEN);
  if (!repository || !token) throw new Error("Repository and token are required.");

  const [owner, repo] = repository.split("/");
  const base = input("base", event.pull_request?.base?.sha || event.before || process.env.GITHUB_BASE_REF || "main");
  const head = input("head", event.pull_request?.head?.sha || process.env.GITHUB_SHA || "HEAD");
  const compare = await githubFetch(
    `https://api.github.com/repos/${owner}/${repo}/compare/${encodeURIComponent(base)}...${encodeURIComponent(head)}`,
    token
  );

  const commits = compare.commits || [];
  const files = compare.files || [];
  const changelog = buildChangelog(commits);
  const risk = assessRisk(compare);
  const report = [
    "## ReleasePulse report",
    "",
    `**Risk:** ${risk.level} (${risk.score}/10)`,
    "",
    `- Commits: ${commits.length}`,
    `- Files changed: ${files.length}`,
    `- Lines changed: ${risk.changedLines}`,
    "",
    "### Risk signals",
    "",
    ...(risk.reasons.length ? risk.reasons.map((reason) => `- ${reason}`) : ["- No notable risk signals detected."]),
    "",
    "### Changelog",
    "",
    changelog,
  ].join("\n");

  setOutput("risk_score", String(risk.score));
  setOutput("risk_level", risk.level);
  setOutput("changelog", changelog);
  appendSummary(report);

  const postComment = input("post_comment", "true").toLowerCase() === "true";
  const pullNumber = event.pull_request?.number;
  if (postComment && pullNumber) {
    const commentUrl = `https://api.github.com/repos/${owner}/${repo}/issues/${pullNumber}/comments`;
    const response = await fetch(commentUrl, {
      method: "POST",
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${token}`,
        "x-github-api-version": "2022-11-28",
        "user-agent": "ReleasePulse-Action",
        "content-type": "application/json",
      },
      body: JSON.stringify({ body: report }),
    });
    if (!response.ok) {
      const data = await response.json();
      throw new Error(`Could not post PR comment: ${data.message || response.status}`);
    }
  }

  const threshold = Number(input("fail_threshold", "11"));
  if (Number.isFinite(threshold) && threshold <= 10 && risk.score >= threshold) {
    process.exitCode = 1;
  }
}

run().catch((error) => {
  console.error(`ReleasePulse: ${error.message}`);
  appendSummary(`## ReleasePulse report\n\nRelease analysis failed: ${error.message}`);
  process.exitCode = 1;
});
