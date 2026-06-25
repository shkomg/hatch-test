declare const brand: unique symbol;
type Brand<T, TBrand> = T & {
    readonly [brand]: TBrand;
};
export type OperatorId = Brand<string, "OperatorId">;
export type MachineId = Brand<string, "MachineId">;
export type BadgeId = Brand<string, "BadgeId">;
export type VendId = Brand<string, "VendId">;
export declare const OperatorId: (value: string) => OperatorId;
export declare const MachineId: (value: string) => MachineId;
export declare const BadgeId: (value: string) => BadgeId;
export declare const VendId: (value: string) => VendId;
export {};
