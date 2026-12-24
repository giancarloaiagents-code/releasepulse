# ReleasePulse

[![ReleasePulse workflow](https://github.com/giancarloaiagents-code/releasepulse/actions/workflows/releasepulse.yml/badge.svg)](https://github.com/giancarloaiagents-code/releasepulse/actions/workflows/releasepulse.yml)
[![MIT License](https://img.shields.io/github/license/giancarloaiagents-code/releasepulse)](LICENSE)

**ReleasePulse adds release intelligence to every pull request.** It compares GitHub refs, generates a conventional-commit changelog, and scores release risk from 0–10.

Run it directly in GitHub Actions. No hosted website, server, or third-party account is required.

## What it does

- Builds a Markdown changelog grouped by conventional commit type.
- Scores release risk using change size, breaking-change markers, test-file coverage, and diff volume.
- Posts a report on pull requests and adds a detailed Actions run summary.
- Exposes `risk_score`, `risk_level`, and `changelog` as workflow outputs.

The risk score is a transparent heuristic, not a guarantee of release safety.

## GitHub Action

Add this workflow to `.github/workflows/releasepulse.yml`:

```yaml
name: ReleasePulse

on:
  pull_request:
    types: [opened, synchronize, reopened, ready_for_review]

permissions:
  contents: read
  pull-requests: write
  issues: write

jobs:
  analyze:
    runs-on: ubuntu-latest
    steps:
      - name: Generate release report
        uses: giancarloaiagents-code/releasepulse@v1
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
        with:
          post_comment: "true"
          fail_threshold: "8"
```

The action posts a Markdown report to pull requests and writes a detailed report to the Actions summary.

## Inputs

| Input | Default | Purpose |
|---|---|---|
| `base` | PR base SHA or `main` | Starting branch, tag, or commit |
| `head` | PR head SHA or current SHA | Ending branch, tag, or commit |
| `repo` | `GITHUB_REPOSITORY` | Repository in `owner/name` format |
| `token` | `GITHUB_TOKEN` | API and comment token |
| `post_comment` | `true` | Post the report on pull requests |
| `fail_threshold` | `11` | Fail at this score or higher; `11` disables |

## Outputs

- `risk_score`: integer from 0–10
- `risk_level`: `Low`, `Medium`, or `High`
- `changelog`: Markdown changelog

## Find and support ReleasePulse

ReleasePulse is open-source and free to use. GitHub Marketplace listings for Actions do not charge users or provide per-install revenue. A Marketplace listing can improve discovery; publishing it requires the repository owner to accept GitHub's Marketplace terms and complete the release flow.

GitHub Sponsors can accept voluntary support only after the account owner activates Sponsors and configures a public profile and tiers. Sponsors is not currently enabled for this account, so there is no active payment or support link yet. The repository's funding configuration is prepared for activation.

Questions, bugs, and feature ideas are welcome in [GitHub Discussions](https://github.com/giancarloaiagents-code/releasepulse/discussions).

## Development

The Action uses only Node.js built-ins and requires no dependency installation. Run `npm run check` to check JavaScript syntax.
