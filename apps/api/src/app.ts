import cookie from "@fastify/cookie";
import Fastify, { type FastifyPluginAsync } from "fastify";
import { ZodError } from "zod";
import { loadAuthConfig, type AuthConfig } from "./core/auth-config";
import { env } from "./core/env";
import { addChangeIds } from "./core/changes";
import { AppError, badValueMessage, changesNothing, postgresCode, retryMessage } from "./core/errors";
import { addSecurity, DEFAULT_RATE_LIMITS, type RateLimits } from "./core/security";
// what the modules and the bridges answer to the core and to each other: every contract, read once (wiring.ts)
import "./wiring";
import { addModuleGate, appModulesRoutes } from "./platform/appmodules/appmodules.routes";
import { addAuthHook, authRoutes } from "./platform/auth/auth.routes";
import { createGoogleClient, type GoogleClient } from "./platform/auth/google";
import { areasRoutes } from "./platform/areas/areas.routes";
import { auditRoutes } from "./platform/audit/audit.routes";
import { changesRoutes } from "./platform/changes/changes.routes";
import { budgetRoutes } from "./modules/budget/budget.routes";
import { budgetLookupsRoutes } from "./modules/budget/lookups.routes";
import { cashRoutes } from "./modules/treasury/cash.routes";
import { cashflowRoutes } from "./modules/budget/cashflow.routes";
import { fundsRoutes } from "./modules/budget/funds.routes";
import { healthRoutes } from "./platform/health/health.routes";
import { inventoryRoutes } from "./modules/inventory/inventory.routes";
import { labelsRoutes } from "./platform/labels/labels.routes";
import { lookupsRoutes } from "./platform/lookups/lookups.routes";
import { addSeasonHook, seasonsRoutes } from "./platform/seasons/seasons.routes";
import { suppliersRoutes } from "./modules/budget/suppliers.routes";
import { usersRoutes } from "./platform/users/users.routes";
import { viewsRoutes } from "./modules/budget/views.routes";
import { settingsRoutes } from "./platform/settings/settings.routes";
import { registryRoutes } from "./modules/registry/registry.routes";
import { rolesyncRoutes } from "./bridges/registry-access/rolesync.routes";
import { treasuryBudgetRoutes } from "./bridges/treasury-budget/treasury-budget.routes";
import { inventoryBudgetRoutes } from "./bridges/inventory-budget/inventory-budget.routes";

export interface AppOptions {
  /** Defaults to the values of the environment. */
  config?: AuthConfig;
  /** Defaults to the real Google when it is configured, none otherwise. Tests pass a fake. */
  google?: GoogleClient | null;
  /** Requests per minute per address; `false` turns the limit off (most tests do). */
  rateLimits?: RateLimits | false;
  /** Take the client address from X-Forwarded-For. Defaults to TRUST_PROXY. */
  trustProxy?: boolean;
}

// Built separately from main.ts so tests can call app.inject() without opening a port.
export function buildApp(options: AppOptions = {}) {
  const config = options.config ?? loadAuthConfig();
  const google =
    options.google !== undefined
      ? options.google
      : config.google
        ? createGoogleClient({ ...config.google, redirectUri: new URL("/api/auth/callback", config.publicUrl).toString() })
        : null;
  const app = Fastify({ logger: process.env.NODE_ENV !== "test", trustProxy: options.trustProxy ?? env.TRUST_PROXY });
  addSecurity(app, options.rateLimits ?? DEFAULT_RATE_LIMITS);
  app.register(cookie);

  // One place that turns failures into HTTP answers: expected errors keep their status,
  // bad input is a 400, anything else is logged and hidden behind a generic 500.
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      return reply.code(error.status).send({ error: error.message, ...(error.code ? { code: error.code } : {}), ...(error.details === undefined ? {} : { details: error.details }) });
    }
    if (error instanceof ZodError) {
      return reply.code(400).send({ error: "Invalid input", issues: error.issues });
    }
    // Last line of defence for rules the services did not check first: the database says no.
    const code = postgresCode(error);
    if (code === "23505") return reply.code(409).send({ error: "This value already exists" });
    if (code === "23503") return reply.code(409).send({ error: "This item is still in use, or refers to something that does not exist" });
    if (code === "23514") return reply.code(400).send({ error: "A value is out of its allowed range" });
    const retry = retryMessage(code);
    if (retry) return reply.code(409).send({ error: retry });
    const badValue = badValueMessage(code);
    if (badValue) return reply.code(400).send({ error: badValue });
    if (changesNothing(error)) return reply.code(400).send({ error: "There is nothing to change" });
    const status = (error as { statusCode?: number }).statusCode ?? 500;
    if (status < 500) return reply.code(status).send({ error: (error as Error).message });
    request.log.error(error);
    return reply.code(500).send({ error: "Internal error" });
  });

  app.register(
    async (api) => {
      addAuthHook(api, config); // before any route, so every route below is protected
      addSeasonHook(api); // the season chosen in the menu, for every route below
      addModuleGate(api); // the modules an admin turned off do not answer (docs/moduli.md)
      addChangeIds(api); // a write answers with the numbers of its saves, for Ctrl+Z (docs/accesso-e-storico.md, §8.4)
      await api.register(healthRoutes);
      await api.register(authRoutes, { config, google });
      await api.register(usersRoutes);
      await api.register(auditRoutes);
      await api.register(changesRoutes);
      await api.register(lookupsRoutes);
      await api.register(seasonsRoutes);
      await api.register(areasRoutes);
      await api.register(settingsRoutes);
      await api.register(labelsRoutes);
      // a module and a bridge answer under their own name and nowhere else (/api/budget/…, /api/treasury-budget/…): the prefix is its key,
      // given here, so a route file never writes it and the gate of the switches turns off all of it (docs/moduli-architettura.md, §8.2)
      const owned: [key: string, routes: FastifyPluginAsync[]][] = [
        ["budget", [budgetRoutes, budgetLookupsRoutes, fundsRoutes, suppliersRoutes, cashflowRoutes, viewsRoutes]],
        ["treasury", [cashRoutes]],
        ["inventory", [inventoryRoutes]],
        ["registry", [registryRoutes]],
        ["treasury-budget", [treasuryBudgetRoutes]],
        ["inventory-budget", [inventoryBudgetRoutes]],
        ["registry-access", [(registryAccess) => rolesyncRoutes(registryAccess, { adminEmails: config.adminEmails })]],
      ];
      for (const [key, routes] of owned) for (const part of routes) await api.register(part, { prefix: `/${key}` });
      await api.register(appModulesRoutes);
    },
    { prefix: "/api" },
  );
  return app;
}
