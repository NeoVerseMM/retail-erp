---
trigger: always_on
description: Core governance rules for task planning, delegation, integration approval, and ADR hygiene.
---

# Project Governance Rules

1. **Main Agent Coordination**: All work flows through the Main Agent. Subagents operate strictly within their assigned scope and file boundaries defined in `.agents/README.md`.
2. **Acceptance Criteria Required**: No implementation task starts without explicit acceptance criteria and identified module/schema dependencies.
3. **Structured Reporting**: Every completed task must report Summary, Files Changed, Technical Decisions, Exact Commands/Tests Run, Observed Results, Known Limitations, and Follow-Up Tasks.
4. **No Unreviewed Integration**: Parallel or subagent changes must be reviewed by the Main Agent (and Security/QA reviewers for auth, RLS, or financial flows) before acceptance.
5. **Avoid File Conflicts**: Never edit files owned by another active agent on the same working tree; use isolated workspaces (`share` / `branch`) for concurrent work.
6. **Record Decisions**: Significant architectural, database, or technology decisions require an ADR in `docs/adr/`.
7. **Approval Before Destructive Actions**: Always ask the Project Owner before destructive database operations, production deployments, or irreversible business-rule choices.
