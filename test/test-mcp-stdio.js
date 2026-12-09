import assert from "node:assert/strict";
import { handleJsonRpcRequest } from "../dist/cli/mcp-stdio.js";

const initRes = handleJsonRpcRequest({ jsonrpc: "2.0", id: 1, method: "initialize" });
assert.equal(initRes.result.serverInfo.name, "agentsub-mcp");

const listRes = handleJsonRpcRequest({ jsonrpc: "2.0", id: 2, method: "tools/list" });
const names = listRes.result.tools.map((t) => t.name);
assert.deepEqual(names, ["agentsub_list_plans", "agentsub_subscribe", "agentsub_cancel"]);

const plansRes = handleJsonRpcRequest({
  jsonrpc: "2.0",
  id: 3,
  method: "tools/call",
  params: { name: "agentsub_list_plans", arguments: {} },
});
const plansPayload = JSON.parse(plansRes.result.content[0].text);
assert.ok(plansPayload.plans.length >= 2);

const subRes = handleJsonRpcRequest({
  jsonrpc: "2.0",
  id: 4,
  method: "tools/call",
  params: {
    name: "agentsub_subscribe",
    arguments: {
      planId: "plan-starter-xlm",
      subscriberPublicKey: "GBHM5SCH2R5W5S63HVMQCXOFGCEXPSE2KL4GYRJY7GRTL4MYDB6M2CKY",
    },
  },
});
const sub = JSON.parse(subRes.result.content[0].text);
assert.equal(sub.status, "ACTIVE");

const cancelRes = handleJsonRpcRequest({
  jsonrpc: "2.0",
  id: 5,
  method: "tools/call",
  params: { name: "agentsub_cancel", arguments: { subscriptionId: sub.subscriptionId } },
});
const cancelled = JSON.parse(cancelRes.result.content[0].text);
assert.equal(cancelled.status, "CANCELLED");

console.log("PASS: test-mcp-stdio.js (5 MCP JSON-RPC tests passed, 0 failed)");
