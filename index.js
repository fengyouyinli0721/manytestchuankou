/** An owner-authenticated, read-only bridge to DSH's official window login URL. */
export const name = 'dsh-many-windows';
export const inject = ['connection', 'webApp'];

export function apply(ctx) {
  ctx.connection.fetch.register({
    path: '/api/many-windows/launch-url',
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch() {
      return Response.json({
        url: ctx.connection.authenticatedUrl(ctx.webApp.getAdvertisedUrl()),
      }, { headers: { 'Cache-Control': 'no-store', 'Pragma': 'no-cache' } });
    },
  });
}
