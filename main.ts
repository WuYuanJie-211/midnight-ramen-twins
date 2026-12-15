// main.ts — hands Midnight Ramen Twins in (Node 22, standard library only).
//
// The game is this directory's game/ folder: plain static files a desktop
// browser loads offline. This program copies game/ and screenshots/ from
// beside this file to /output and writes /output/dossier.json with the
// vendored make.fun library, exactly the summary the judge reads.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's own caps: only text_max_bytes shapes the dossier bytes; the
// others refuse an entry the scorer would refuse (more than 4 screenshots or
// one over 256 KiB, more than 993 entries in game/, 48 MiB of game files,
// a game path over 1000 UTF-8 bytes).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

let dossierOk = true;
try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  dossierOk = false;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  process.exitCode = 1;
}

// The grader reads the output as a different identity than the one that ran
// this program, so every written file is left world-readable (0644) and
// every directory world-traversable (0755), whatever the local umask was.
// The output root itself belongs to the grader and is never chmodded, and a
// single refused chmod must not fail the run.
function makeReadable(dir: string): void {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    try {
      if (statSync(path).isDirectory()) {
        chmodSync(path, 0o755);
        makeReadable(path);
      } else {
        chmodSync(path, 0o644);
      }
    } catch {
      // A path this identity cannot chmod is left as written; the files
      // this program created are owned by it and chmod cleanly.
    }
  }
}
makeReadable(out);

// Read the dossier back and refuse to hand in an oversized one: the gate
// caps dossier.json at 1.5 MiB in total, screenshots included, and a local
// run is the only place that number is visible before submitting. v6 holds
// a stricter 1.38 MiB line so the hand-in keeps at least 120 KiB of margin
// under the gate cap.
const DOSSIER_TOTAL_MAX = 1447034;
if (dossierOk) {
  const dossierBytes = readFileSync(join(out, 'dossier.json')).length;
  if (dossierBytes > DOSSIER_TOTAL_MAX) {
    console.error(`main.ts: dossier.json is ${dossierBytes} bytes, over the ${DOSSIER_TOTAL_MAX}-byte cap`);
    process.exitCode = 1;
  } else {
    const shots = readdirSync(join(out, 'screenshots')).filter((n) => !n.startsWith('.'));
    const shotSizes = shots
      .map((n) => `${n}=${statSync(join(out, 'screenshots', n)).size}`)
      .join(' ');
    console.log(`main.ts: handed in game/ + ${shots.length} screenshots; dossier.json ${dossierBytes} bytes (cap ${DOSSIER_TOTAL_MAX}); ${shotSizes}`);
  }
}
