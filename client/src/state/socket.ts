import { io, type Socket } from "socket.io-client";
import type { ClientToServerEvents, ServerToClientEvents } from "shared";

let socket: Socket<ServerToClientEvents, ClientToServerEvents> | null = null;

export function getSocket() {
  if (socket) return socket;
  const configured = import.meta.env.VITE_SERVER_URL as string | undefined;
  const url =
    configured ??
    (typeof window !== "undefined"
      ? `http://${window.location.hostname}:8787`
      : "http://localhost:8787");
  socket = io(url, { transports: ["websocket"] });
  return socket;
}

