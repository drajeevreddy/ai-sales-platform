import { Module } from "@nestjs/common";
import { RolesService } from "./roles.service";
import { RolesController } from "./roles.controller";
import { AuditService } from "../audit/audit.service";

@Module({ controllers: [RolesController], providers: [RolesService, AuditService], exports: [RolesService] })
export class RbacModule {}
