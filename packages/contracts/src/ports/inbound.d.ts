import type { AuthorizeAccess, CaptureVend } from "../commands.js";
export interface AuthorizeResult {
    decision: "ALLOW" | "DENY";
    reason: string;
}
export interface AuthorizeAccessPort {
    authorize(command: AuthorizeAccess): Promise<AuthorizeResult>;
}
export interface CaptureVendPort {
    capture(command: CaptureVend): Promise<void>;
}
