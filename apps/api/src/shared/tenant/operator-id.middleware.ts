import { Injectable, NestMiddleware } from "@nestjs/common";

import { operatorContextStorage } from "./operator-context.storage.js";

interface OperatorAwareRequest {
  headers: Record<string, string | string[] | undefined>;
  operatorId?: string;
}

@Injectable()
export class OperatorIdMiddleware implements NestMiddleware {
  use(request: OperatorAwareRequest, _response: unknown, next: () => void): void {
    const headerValue = request.headers["x-operator-id"];

    request.operatorId = Array.isArray(headerValue) ? headerValue[0] : headerValue;

    operatorContextStorage.run(request.operatorId, next);
  }
}
