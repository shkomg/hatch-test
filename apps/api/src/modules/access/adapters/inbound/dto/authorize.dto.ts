import { IsUUID } from "class-validator";

export class AuthorizeDto {
  @IsUUID()
  machineId!: string;

  @IsUUID()
  badgeId!: string;
}