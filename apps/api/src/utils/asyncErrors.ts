/**
 * Express 4 does not catch errors thrown from async route handlers: a rejected
 * promise becomes an unhandled rejection and Node terminates the whole API
 * process. This patch routes such rejections to Express's error handler, for
 * every router in the application (same approach as `express-async-errors`).
 *
 * Must be imported before any router is created.
 */
// eslint-disable-next-line @typescript-eslint/no-var-requires
const Layer = require("express/lib/router/layer");

if (!Layer.prototype.__romsAsyncPatched) {
  Layer.prototype.handle_request = function handleRequest(req: unknown, res: unknown, next: (err?: unknown) => void) {
    const fn = this.handle;
    if (fn.length > 3) {
      // Error-handling middleware is not called for normal requests
      return next();
    }
    try {
      const result = fn(req, res, next);
      if (result && typeof result.catch === "function") {
        result.catch((err: unknown) => next(err ?? new Error("Async handler rejected")));
      }
    } catch (err) {
      next(err);
    }
  };
  Layer.prototype.__romsAsyncPatched = true;
}

export {};
