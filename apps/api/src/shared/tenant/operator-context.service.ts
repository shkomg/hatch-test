import { Injectable } from "@nestjs/common";

import { operatorContextStorage } from "./operator-context.storage.js";

@Injectable()
export class OperatorContextService {
  run<TValue>(operatorId: string | undefined, callback: () => TValue): TValue {
    return operatorContextStorage.run(operatorId, callback);
  }

  getOperatorId(): string {
    const operatorId = operatorContextStorage.getStore();

    if (!operatorId) {
      throw new Error("operator context is required");
    }

    return operatorId;
  }
}