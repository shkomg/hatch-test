import { AsyncLocalStorage } from "node:async_hooks";

export const operatorContextStorage = new AsyncLocalStorage<string | undefined>();