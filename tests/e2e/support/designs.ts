import fs from 'node:fs';
import path from 'node:path';

export interface DesignCase {
  id: string;
  name: string;
  isNew: boolean;
}

const designDir = path.resolve('src/lib/designs');

/**
 * Membaca spec JSON langsung agar test Playwright tidak bergantung pada loader
 * JSON aplikasi. Urutan diurutkan berdasarkan id untuk hasil yang stabil.
 */
export const designCases: DesignCase[] = fs
  .readdirSync(designDir)
  .filter((file) => file.endsWith('.json'))
  .map((file) => {
    const raw = JSON.parse(
      fs.readFileSync(path.join(designDir, file), 'utf8')
    ) as { id: string; name: string; isNew?: boolean };
    return { id: raw.id, name: raw.name, isNew: raw.isNew === true };
  })
  .sort((left, right) => left.id.localeCompare(right.id));
