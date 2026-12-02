import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const THUMBNAIL_DIMENSIONS = ['style', 'art', 'composition', 'presentation', 'layout', 'device'] as const
type Dimension = (typeof THUMBNAIL_DIMENSIONS)[number]

export function thumbnailInfo(dimension: Dimension, id: string) {
  return {
    thumbnail: `shotluma://catalog/${dimension}/${id}`,
    thumbnailPath: `/img/catalog/${dimension}/${id}`,
  }
}

/** The packaged catalog contains only generated fictional sample renders. */
export async function readCatalogThumbnail(dimension: string, id: string): Promise<Buffer | null> {
  if (!(THUMBNAIL_DIMENSIONS as readonly string[]).includes(dimension) || !/^[a-z][a-z-]{0,35}$/.test(id)) return null
  const here = path.dirname(fileURLToPath(import.meta.url))
  for (const folder of [path.join(here, '..', 'catalog'), path.join(here, 'catalog'), path.join(here, 'thumbnails')]) {
    try {
      return await fs.readFile(path.join(folder, `${dimension}-${id}.jpg`))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  }
  return null
}
