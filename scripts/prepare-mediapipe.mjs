import { copyFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';

const sourceDirectory = path.resolve('node_modules/@mediapipe/tasks-vision/wasm');
const targetDirectory = path.resolve('public/mediapipe/wasm');
const files = ['vision_wasm_internal.js', 'vision_wasm_internal.wasm'];

if (!existsSync(sourceDirectory)) {
  console.error(
    'Aset MediaPipe tidak ditemukan. Jalankan `npm install` sebelum build.'
  );
  process.exit(1);
}

rmSync(targetDirectory, { recursive: true, force: true });
mkdirSync(targetDirectory, { recursive: true });

for (const file of files) {
  const source = path.join(sourceDirectory, file);
  if (!existsSync(source)) {
    console.error(`Aset MediaPipe tidak lengkap: ${file} tidak ditemukan.`);
    process.exit(1);
  }
  copyFileSync(source, path.join(targetDirectory, file));
}

console.log(`Aset MediaPipe disalin ke ${path.relative(process.cwd(), targetDirectory)}.`);
