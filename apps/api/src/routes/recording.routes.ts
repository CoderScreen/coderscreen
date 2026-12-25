import { idString } from '@coderscreen/common/id';
import { recordingTable } from '@coderscreen/db/recording.db';
import { and, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { describeRoute } from 'hono-openapi';
import { validator as zValidator } from 'hono-openapi/zod';
import { z } from 'zod';
import { useDb } from '@/db/client';
import type { AppContext } from '@/index';
import { getSession } from '@/lib/session';
import { RecordingObjects } from '@/recording/objects';

export const recordingRouter = new Hono<AppContext>()
  // GET /recordings/:id/streams/:stream/segments/:seq - One piece of a recording
  .get(
    '/:id/streams/:stream/segments/:seq',
    describeRoute({
      description: 'Get one segment of a recording, in the format of packages/recording',
      responses: {
        200: { description: 'The segment' },
        404: { description: 'No such recording or segment' },
      },
    }),
    zValidator(
      'param',
      z.object({
        id: idString('recording'),
        stream: z.string().regex(/^[a-z]+$/),
        seq: z.coerce.number().int().min(0),
      })
    ),
    async (ctx) => {
      const { orgId } = getSession(ctx);
      const { id, stream, seq } = ctx.req.valid('param');
      const [recording] = await useDb(ctx)
        .select({ id: recordingTable.id })
        .from(recordingTable)
        .where(and(eq(recordingTable.id, id), eq(recordingTable.organizationId, orgId)));
      const segment =
        recording &&
        (await new RecordingObjects(ctx.env.RECORDINGS_BUCKET, orgId, id).get(stream, seq));
      if (!segment) throw new HTTPException(404, { message: 'Recording not found' });
      return ctx.body(segment as Uint8Array<ArrayBuffer>, 200, {
        'Content-Type': 'application/octet-stream',
        // A finished segment never changes, but the recording can be deleted.
        'Cache-Control': 'private, max-age=3600',
      });
    }
  );
