---
name: repository-change
description: Make focused code changes and coordinate dependent contracts across a repository.
---

# Repository change

1. Read applicable project instructions and inspect the existing implementation. Resolve unclear behavior before coding.
2. Make the smallest complete change using existing patterns; preserve unrelated work and avoid speculative features or refactors.
3. Keep secrets out of source control and surface failures explicitly. Update producers, consumers, validation, and tests together when contracts change.
4. Add focused regression cases and run the smallest relevant existing checks. Report skipped or blocked checks accurately.
5. Preserve other people's processes and data. Use isolated test resources and clean up only resources created for the task.
6. Update affected documentation alongside behavior or workflow changes. For API changes, align existing client collections and examples with routes, authentication, request bodies, and responses. Use placeholders or secret variables for credentials.
