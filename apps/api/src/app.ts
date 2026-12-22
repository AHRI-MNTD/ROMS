import "./utils/asyncErrors";
import express from "express";
import helmet from "helmet";
import cors from "cors";
import { json } from "body-parser";
import { ApolloServer } from "@apollo/server";
import { expressMiddleware } from "@apollo/server/express4";
import { ApolloServerPluginDrainHttpServer } from "@apollo/server/plugin/drainHttpServer";
import { createServer } from "http";

import { env } from "./env";
import { logger } from "./utils/logger";
import { requireAuth } from "./auth/auth.middleware";
import { typeDefs } from "./graphql/schema";
import { resolvers } from "./graphql/resolvers";

import authRouter from "./auth/auth.routes";
import catalogRouter from "./catalog/catalog.routes";
import architectureRouter from "./architecture/architecture.routes";
import biospecimenRouter from "./domains/biospecimen.routes";
import inventoryRouter from "./domains/inventory.routes";
import reagentRouter from "./domains/reagent.routes";
import qmsRouter from "./domains/qms.routes";
import labWorkflowRouter from "./domains/labWorkflow.routes";
import dataManagementRouter from "./domains/dataManagement.routes";
import infrastructureRouter from "./domains/infrastructure.routes";
import hrRouter from "./domains/hr.routes";
import financeRouter from "./domains/finance.routes";
import participantRouter from "./domains/participant.routes";
import regulatoryRouter from "./domains/regulatory.routes";

import openApiSpec from "./openapi/openapi.json";

export async function buildApp() {
  const app = express();
  const httpServer = createServer(app);

  // Trust first proxy (e.g. Nginx reverse proxy) for secure client IP extraction
  app.set("trust proxy", 1);

  // ─── Security & middleware ──────────────────────────────────────────────────
  app.use(
    helmet({
      contentSecurityPolicy: env.NODE_ENV === "production",
      crossOriginEmbedderPolicy: env.NODE_ENV === "production",
    })
  );

  const allowedOrigins = env.CORS_ORIGINS.split(",").map((s) => s.trim());
  app.use(cors({ origin: allowedOrigins, credentials: true }));
  app.use(json({ limit: "10mb" }));

  // ─── Health ───────────────────────────────────────────────────────────────
  app.get("/healthz", (_req, res) => {
    res.json({ status: "ok", uptime: process.uptime(), version: "0.1.0" });
  });

  // ─── OpenAPI spec ─────────────────────────────────────────────────────────
  app.get("/openapi.json", (_req, res) => res.json(openApiSpec));

  // ─── REST routes ──────────────────────────────────────────────────────────
  app.use(["/auth", "/api/auth"], authRouter);
  app.use(["/catalog", "/api/catalog"], catalogRouter);
  app.use(["/architecture", "/api/architecture"], architectureRouter);
  app.use(["/domains/biospecimen", "/api/domains/biospecimen"], biospecimenRouter);
  app.use(["/domains/inventory", "/api/domains/inventory"], inventoryRouter);
  app.use(["/domains/reagent-inventory", "/api/domains/reagent-inventory"], reagentRouter);
  app.use(["/domains/qms", "/api/domains/qms"], qmsRouter);
  app.use(["/domains/lab-workflow", "/api/domains/lab-workflow"], labWorkflowRouter);
  app.use(["/domains/data-management", "/api/domains/data-management"], dataManagementRouter);
  app.use(["/domains/infrastructure", "/api/domains/infrastructure"], infrastructureRouter);
  app.use(["/domains/hr", "/api/domains/hr"], hrRouter);
  app.use(["/domains/finance", "/api/domains/finance"], financeRouter);
  app.use(["/domains/participant", "/api/domains/participant"], participantRouter);
  app.use(["/domains/regulatory", "/api/domains/regulatory"], regulatoryRouter);

  // ─── GraphQL ──────────────────────────────────────────────────────────────
  const apolloServer = new ApolloServer({
    typeDefs,
    resolvers,
    plugins: [ApolloServerPluginDrainHttpServer({ httpServer })],
  });

  await apolloServer.start();

  app.use(
    "/graphql",
    requireAuth,
    cors({ origin: allowedOrigins, credentials: true }),
    json(),
    expressMiddleware(apolloServer, {
      context: async ({ req }) => ({
        user: (req as express.Request).user,
      }),
    })
  );

  // ─── Error handler ────────────────────────────────────────────────────────
  app.use((err: any, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (res.headersSent) return;
    const prismaCode: string | undefined = err?.code;
    const name: string = err?.constructor?.name || err?.name || "";

    // Malformed JSON bodies / oversized payloads from body-parser
    if (typeof err?.status === "number" && err.status >= 400 && err.status < 500) {
      res.status(err.status).json({ code: "BAD_REQUEST", message: err.type === "entity.too.large" ? "Request body too large" : "Malformed request" });
      return;
    }
    if (name === "PrismaClientValidationError") {
      res.status(400).json({ code: "VALIDATION_ERROR", message: "Invalid request parameters" });
      return;
    }
    if (prismaCode === "P2025") {
      res.status(404).json({ code: "NOT_FOUND", message: "Record not found" });
      return;
    }
    if (prismaCode === "P2002") {
      res.status(409).json({ code: "CONFLICT", message: "A record with the same unique value already exists" });
      return;
    }
    if (prismaCode === "P2034") {
      res.status(409).json({ code: "RETRY", message: "The record was changed by another user at the same time. Please try again." });
      return;
    }
    if (prismaCode === "P2010" && /22023|22P02|invalid input/i.test(String(err?.message))) {
      res.status(400).json({ code: "VALIDATION_ERROR", message: "Invalid request parameters" });
      return;
    }

    logger.error({ err, method: req.method, url: req.originalUrl, userId: req.user?.id }, "Unhandled request error");
    res.status(500).json({
      code: "INTERNAL_ERROR",
      message: env.NODE_ENV === "production" ? "An unexpected error occurred" : err?.message,
    });
  });

  return { app, httpServer };
}
