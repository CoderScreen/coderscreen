import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { describeRoute } from 'hono-openapi';
import { resolver } from 'hono-openapi/zod';
import { z } from 'zod';
import { AppContext } from '@/index';
import { AssetSchema } from '@/schema/asset.zod';
import { AssetService } from '@/services/Asset.service';

export const assetRouter = new Hono<AppContext>()
  // PUT /assets/logo - Upload an organization logo
  .put(
    '/logo',
    describeRoute({
      description: 'Upload an organization logo',
      responses: {
        200: {
          description: 'Logo uploaded successfully',
          content: {
            'application/json': {
              schema: resolver(AssetSchema),
            },
          },
        },
      },
    }),
    zValidator(
      'json',
      z.object({
        data: z.string().describe('The base64 encoded image data'),
      })
    ),
    async (ctx) => {
      const assetService = new AssetService(ctx);
      const body = ctx.req.valid('json');

      // if data is over 10mb, return a 413 error
      if (body.data.length > 10 * 1024 * 1024) {
        throw new HTTPException(413, {
          message: 'Image is too large',
        });
      }

      const result = await assetService.uploadImage(body.data);
      return ctx.json(result, 201);
    }
  )
  // PUT /assets/image - Upload an image for a question description
  .put(
    '/image',
    describeRoute({
      description: 'Upload an image to show in a question description',
      responses: {
        201: {
          description: 'Image uploaded',
          content: { 'application/json': { schema: resolver(AssetSchema) } },
        },
        400: { description: 'Not a supported image type' },
        413: { description: 'Image too large' },
      },
    }),
    zValidator('json', z.object({ data: z.string().describe('Base64 data URL of the image') })),
    async (ctx) => {
      const assetService = new AssetService(ctx);
      const result = await assetService.uploadQuestionImage(ctx.req.valid('json').data);
      return ctx.json(result, 201);
    }
  )
  // GET /assets/files/:key - Serve an uploaded file. Production serves the
  // bucket from ASSETS_URL directly; local dev points ASSETS_URL here.
  .get('/files/:key', async (ctx) => {
    const object = await ctx.env.ASSETS_BUCKET.get(ctx.req.param('key'));
    if (!object) return ctx.notFound();
    return new Response(object.body, {
      headers: {
        'Content-Type': object.httpMetadata?.contentType ?? 'application/octet-stream',
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  });
