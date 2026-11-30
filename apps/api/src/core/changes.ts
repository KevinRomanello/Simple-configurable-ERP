import { AsyncLocalStorage } from "node:async_hooks";
import type { FastifyInstance, FastifyRequest } from "fastify";

// The numbers of the saves (Ctrl+Z, docs/accesso-e-storico.md, §8.4): every write transaction of the API that can be undone takes a
// number (`runWrite`), the history keeps it on each of its rows, and the answer to the request says which numbers it made, so that
// the site can ask to undo them.

/** The numbers of the saves made while answering the request being handled, and whether its writes can be undone. */
interface Saves {
  ids: number[];
  undoable: boolean;
}
const changeStorage = new AsyncLocalStorage<Saves>();
const changesOf = new WeakMap<FastifyRequest, number[]>();

const WRITES = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** Notes that the request made the save `changeId` (called by `runWrite` after its transaction is committed). */
export function noteChange(changeId: number) {
  changeStorage.getStore()?.ids.push(changeId);
}

/** False inside `withoutUndo`: the writes made there take no number, whatever function makes them. */
export const undoableHere = () => changeStorage.getStore()?.undoable ?? true;

/**
 * Runs `work` so that none of its writes can be undone with Ctrl+Z: for an operation made of the writes of other functions, such as
 * the import from NocoDB (it makes tables, fields and records with the functions of the registry).
 */
export function withoutUndo<T>(work: () => Promise<T>): Promise<T> {
  return changeStorage.run({ ids: changeStorage.getStore()?.ids ?? [], undoable: false }, work);
}

/**
 * A request that writes answers with `X-Change-Ids: 12,13`, the numbers of the saves it made (one for each transaction that changed
 * something and can be undone). Only a successful answer has it: a refused request has nothing to undo.
 */
export function addChangeIds(app: FastifyInstance) {
  app.addHook("onRequest", (request, _reply, done) => {
    if (!WRITES.has(request.method)) return done();
    const list: number[] = [];
    changesOf.set(request, list);
    changeStorage.run({ ids: list, undoable: true }, done);
  });
  app.addHook("onSend", async (request, reply, payload) => {
    const list = changesOf.get(request);
    if (list && list.length > 0 && reply.statusCode < 400) void reply.header("X-Change-Ids", list.join(","));
    return payload;
  });
}
