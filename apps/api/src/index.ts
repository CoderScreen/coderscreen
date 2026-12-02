import type { DurableObject } from 'cloudflare:workers';
import { switchPort } from '@cloudflare/containers';
import { getSandbox } from '@cloudflare/sandbox';
import * as Sentry from '@sentry/cloudflare';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { Hono } from 'hono';
import { except } from 'hono/combine';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { openAPISpecs } from 'hono-openapi';
import { runQueue, runScheduled } from '@/jobs';
import { useAuth } from '@/lib/auth';
import { classifyError } from '@/lib/errorResponse';
import { checkHealth, pingPostgres } from '@/lib/health';
import { reportError } from '@/lib/report';
import { getSentryOptions } from '@/lib/sentry';
import { getBilling } from '@/lib/session';
import { CoderScreenMcp } from '@/mcp/agent';
import { handleMcpSSE, handleMcpStreamable } from '@/mcp/handler';
import { apiKeyMiddleware } from '@/middleware/apiKey.middleware';
import { authMiddleware } from '@/middleware/auth.middleware';
import { RoomServer as PartyServer } from '@/partykit/room.do';
import { apiKeyRouter } from '@/routes/apiKey.routes';
import { billingRouter } from '@/routes/billing.routes';
import { templateRouter } from '@/routes/template.routes';
import { publicApiRouter } from '@/routes/v1';
import { webhookRouter } from '@/routes/webhook.routes';
import { PublicRoomSchema } from '@/schema/room.zod';
import { AppFactory, appFactoryMiddleware } from '@/services/AppFactory';
import { auth } from '../better-auth.config';
import { WhiteboardDurableObject } from './durable-objects/whiteboard.do';
import { PrivateRoomServer } from './partykit/privateRoom.do';
import { candidateAssessmentRouter } from './routes/assessment/candidateAssessment.routes';
import { assessmentRouter, candidateRouter } from './routes/assessment.routes';
import { assetRouter } from './routes/asset.routes';
import { questionLibraryRouter } from './routes/questionLibrary.routes';
import { publicRoomRouter } from './routes/room/publicRoom.routes';
import { roomRouter } from './routes/room.routes';
import { supportRouter } from './routes/support.routes';
import { SandboxDO as Sandbox } from './sandbox/SandboxDO';

export interface AppContext {
  Variables: {
    appFactory: AppFactory;
    db: PostgresJsDatabase;

    // auth stuff
    user:
      | (typeof auth.$Infer.Session.user & {
          isOnboarded: boolean;
        })
      | null;
    session:
      | (typeof auth.$Infer.Session.session & {
          activeOrganizationId: string | null;
        })
      | null;

    // public stuff
    publicRoom: PublicRoomSchema | null;

    // data stuff
    subscription: Awaited<ReturnType<typeof getBilling>> | null;
  };
  Bindings: Env;
}

const app = new Hono<AppContext>()
  .use(logger())
  .get('/', (ctx) => {
    return ctx.text(
      'Welcome to CoderScreen API. Visit https://docs.coderscreen.com for documentation.',
      200
    );
  })
  .get('/health', async (ctx) => {
    const { ok } = await checkHealth(() =>
      pingPostgres(ctx.env.HYPERDRIVE?.connectionString ?? ctx.env.INFISCAL_DATABASE_URL)
    );
    return ctx.text(ok ? 'ok' : 'unhealthy', ok ? 200 : 503);
  })
  .use((ctx, next) => {
    return cors({
      origin: ctx.env.FE_APP_URL,
      credentials: true,
    })(ctx, next);
  })
  .use(appFactoryMiddleware)
  .all('/auth/*', (ctx) => {
    return useAuth(ctx).handler(ctx.req.raw);
  })
  .use(
    '*',
    except(
      [
        '/webhook/*',
        '/v1/*',
        '/mcp',
        '/mcp/*',
        '/sse',
        '/sse/*',
        '/rooms/:roomId/public/*',
        '/assessments/:subId/take',
        '/assessments/:subId/take/*',
        '/assets/files/*',
        '/openapi',
      ],
      authMiddleware
    )
  )
  // Public API: separate surface authenticated with an org API key (never a
  // session cookie), so keys can't reach the internal routes below.
  .use('/v1/*', apiKeyMiddleware)
  .route('/v1', publicApiRouter)
  // Hosted MCP server wrapping /v1 (same API-key auth). Handlers verify the key
  // then hand off to the CoderScreenMcp Durable Object.
  .all('/mcp', handleMcpStreamable)
  .all('/mcp/*', handleMcpStreamable)
  .all('/sse', handleMcpSSE)
  .all('/sse/*', handleMcpSSE)
  .route('/api-keys', apiKeyRouter)
  .route('/webhook', webhookRouter)
  .route('/rooms/:roomId/public', publicRoomRouter)
  .route('/assets', assetRouter)
  .route('/templates', templateRouter)
  .route('/rooms', roomRouter)
  .route('/billing', billingRouter)
  .route('/assessments', candidateAssessmentRouter)
  .route('/assessments', assessmentRouter)
  .route('/candidates', candidateRouter)
  .route('/questions', questionLibraryRouter)
  .route('/support', supportRouter)
  .onError((err, ctx) => {
    const cfRayId = ctx.req.header('cf-ray') ?? crypto.randomUUID();
    const { status, message, report } = classifyError(err);

    // Hono handles the error here, so the Worker never sees it as unhandled.
    // `cfRayId` is echoed to the client and tagged so support requests can be
    // traced back to the event.
    if (report) {
      reportError(err, { tags: { cfRayId } });
    }

    return ctx.json(
      { id: cfRayId, timestamp: new Date().toISOString(), message },
      status as ContentfulStatusCode
    );
  });

