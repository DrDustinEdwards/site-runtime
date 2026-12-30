// The room itself (doc-room/index.mjs), with the Workers runtime's module stood in so Node can load it.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

registerHooks({
  resolve(specifier, context, next) {
    if (specifier !== "cloudflare:workers") return next(specifier, context);
    return {
      url: "data:text/javascript,export class DurableObject{constructor(c,e){this.ctx=c;this.env=e}};export const env={};",
      shortCircuit: true,
    };
  },
});
const { DocRoom, ROLE_RECHECK_MS } = await import("../doc-room/index.mjs");

test("PLANT: a person removed from a file stops receiving it though their connection only listens", async () => {
  /** @type {number[]} */
  const asked = [];
  /** @type {Array<[string, number]>} */
  const closed = [];
  const listener = (
    /** @type {string} */ id,
    /** @type {number} */ person,
    /** @type {number} */ age,
  ) => ({
    id,
    state: { viewer: { id: person, name: id, access: "edit" }, checkedAt: Date.now() - age },
    close: (/** @type {number} */ code) => closed.push([id, code]),
    setState() {},
  });
  const connections = [
    listener("removed", 1, ROLE_RECHECK_MS * 2),
    listener("kept", 2, ROLE_RECHECK_MS * 2),
    listener("fresh", 1, 0),
  ];
  class Room extends DocRoom {
    get model() {
      return /** @type {import("../doc-room/core.mjs").DocModel} */ (
        /** @type {unknown} */ ({ isSeeded: () => false })
      );
    }
    /** @param {{ id: number }} viewer */
    async access(viewer) {
      asked.push(viewer.id);
      return viewer.id === 2 ? { access: /** @type {const} */ ("edit") } : null;
    }
    getConnections() {
      return /** @type {never} */ (connections);
    }
  }
  const room = new Room(
    /** @type {never} */ ({ id: { toString: () => "room" } }),
    /** @type {never} */ ({}),
  );
  // A stored change is when the room next asks: the removed listener sent nothing for its own check to ride on.
  await room.onSave();
  assert.deepEqual(closed, [["removed", 4403]]);
  // Inside the window nobody is asked again.
  assert.deepEqual(asked, [1, 2]);
});

test("comments brought in a second time are not stored twice", async () => {
  /** @type {Map<string, any>} */
  const rows = new Map();
  let broken = true;
  const store = {
    list: async () => [...rows.values()],
    find: async (/** @type {string} */ id) => rows.get(id) ?? null,
    add: async (/** @type {any} */ comment) => {
      if (broken && rows.size === 1) throw new Error("D1 is down");
      rows.set(comment.id, comment);
    },
  };
  class Room extends DocRoom {
    get model() {
      return /** @type {never} */ ({
        isSeeded: () => true,
        readMeta: () => ({}),
        load() {},
        markdown: () => "text",
      });
    }
    get comments() {
      return /** @type {never} */ (store);
    }
    async mirror() {}
    async __unsafe_ensureInitialized() {}
    sendCustomMessage() {}
    getConnections() {
      return /** @type {never} */ ([]);
    }
  }
  const room = new Room(
    /** @type {never} */ ({
      id: { name: "room", toString: () => "room" },
      storage: { sql: { exec: () => ({ toArray: () => [] }) } },
    }),
    /** @type {never} */ ({}),
  );
  const thread = {
    from: 0,
    to: 4,
    quote: "text",
    comments: [
      { personId: 1, body: "first" },
      { personId: 2, body: "reply" },
    ],
  };
  const input = { markdown: "text", version: "v1", by: "a", threads: [thread] };
  await assert.rejects(room.replace(input), /D1 is down/);
  broken = false;
  await room.replace(input);
  const [first, reply] = [...rows.values()];
  assert.equal(rows.size, 2);
  assert.equal(reply.parentId, first.id);
});
