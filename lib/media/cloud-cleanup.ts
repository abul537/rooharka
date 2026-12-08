import { destroyFiles } from '@/lib/media/storage'
import type { CloudRef } from '@/lib/admin/products'

/**
 * Removes files from Cloudinary after a product or photo is deleted: the store's own account or the platform's
 * built-in storage, whichever holds each file. Best effort: the database is already correct, so failures are only logged.
 */
export const destroyCloudFiles = (storeId: string, refs: (CloudRef | null)[]) => destroyFiles(storeId, refs)
