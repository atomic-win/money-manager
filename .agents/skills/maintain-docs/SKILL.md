---
name: maintain-docs
description: Maintain human documentation, project-specific agent instructions, plans, and portable skills.
---

# Maintain docs

- Write READMEs for humans: purpose, setup, usage, configuration, and troubleshooting.
- Put project-specific agent rules, paths, commands, and constraints in the applicable AGENTS files.
- Keep skills short, self-contained, and reusable across projects using the same frameworks. Exclude project names, local paths, domain rules, and custom scripts; use `name` and `description` frontmatter.
- When a change establishes a reusable convention, extract it into the relevant skill in the same change; keep only its project-specific application in AGENTS.
- Preserve the project's documentation layout and useful decisions. Plans track agreed scope and status, not invented work; label historical validation.
- Update affected docs in the same change, link shared information rather than duplicating it, and keep relative links correct after moves.
- For docs-only changes, check links, command examples, and consistency; run documentation checks when available, not unrelated application tests.
