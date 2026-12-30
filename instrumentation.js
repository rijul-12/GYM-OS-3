// Next.js calls onRequestError for every uncaught error while rendering a page,
// running a server action or an API route. It is forwarded to BGM's built-in
// error tracker (lib/server/errors.js), on the Node.js runtime only.
export async function register() { }

export async function onRequestError(err, request, context) {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    try {
      const { recordError } = await import('./lib/server/errors.js')
      await recordError({
        source: 'server',
        message: `${err?.name && err.name !== 'Error' ? err.name + ': ' : ''}${err?.message || String(err)}`,
        stack: err?.stack,
        digest: err?.digest,
        path: request?.path,
        userAgent: request?.headers?.['user-agent'],
        kind: context?.routeType,
      })
    } catch { }
  }
}
