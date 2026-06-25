import { Injectable, NestMiddleware } from "@nestjs/common";

import { operatorContextStorage } from "./operator-context.storage.js";

// Matches the standard UUID v4 format (8-4-4-4-12 hex digits).
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface OperatorAwareRequest {
  headers: Record<string, string | string[] | undefined>;
  operatorId?: string;
}

interface HttpResponse {
  status(code: number): this;
  json(body: unknown): void;
}

@Injectable()
export class OperatorIdMiddleware implements NestMiddleware {
  use(request: OperatorAwareRequest, response: HttpResponse, next: () => void): void {
    const headerValue = request.headers["x-operator-id"];
    const raw = Array.isArray(headerValue) ? headerValue[0] : headerValue;

    if (!raw || !UUID_PATTERN.test(raw)) {
      response.status(400).json({
        statusCode: 400,
        message: "x-operator-id header must be a valid UUID",
      });
      return;
    }

    request.operatorId = raw;
    operatorContextStorage.run(raw, next);
  }
}
