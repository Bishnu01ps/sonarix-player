import http from "node:http";
import type { AppConfig } from "./config.ts";
import { LocalFileStorageProvider } from "./storage/localFileStorage.ts";
import { GoogleDriveStorageProvider } from "./storage/googleDriveProvider.ts";
import { AuthService } from "./services/authService.ts";
import { DeviceService } from "./services/deviceService.ts";
import { PublisherService } from "./services/publisherService.ts";
import { UploadService } from "./services/uploadService.ts";
import { AuditService } from "./services/auditService.ts";
import { SseService } from "./services/sseService.ts";
import { GitHubReleaseService } from "./services/githubReleaseService.ts";
import { handleApiRequest, type ApiDependencies } from "./routes/apiV1.ts";

export interface SonarixServerInstance {
  server: http.Server;
  deps: ApiDependencies;
  close(): Promise<void>;
}

export async function createSonarixServer(config: AppConfig): Promise<SonarixServerInstance> {
  const localProvider = new LocalFileStorageProvider(config.dataDir, config.googleDriveRootFolderName);
  const driveProvider = new GoogleDriveStorageProvider({
    dataDir: config.dataDir,
    clientId: config.googleClientId,
    clientSecret: config.googleClientSecret,
    redirectUri: config.googleRedirectUri,
    encryptionKey: config.tokenEncryptionKey,
    rootFolderName: config.googleDriveRootFolderName
  });
  const storage = config.storageProvider === "gdrive" && driveProvider.isConnected() ? driveProvider : localProvider;
  const audit = new AuditService(config.dataDir, config.maxAuditLogEntries);
  const sse = new SseService();
  const auth = new AuthService(config);
  const devices = new DeviceService(config);
  const publisher = new PublisherService(config.dataDir, storage, audit, sse);
  await publisher.initialize();
  const uploads = new UploadService(config.dataDir, config.maxUploadFileBytes, storage, publisher, audit);
  const github = new GitHubReleaseService(config);

  const deps: ApiDependencies = { config, storage, driveProvider, auth, devices, publisher, uploads, audit, sse, github };

  const server = http.createServer((req, res) => {
    void handleApiRequest(req, res, deps);
  });

  return {
    server,
    deps,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      })
  };
}
