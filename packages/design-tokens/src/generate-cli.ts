import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { generateFlutterTokensDart, generateWebTokensCss } from "./generators.js";

interface GeneratedArtifact {
  readonly label: string;
  readonly absolutePath: string;
  readonly content: string;
}

function getRepoRoot(): string {
  const currentDir = dirname(fileURLToPath(import.meta.url));
  return resolve(currentDir, "../../..");
}

function buildArtifacts(): readonly GeneratedArtifact[] {
  const repoRoot = getRepoRoot();
  return [
    {
      label: "packages/design-tokens/generated/tokens.css",
      absolutePath: resolve(repoRoot, "packages/design-tokens/generated/tokens.css"),
      content: generateWebTokensCss(),
    },
    {
      label: "apps/mobile/lib/core/theme/app_tokens.g.dart",
      absolutePath: resolve(repoRoot, "apps/mobile/lib/core/theme/app_tokens.g.dart"),
      content: generateFlutterTokensDart(),
    },
  ];
}

function main(): void {
  const mode = process.argv[2] ?? "--check";
  const artifacts = buildArtifacts();

  if (mode === "--write") {
    for (const artifact of artifacts) {
      mkdirSync(dirname(artifact.absolutePath), { recursive: true });
      writeFileSync(artifact.absolutePath, artifact.content, "utf8");
      process.stdout.write(`Generated ${artifact.label}\n`);
    }
    return;
  }

  if (mode === "--check") {
    const outOfSync: string[] = [];
    for (const artifact of artifacts) {
      let existing = "";
      try {
        existing = readFileSync(artifact.absolutePath, "utf8");
      } catch {
        outOfSync.push(`${artifact.label} (missing)`);
        continue;
      }
      if (existing !== artifact.content) {
        outOfSync.push(`${artifact.label} (stale content)`);
      }
    }

    if (outOfSync.length > 0) {
      console.error(
        `Design tokens are out of sync:\n- ${outOfSync.join("\n- ")}\nRun \`pnpm --filter @retail-erp/design-tokens generate\` to regenerate.`,
      );
      process.exitCode = 1;
      return;
    }

    process.stdout.write("All generated Web and Flutter design token artifacts are in sync.\n");
    return;
  }

  console.error(`Unknown argument "${mode}". Expected "--write" or "--check".`);
  process.exitCode = 1;
}

main();
