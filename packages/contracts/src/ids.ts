declare const brand: unique symbol;

type Brand<T, TBrand> = T & { readonly [brand]: TBrand };

export type OperatorId = Brand<string, "OperatorId">;
export type MachineId = Brand<string, "MachineId">;
export type BadgeId = Brand<string, "BadgeId">;
export type VendId = Brand<string, "VendId">;

export const OperatorId = (value: string): OperatorId => value as OperatorId;
export const MachineId = (value: string): MachineId => value as MachineId;
export const BadgeId = (value: string): BadgeId => value as BadgeId;
export const VendId = (value: string): VendId => value as VendId;
