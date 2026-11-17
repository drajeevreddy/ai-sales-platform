import { Module } from "@nestjs/common";
import { BusinessService } from "./business.service";
import { BusinessController } from "./business.controller";
import { AuditService } from "../audit/audit.service";

@Module({
  controllers: [BusinessController],
  providers: [BusinessService, AuditService],
  exports: [BusinessService],
})
export class BusinessModule {}
