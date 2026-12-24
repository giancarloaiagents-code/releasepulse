# Contributing

Thanks for helping improve ReleasePulse.

## Report a problem or suggest an improvement

Open a GitHub Issue with a clear title, the workflow trigger you use, relevant sanitized logs, and the behavior you expected. Never include access tokens, secrets, or private repository contents.

## Submit a change

1. Fork the repository and create a focused branch.
2. Keep the Action dependency-free unless a new dependency is essential.
3. Run `npm run check`.
4. Open a pull request describing the user-facing change and how you verified it.

For changes to the risk score, explain the signal and its expected tradeoffs. The score is a heuristic and must not be presented as a guarantee of release safety.
