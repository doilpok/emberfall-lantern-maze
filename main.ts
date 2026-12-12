// Emberfall Lantern — hand-in program.
//
// Copies the playable game and its screenshots into the output
// directory and writes dossier.json with the kit's buildDossier.
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output.
//
// One hard-won rule shapes this file: the output directory itself is
// never deleted. In the grading sandbox /output is a mount point, so
// removing it fails; only the entries inside it are cleared, and the
// directory is created first when it does not exist yet.

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier } from "./vendor/makefun-game.ts";

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";

// The two payload trees, in a fixed order so every run is identical.
const payloadTrees = ["game", "screenshots"] as const;

function clearInside(dir: string): void {
  // Empty the directory without touching the directory itself.
  for (const entry of readdirSync(dir)) {
    rmSync(join(dir, entry), { recursive: true, force: true });
  }
}

function main(): void {
  if (!existsSync(outputDir)) {
    mkdirSync(outputDir, { recursive: true });
  }
  clearInside(outputDir);

  for (const tree of payloadTrees) {
    cpSync(join(repoRoot, tree), join(outputDir, tree), { recursive: true });
  }

  // The dossier is a pure function of game/ and screenshots/, so two
  // runs of this program write byte-identical output.
  const dossier = buildDossier(outputDir, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
  });
  writeFileSync(join(outputDir, "dossier.json"), dossier);
  console.log("emberfall-lantern: game/, screenshots/ and dossier.json written to " + outputDir);
}

main();
