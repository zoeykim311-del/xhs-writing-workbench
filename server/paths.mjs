import { mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const paths = {
  root,
  data: join(root, 'data'),
  database: join(root, 'data', 'showcase.sqlite'),
  backups: join(root, 'data', 'backups'),
  attachments: join(root, 'data', 'attachments'),
  audio: join(root, 'data', 'attachments', 'audio'),
}
export function ensureDataDirectories() {
  ;[paths.data, paths.backups, paths.attachments, paths.audio].forEach((path) => mkdirSync(path, { recursive: true }))
}
