import { Type } from "class-transformer";
import { IsIn, IsInt, IsOptional, IsString, MaxLength, Min } from "class-validator";

export class StartFunnelDto {
  @IsString() leadId!: string;
}

export class DecideDto {
  @IsIn(["APPROVED", "REJECTED"]) decision!: "APPROVED" | "REJECTED";
  @IsOptional() @IsString() @MaxLength(500) comment?: string;
}

export class ListWorkflowsQueryDto {
  @IsOptional() @IsIn(["RUNNING", "WAITING_APPROVAL", "WAITING_EVENT", "WAITING_TIMER", "PAUSED", "COMPLETED", "FAILED", "CANCELLED"]) status?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) pageSize?: number;
}
