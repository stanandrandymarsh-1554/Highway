// Runs the road and crash tests side by side, one process per group, and fails if any of them does.
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { CARS } from '../src/physics/spec.ts';

const node = ['--experimental-strip-types', '--no-warnings'], cars = Object.keys(CARS).filter((k) => k !== 'concept'), jobs: [string, string[]][] = [['road', ['tests/physics.test.ts', '--basics']], ['crash', ['tests/crash.test.ts']], ['economy', ['tests/economy.test.ts']], ['charges', ['tests/charges.test.ts']], ['reflex', ['tests/reflex.test.ts']]];
for (let i = 0; i < cars.length; i += 4) jobs.push([cars.slice(i, i + 4).join(' '), ['tests/physics.test.ts', '--cars=' + cars.slice(i, i + 4).join(',')]]);
const loud = process.argv.includes('--verbose'); let bad = 0; const next = async (): Promise<void> => { const j = jobs.shift(); if (!j) return; let out = ''; const code = await new Promise((r) => { const p = spawn(process.execPath, [...node, ...j[1]]); p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; }); p.on('close', r); }); if (code) bad++; console.log(`${code ? 'FAILED' : 'passed'}  ${j[0]}`); if (code || loud) console.log(loud ? out : out.split('\n').filter((l) => /^FAIL|Error|^ {4}at/.test(l)).join('\n')); return next(); };
await Promise.all(Array.from({ length: Math.max(1, Math.min(4, availableParallelism())) }, next)); console.log(bad ? `${bad} group(s) failed` : 'All checks passed'); process.exit(bad ? 1 : 0);
