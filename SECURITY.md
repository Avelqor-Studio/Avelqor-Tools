# Security policy

## Reporting a vulnerability

Please report security issues privately through GitHub's private vulnerability reporting:
open the repository's **Security** tab and choose **Report a vulnerability**. Do not open a public
issue, pull request or discussion for a security problem.

Include what you found, the affected page or file, and the steps to reproduce it. Reports are
acknowledged as soon as possible, and you will be kept informed until the issue is resolved.

## Scope

- The site at `https://tools.avelqor.com/` and the code in this repository.
- The tools process files and inputs in the browser only. Any path by which user data leaves the
  device, or by which the Content Security Policy or the other security headers can be bypassed,
  is in scope.

Out of scope: findings on third-party services the site uses (for example Cloudflare),
which should be reported to those vendors, and reports that need a compromised device or browser.

## Supported versions

Only the current `main` branch, which is what the site serves, receives security fixes.
