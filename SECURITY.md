# Security policy

Chameleon's promise is that your files never leave your device. Anything that breaks that promise is the most serious kind of bug here.

## Report a problem

Please report it privately through [GitHub's report form](https://github.com/SHARAJ379/Chameleon/security/advisories/new), not in a public issue.

Include what you did, what happened, and your browser and its version. If a file triggers the problem, send a sample without personal data in it.

## What counts

- File contents, names or other details reaching any server
- A way around the [Content-Security-Policy](public/_headers)
- A crafted file that runs code, or that makes Chameleon hand over a dangerous file
- Metadata, such as a photo's location, left in a file after the app said it was removed
- A vulnerable dependency that affects the app people use

Crashes and slowdowns from very large files are ordinary bugs. Please use the [bug report form](https://github.com/SHARAJ379/Chameleon/issues/new?template=bug_report.yml) for those.

## Supported versions

Fixes go into the latest version on the `main` branch.
