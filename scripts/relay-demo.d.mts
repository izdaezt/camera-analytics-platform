import type { Server } from "node:http";

export function checkCommand(secret: string, body: string, signature: string | undefined, seen: Map<string, number>, now?: number): [number, string];
export function createRelay(secret: string, log?: (line: string) => void): Server;
