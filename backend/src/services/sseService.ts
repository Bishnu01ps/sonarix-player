import type { ServerResponse } from "node:http";

/**
 * Optional Server-Sent Events hub for live dashboard and connected-app notifications.
 * Startup and manual checks work identically when SSE is disconnected.
 */
export class SseService {
  private readonly clients = new Set<ServerResponse>();

  addClient(res: ServerResponse): () => void {
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no"
    });
    res.write(": connected\n\n");
    this.clients.add(res);

    const keepAlive = setInterval(() => {
      try {
        res.write(": ping\n\n");
      } catch {
        this.clients.delete(res);
        clearInterval(keepAlive);
      }
    }, 25_000);
    keepAlive.unref?.();

    const cleanup = () => {
      clearInterval(keepAlive);
      this.clients.delete(res);
    };
    res.on("close", cleanup);
    res.on("error", cleanup);
    return cleanup;
  }

  broadcast(event: string, data: unknown): void {
    const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const client of this.clients) {
      try {
        client.write(frame);
      } catch {
        this.clients.delete(client);
      }
    }
  }

  getClientCount(): number {
    return this.clients.size;
  }
}
