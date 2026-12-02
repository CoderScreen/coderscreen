import { generateId } from '@coderscreen/common/id';
import { AssetEntity, assetTable } from '@coderscreen/db/asset.db';
import { eq } from 'drizzle-orm';
import { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { useDb } from '@/db/client';
import { AppContext } from '@/index';
import { getSession } from '@/lib/session';

// SVG can carry scripts, so question images are limited to raster formats.
const QUESTION_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
const QUESTION_IMAGE_MAX_BYTES = 5 * 1024 * 1024;

export class AssetService {
  constructor(private readonly ctx: Context<AppContext>) {}

  async uploadImage(base64Data: string) {
    const { user } = getSession(this.ctx, { noActiveOrg: true });
    const db = useDb(this.ctx);

    const assetId = generateId('asset');

    // Extract content type and file extension from base64 data
    const contentTypeMatch = base64Data.match(/^data:([^;]+);base64,/);
    const contentType = contentTypeMatch ? contentTypeMatch[1] : 'image/png';
    const fileType = contentType.split('/')[1] || 'png';
    const key = `${assetId}.${fileType}`;

    const publicUrl = `${this.ctx.env.ASSETS_URL}/${key}`;

    const asset = await db.transaction(async (tx) => {
      const _asset = await tx
        .insert(assetTable)
        .values({
          id: assetId,
          createdAt: new Date().toISOString(),
          userId: user.id,
          url: publicUrl,
          key,
          status: 'active',
        })
        .returning()
        .then((asset) => asset[0]);

      // Convert base64 to binary and upload to r2
      const base64Content = base64Data.replace(/^data:[^;]+;base64,/, '');
      const binaryData = Uint8Array.from(atob(base64Content), (c) => c.charCodeAt(0));

      await this.ctx.env.ASSETS_BUCKET.put(key, binaryData, {
        httpMetadata: {
          contentType,
        },
      });

      return _asset;
    });

    return asset;
  }

  /** An image for a question description, stored in the public assets bucket. */
  async uploadQuestionImage(base64Data: string) {
    const contentType = base64Data.match(/^data:([^;]+);base64,/)?.[1];
    if (!contentType || !QUESTION_IMAGE_TYPES.includes(contentType)) {
      throw new HTTPException(400, { message: 'Use a PNG, JPEG, GIF or WebP image' });
    }
    // Base64 is 4 characters per 3 bytes.
    const bytes = Math.floor((base64Data.length - base64Data.indexOf(',') - 1) * 0.75);
    if (bytes > QUESTION_IMAGE_MAX_BYTES) {
      throw new HTTPException(413, { message: 'Images can be up to 5 MB' });
    }
    return this.uploadImage(base64Data);
  }

  async deleteAsset(asset: AssetEntity) {
    const db = useDb(this.ctx);

    await db.transaction(async (tx) => {
      await this.ctx.env.ASSETS_BUCKET.delete(asset.key);

      await tx.update(assetTable).set({ status: 'deleted' }).where(eq(assetTable.id, asset.id));
    });
  }
}
