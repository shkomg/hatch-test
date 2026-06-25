import { BadgeId, MachineId, type AuthorizeAccessPort } from "@hatch/contracts";
import { Body, Controller, HttpCode, Inject, Post } from "@nestjs/common";

import { AUTHORIZE_ACCESS_PORT } from "../../ports/tokens.js";
import { AuthorizeDto } from "./dto/authorize.dto.js";

@Controller()
export class AccessController {
  constructor(
    @Inject(AUTHORIZE_ACCESS_PORT)
    private readonly authorizeAccess: AuthorizeAccessPort,
  ) {}

  @Post("authorize")
  @HttpCode(200)
  authorize(@Body() dto: AuthorizeDto) {
    return this.authorizeAccess.authorize({
      machineId: MachineId(dto.machineId),
      badgeId: BadgeId(dto.badgeId),
    });
  }
}