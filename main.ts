// Entrypoint for VELA DRIFT (make.fun program/v1 deliverable builder).
// Copies static game files and screenshots into MAKEFUN_OUTPUT_DIR (or /output)
// and generates dossier.json via the vendored makefun-game library.

import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const targetDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const gameSrcDir = join(repoRoot, 'game');
const shotsSrcDir = join(repoRoot, 'screenshots');

if (!existsSync(join(gameSrcDir, 'index.html'))) {
  throw new Error('Missing game/index.html entrypoint under repository root.');
}

const DOSSIER_LIMITS: DossierCaps = {
  text_max_bytes: 163_840,
  screenshots: { max: 4, max_bytes: 262_144 },
  game_max_files: 993,
  game_max_bytes: 50_331_648,
  game_path_max_bytes: 1_000,
};

function stageOutputDirectory(): void {
  mkdirSync(targetDir, { recursive: true });
  const gameDestDir = join(targetDir, 'game');
  const shotsDestDir = join(targetDir, 'screenshots');

  rmSync(gameDestDir, { recursive: true, force: true });
  rmSync(shotsDestDir, { recursive: true, force: true });

  cpSync(gameSrcDir, gameDestDir, { recursive: true });
  mkdirSync(shotsDestDir, { recursive: true });
  if (existsSync(shotsSrcDir)) {
    cpSync(shotsSrcDir, shotsDestDir, { recursive: true });
  }
}

function writeDeliverableDossier(): void {
  try {
    const jsonText = buildDossier(targetDir, DOSSIER_LIMITS);
    writeFileSync(join(targetDir, 'dossier.json'), jsonText);
  } catch (err) {
    if (err instanceof DossierError) {
      console.error(`[VELA DRIFT] Dossier validation refused deliverable: ${err.message}`);
      process.exitCode = 1;
      return;
    }
    throw err;
  }
}

stageOutputDirectory();
writeDeliverableDossier();
