import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** Reports and screenshots (uploaded as the web-demo-<sha> artifact). */
export const OUT_DIR = path.resolve(HERE, '../../../.cache/web-demo');
