#!/usr/bin/env node
/**
 * AgentSub standalone MCP STDIO server (JSON-RPC 2.0) for Claude Desktop & Cursor.
 * Exposes: agentsub_subscribe, agentsub_list_plans, agentsub_cancel.
 */

import * as readline from "node:readline";

export interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface SubscriptionPlan {
  planId: string;
  name: string;
  priceXlm: string;
  intervalSeconds: number;
  description: string;
}

export interface ActiveSubscription {
  subscriptionId: string;
  planId: string;
  subscriberPublicKey: string;
  maxCapXlm: string;
  status: "ACTIVE" | "CANCELLED";
  createdAt: string;
}

const DEFAULT_PLANS: SubscriptionPlan[] = [
  {
    planId: "plan-starter-xlm",
    name: "AgentSub Starter",
    priceXlm: "1.00",
    intervalSeconds: 86400,
    description: "Daily scoped micro-allowance for autonomous agent API calls",
  },
  {
    planId: "plan-pro-xlm",
    name: "AgentSub Pro",
    priceXlm: "10.00",
    intervalSeconds: 2592000,
    description: "Monthly recurring Soroban auto-debit allowance with cap protection",
  },
];

const subscriptions = new Map<string, ActiveSubscription>();

export const MCP_TOOLS = [
  {
    name: "agentsub_list_plans",
    description: "List available AgentSub recurring subscription plans on Stellar Soroban.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "agentsub_subscribe",
    description: "Create a scoped recurring subscription for an AI agent.",
    inputSchema: {
      type: "object",
      properties: {
        planId: { type: "string", description: "Target plan ID (e.g. plan-starter-xlm)" },
        subscriberPublicKey: { type: "string", description: "Stellar G... public key of subscriber" },
        maxCapXlm: { type: "string", description: "Optional max XLM cap per cycle" },
      },
      required: ["planId", "subscriberPublicKey"],
      additionalProperties: false,
    },
  },
  {
    name: "agentsub_cancel",
    description: "Cancel an active AgentSub recurring subscription by ID.",
    inputSchema: {
      type: "object",
      properties: {
        subscriptionId: { type: "string", description: "Subscription ID to cancel" },
      },
      required: ["subscriptionId"],
      additionalProperties: false,
    },
  },
];

export function handleJsonRpcRequest(req: JsonRpcRequest): Record<string, unknown> | null {
  const id = req.id ?? null;

  if (req.method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "agentsub-mcp", version: "0.1.0" },
      },
    };
  }

  if (req.method === "notifications/initialized") {
    return null;
  }

  if (req.method === "tools/list") {
    return { jsonrpc: "2.0", id, result: { tools: MCP_TOOLS } };
  }

  if (req.method === "tools/call") {
    const params = req.params ?? {};
    const name = String(params.name ?? "");
    const args = (params.arguments as Record<string, unknown> | undefined) ?? {};

    if (name === "agentsub_list_plans") {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify({ plans: DEFAULT_PLANS }) }],
        },
      };
    }

    if (name === "agentsub_subscribe") {
      const planId = String(args.planId ?? "");
      const subscriberPublicKey = String(args.subscriberPublicKey ?? "");
      const plan = DEFAULT_PLANS.find((p) => p.planId === planId);
      if (!plan) {
        return {
          jsonrpc: "2.0",
          id,
          error: { code: -32602, message: `Unknown planId: ${planId}` },
        };
      }
      if (!subscriberPublicKey.startsWith("G")) {
        return {
          jsonrpc: "2.0",
          id,
          error: { code: -32602, message: "subscriberPublicKey must be a valid Stellar G... address" },
        };
      }
      const subId = `sub_${Date.now()}_${subscriptions.size + 1}`;
      const record: ActiveSubscription = {
        subscriptionId: subId,
        planId,
        subscriberPublicKey,
        maxCapXlm: String(args.maxCapXlm ?? plan.priceXlm),
        status: "ACTIVE",
        createdAt: new Date().toISOString(),
      };
      subscriptions.set(subId, record);
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(record) }],
        },
      };
    }

    if (name === "agentsub_cancel") {
      const subscriptionId = String(args.subscriptionId ?? "");
      const existing = subscriptions.get(subscriptionId);
      if (!existing) {
        return {
          jsonrpc: "2.0",
          id,
          error: { code: -32602, message: `Subscription not found: ${subscriptionId}` },
        };
      }
      existing.status = "CANCELLED";
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(existing) }],
        },
      };
    }

    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Unknown tool: ${name}` },
    };
  }

  return {
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: `Method not found: ${req.method}` },
  };
}

export function startStdioServer(): void {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on("line", (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const req = JSON.parse(trimmed) as JsonRpcRequest;
      const res = handleJsonRpcRequest(req);
      if (res !== null) {
        process.stdout.write(`${JSON.stringify(res)}\n`);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      process.stdout.write(
        `${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message } })}\n`,
      );
    }
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  startStdioServer();
}
