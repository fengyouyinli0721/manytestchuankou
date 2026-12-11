import { createHostRunner, createManyWindowsTool, ManyWindowsError } from './host-runner.js';

export const name = 'dsh-many-windows';
export const inject = ['connection', 'webApp', 'sessionController', 'tools'];
const headers = { 'Cache-Control': 'no-store', 'Pragma': 'no-cache' };

function launchRoute(ctx) {
  return {
    path: '/api/many-windows/launch-url', methods: ['GET'], requestBody: 'buffered',
    async fetch() {
      return Response.json({
        url: ctx.connection.authenticatedUrl(ctx.webApp.getAdvertisedUrl()),
      }, { headers });
    },
  };
}

function operationRoute(action, runner) {
  return {
    path: `/api/many-windows/${action}`, methods: ['POST'], requestBody: 'buffered',
    async fetch(request) {
      try {
        let body;
        try { body = await request.json(); }
        catch { throw new ManyWindowsError('many-windows/invalid-json', 'Expected a JSON request body'); }
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
          throw new ManyWindowsError('many-windows/invalid-request', 'Expected a JSON object');
        }
        return Response.json(await runner[action](body, { signal: request.signal }), { headers });
      } catch (error) {
        const known = error instanceof ManyWindowsError;
        return Response.json({
          error: {
            code: known ? error.code : 'many-windows/outcome-unknown',
            message: error instanceof Error ? error.message : String(error),
            definitive: known,
          },
        }, { status: known ? error.status : 500, headers });
      }
    },
  };
}

/** Exact Connection routes inherit authentication and its owner-only fence. */
export function apply(ctx) {
  // Preserve the original read-only bridge's minimal hand-built import/apply stub.
  if (!ctx.effect && !ctx.sessionController && !ctx.tools) {
    return ctx.connection.fetch.register(launchRoute(ctx));
  }
  const runner = createHostRunner(ctx.sessionController);
  return ctx.effect(() => {
    const disposers = [];
    try {
      disposers.push(ctx.connection.fetch.register(launchRoute(ctx)));
      for (const action of ['prepare', 'start', 'status']) {
        disposers.push(ctx.connection.fetch.register(operationRoute(action, runner)));
      }
      disposers.push(ctx.tools.register(createManyWindowsTool(runner)));
    } catch (error) {
      for (const dispose of disposers.reverse()) void Promise.resolve(dispose()).catch(() => {});
      void runner.dispose();
      throw error;
    }
    return async () => {
      await Promise.allSettled(disposers.reverse().map(dispose => dispose()));
      await runner.dispose();
    };
  }, 'many-windows: routes, tool and Host batch lifetime');
}
