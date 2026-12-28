---
name: codex-upgrade-check
description: Check local Codex compatibility after a CLI or model upgrade, including model selection, retired flags, skill metadata collisions, MCP availability, and a bounded structured inference smoke test. Use for explicit Codex upgrade or environment readiness requests.
---

# Codex upgrade check

Inspect the CLI version, login status, feature list, effective model selection and supported flags before modifying anything. Use the current CLI help as the capability boundary. Do not print credentials, full configuration, prompts, MCP headers or the environment.

Run `python scripts/inventory.py` from this skill directory for a read-only inventory. It needs PyYAML and reads the two user skill roots and the current project's .agents/skills. A missing cached model is inconclusive. Distinguish configured servers from working connectors. Probe only relevant tools using synthetic data. For node_repl, use nodeRepl.write with pure JavaScript to avoid relying on Node globals.

For duplicate names, compare provenance, contents and applicability. Preserve divergent skills and project-specific conventions. Validate any new skill with the installed skill-creator quick validator. Keep project-specific tools and instructions inside the repository.

For an authorized inference check, use fixed synthetic data, ephemeral mode, a read-only temporary working directory, a timeout, disabled tools and a small output schema. Compare the parsed result with a known expected value. Separate this result from local fixture tests. Do not send repository contents.

Report exactly what changed, version and compatibility evidence, open risks and how to roll back. Re-run relevant application tests after any adapter change.
