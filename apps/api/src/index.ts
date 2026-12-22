import cluster from "node:cluster";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { startClusterRelay } from "./utils/clusterBus";

function loadEnvFile(filePath: string) {
  if (!existsSync(filePath)) {
    return;
  }

  const content = readFileSync(filePath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }

    const separatorIndex = trimmed.indexOf("=");
    if (separatorIndex === -1) {
      continue;
    }

    const key = trimmed.slice(0, separatorIndex).trim();
    let value = trimmed.slice(separatorIndex + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }

    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

async function start() {
  loadEnvFile(resolve(process.cwd(), ".env"));
  loadEnvFile(resolve(process.cwd(), "../.env"));

  const [{ buildApp }, { env }, { logger }] = await Promise.all([
    import("./app"),
    import("./env"),
    import("./utils/logger"),
  ]);

  const { httpServer } = await buildApp();

  httpServer.listen(env.API_PORT, () => {
    logger.info(`🚀 ROMS API running on http://localhost:${env.API_PORT}`);
    logger.info(`   GraphQL playground: http://localhost:${env.API_PORT}/graphql`);
    logger.info(`   OpenAPI spec:        http://localhost:${env.API_PORT}/openapi.json`);
    logger.info(`   Health check:        http://localhost:${env.API_PORT}/healthz`);
  });
}

// A single failed request must never take the whole API down for every user.
process.on("unhandledRejection", (reason) => {
  console.error(JSON.stringify({ level: 50, msg: "Unhandled promise rejection (process kept alive)", reason: String((reason as Error)?.stack || reason) }));
});

// Optional multi-process mode: API_WORKERS=N forks N workers sharing the port,
// so CPU-heavy requests (analytics, exports) do not block everyone else.
const workerCount = Math.max(1, Math.min(32, parseInt(process.env.API_WORKERS || "1", 10) || 1));

if (workerCount > 1 && cluster.isPrimary) {
  console.log(JSON.stringify({ level: 30, msg: `ROMS API primary ${process.pid} starting ${workerCount} workers` }));
  startClusterRelay();
  for (let i = 0; i < workerCount; i++) cluster.fork();
  cluster.on("exit", (worker, code, signal) => {
    console.error(JSON.stringify({ level: 50, msg: `API worker ${worker.process.pid} exited (${signal || code}); restarting` }));
    setTimeout(() => cluster.fork(), 1000);
  });
} else {
  start().catch((err) => {
    console.error("Fatal startup error:", err);
    process.exit(1);
  });
}
