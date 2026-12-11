<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## Project source-of-truth order

Before changing this project, read in order:

1. `framework/APP_SPECIFICATION.md` for final product behavior;
2. `framework/ARCHITECTURE.md` for technical boundaries;
3. `framework/INDIVIDUAL_DOCUMENTATION_SCOPE.md` for academic reporting scope;
4. the relevant Lee/Wong derived scope when preparing individual evidence;
5. the task-specific phase or final evidence document.

Academic module boundaries do not split the application or establish sole coding
ownership. Historical audits and migrations are evidence of earlier states, not
current product requirements.

Use `framework/DECISION_REGISTER.md` for decision rationale and open external facts,
`docs/HANDOFF.md` for current implementation status, and `docs/DEVELOPMENT.md` for
isolated verification commands. The docs inventory identifies historical and
academic evidence. Preserve existing migrations and use the guarded disposable
PostgreSQL runner. Shared rollout requires separate owner authorization.
