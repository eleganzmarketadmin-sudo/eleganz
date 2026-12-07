import { createParamDecorator, ExecutionContext } from "@nestjs/common";
import type { Request } from "express";

// Même principe que CurrentInstitutionId (../institutions/current-institution.decorator.ts)
// : lit `request.partnerShopId`, posé par PartnerMembershipGuard une fois
// l'appartenance vérifiée — jamais un id pris ailleurs que ce guard.
export const CurrentPartnerShopId = createParamDecorator((_data: unknown, ctx: ExecutionContext): string => {
  const request = ctx.switchToHttp().getRequest<Request & { partnerShopId: string }>();
  return request.partnerShopId;
});