app.get(
  '/openapi',
  openAPISpecs(app, {
    documentation: {
      info: {
        title: 'CoderScreen API',
        version: '1.0.0',
        description: 'API for coder screen',
      },
      servers: [
        {
          url: 'https://api.coderscreen.com',
        },
      ],
    },
  })
);

// Preview proxy: route subdomain requests like {port}-{sandboxId}-{token}.hostname to the sandbox container
function extractSandboxRoute(url: URL) {
  // Pattern: {port}-{sandboxId}-{16-char-token}.{hostname}
  const match = url.hostname.match(/^(\d{4,5})-([^.-][^.]*?[^.-]|[^.-])-([a-z0-9_-]{16})\.(.+)$/);
  if (!match) return null;

  const port = parseInt(match[1], 10);
  const sandboxId = match[2];
  const token = match[3];
  if (sandboxId.length > 63) return null;

  return { port, sandboxId, token, path: url.pathname || '/' };
}

async function proxyToSandbox(request: Request, env: Env): Promise<Response | null> {
  try {
    const url = new URL(request.url);
    const route = extractSandboxRoute(url);
    if (!route) return null;

    const { sandboxId, port, path } = route;
    const sandbox = getSandbox(env.SANDBOX, sandboxId);

    // WebSocket upgrade → must use fetch() (bypasses JSRPC serialization)
    if (request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      return await sandbox.fetch(switchPort(request, port));
    }

    const proxyUrl = `http://localhost:${port}${path}${url.search}`;
    const proxyRequest = new Request(proxyUrl, {
      method: request.method,
      headers: request.headers,
      body: request.body,
      // @ts-expect-error duplex required for body streaming
      duplex: 'half',
    });

    return await sandbox.containerFetch(proxyRequest, port);
  } catch (error) {
    console.error('[preview-proxy] error:', error);
    reportError(error, { tags: { feature: 'preview-proxy' } });
    return new Response('Preview proxy error', { status: 502 });
  }
}

export default Sentry.withSentry(getSentryOptions, {
  fetch: async (request: Request, env: Env, ctx: ExecutionContext) => {
    const previewResponse = await proxyToSandbox(request, env);
    if (previewResponse) return previewResponse;
    return app.fetch(request, env, ctx);
  },
  scheduled: async (controller: ScheduledController, env: Env, ctx: ExecutionContext) => {
    await runScheduled(controller.cron, env, ctx);
  },
  queue: async (batch: MessageBatch, env: Env, ctx: ExecutionContext) => {
    await runQueue(batch, env, ctx);
  },
});

export type AppRouter = typeof app;

// Wrap the collaboration Durable Objects so unhandled errors and traces inside
// them (websocket message handlers, alarms) are reported to Sentry too. Each is
// cast back to its original class type: the instrumentation widens the
// constructor type, which would otherwise flow into the generated `env.*` DO
// bindings and collapse their RPC return types to `unknown`.
//
// `Sandbox` (the @cloudflare/sandbox container class) is intentionally left
// uninstrumented: wrapping it makes TS unable to resolve the `getSandbox()` RPC
// stub types, breaking type inference across every sandbox call site. Its
// errors still surface through the instrumented API request path, console logs,
// and Cloudflare's own observability.
const InstrumentedPartyServer = Sentry.instrumentDurableObjectWithSentry(
  getSentryOptions,
  PartyServer
) as typeof PartyServer;
const InstrumentedPrivateRoomServer = Sentry.instrumentDurableObjectWithSentry(
  getSentryOptions,
  PrivateRoomServer
) as typeof PrivateRoomServer;
// WhiteboardDurableObject doesn't extend the `DurableObject` base class, but it
// has the required `(state, env)` constructor and `fetch` handler, so it's a
// valid DO at runtime — cast it to satisfy the instrumentation's constraint.
const InstrumentedWhiteboardDurableObject = Sentry.instrumentDurableObjectWithSentry(
  getSentryOptions,
  WhiteboardDurableObject as unknown as new (
    state: DurableObjectState,
    env: Env
  ) => DurableObject<Env>
) as unknown as typeof WhiteboardDurableObject;

export {
  Sandbox,
  CoderScreenMcp,
  InstrumentedPartyServer as PartyServer,
  InstrumentedPrivateRoomServer as PrivateRoomServer,
  InstrumentedWhiteboardDurableObject as WhiteboardDurableObject,
};
