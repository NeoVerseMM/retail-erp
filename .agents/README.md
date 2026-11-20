# Antigravity Agent Organization, Responsibility Matrix & Delegation Protocol

This repository uses one **Main Agent** (Technical Lead / Project Orchestrator) and **8 specialized Subagents** defined in `.agents/agents/`.

## 1. Agent Responsibility Matrix (RACI)

Legend: **R** = Responsible (executes), **A** = Accountable (final integration & approval), **C** = Consulted / Reviews, **I** = Informed.

| Domain / Artifact                        | Main Agent | Architect | Backend | Frontend | Mobile | Database | QA  | Security | DevOps |
| :--------------------------------------- | :--------: | :-------: | :-----: | :------: | :----: | :------: | :-: | :------: | :----: |
| Requirements & Roadmap                   |   A / R    |     C     |    I    |    I     |   I    |    C     |  C  |    C     |   I    |
| System Architecture & ADRs               |     A      |     R     |    C    |    C     |   C    |    C     |  I  |    C     |   C    |
| Prisma Schema & SQL / RLS Migrations     |     A      |     C     |    C    |    I     |   I    |    R     |  I  |    C     |   C    |
| NestJS API, Use Cases & Repositories     |     A      |     C     |    R    |    I     |   I    |    C     |  I  |    C     |   I    |
| OpenAPI Contracts (`api-contracts`)      |     A      |     C     |    R    |    C     |   C    |    I     |  C  |    C     |   I    |
| Next.js Admin ERP & Customer Portal      |     A      |     C     |    I    |    R     |   I    |    I     |  C  |    C     |   I    |
| Flutter Mobile App (`apps/mobile`)       |     A      |     C     |    I    |    I     |   R    |    I     |  C  |    C     |   I    |
| Unit, Integration, E2E & RLS Tests       |     A      |     I     |    R    |    R     |   R    |    C     |  R  |    C     |   I    |
| Security, Auth & Tenant Isolation Review |     A      |     C     |    I    |    I     |   I    |    C     |  C  |    R     |   C    |
| Docker, CI/CD, Backups & Deployment      |     A      |     C     |    I    |    I     |   I    |    C     |  I  |    C     |   R    |

## 2. File Ownership Boundaries

To avoid merge conflicts and accidental overwrites during parallel delegation:

- **Architect Agent**: `docs/architecture/**`, `docs/adr/**`, `docs/requirements/**`
- **Database Engineer Agent**: `apps/api/prisma/**`, `infrastructure/database/**`, `docs/database/**`
- **Backend Engineer Agent**: `apps/api/src/**`, `packages/api-contracts/**`, `packages/shared-utils/**`, `docs/api/**`
- **Frontend Engineer Agent**: `apps/web/**`, `packages/api-client/**`
- **Mobile Engineer Agent**: `apps/mobile/**`
- **QA Engineer Agent**: `apps/web/e2e/**`, `apps/api/test/**`, QA reports & test plans
- **Security Reviewer Agent**: Read-only across the repository; delivers security findings to Main Agent and updates only assigned review reports when explicitly asked
- **DevOps Engineer Agent**: `infrastructure/docker/**`, `infrastructure/ci/**`, `infrastructure/deployment/**`, `.github/**`, `.env.example`
- **Main Agent**: Root workspace configs (`AGENTS.md`, `GEMINI.md`, `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `.agents/**`), cross-cutting integration, and final merge/sign-off

## 3. Delegation Protocol

1. **Before Delegating**:
   - Define clear scope, affected modules, acceptance criteria, and exact files/directories owned by that subagent.
   - Verify no two concurrent write-enabled subagents target the same files; if parallel edits are unavoidable, assign `workspace: "share"` or isolated branches.
2. **During Subagent Execution**:
   - Subagents read `AGENTS.md`, `.agents/rules/*.md`, and applicable `.agents/skills/*/SKILL.md` workflows before modifying files or issuing reviews.
   - If a schema or API contract change impacts downstream consumers, escalate to the Main Agent before modifying shared interfaces.
   - Subagents must never run destructive database actions, alter production configs, or bypass security controls.
3. **Completion & Integration Gate**:
   - Every subagent returns a structured completion report (Summary, Files Changed, Decisions, Checks/Tests Run with real output, Risks/Open Questions).
   - The **Main Agent** reviews diffs, triggers `security-reviewer` / `qa-engineer` for sensitive changes (RLS, auth, payments, migrations), runs full workspace verification, and retains sole authority to integrate and sign off.
