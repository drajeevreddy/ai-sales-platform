
import { Type } from "class-transformer";
import { IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, MaxLength, Min, MinLength } from "class-validator";

export type ConflictResolution = "PLATFORM_WINS" | "CRM_WINS" | "LAST_WRITE_WINS" | "MANUAL";

export class AddConnectionDto {
  @IsIn(["hubspot", "salesforce", "pipedrive", "sandbox"]) provider!: string;
}

export class SyncDto {
  @IsIn(["contact", "company", "deal"]) entityType!: string;
  @IsString() entityId!: string;
  @IsOptional() @IsIn(["PLATFORM_WINS", "CRM_WINS", "LAST_WRITE_WINS", "MANUAL"]) resolution?: ConflictResolution;
}

export class SyncJobsQueryDto {
  @IsOptional() @IsIn(["PENDING", "RUNNING", "SUCCEEDED", "FAILED", "PARTIAL", "CONFLICT"]) status?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) pageSize?: number;
}

export class ExternalRecordsQueryDto {
  @IsOptional() @IsIn(["contact", "company", "deal", "task", "note"]) entityType?: string;
  @IsOptional() @IsString() localId?: string;
}

export class PipelineStageDto {
  @IsString() @MinLength(1) @MaxLength(80) name!: string;
  @IsOptional() @IsInt() @Min(1) position?: number;
  @IsOptional() @IsIn([true, false]) isWon?: boolean;
  @IsOptional() @IsIn([true, false]) isLost?: boolean;
}

export class CreateDealDto {
  @IsOptional() @IsString() leadId?: string;
  @IsString() @MinLength(1) @MaxLength(200) title!: string;
  @IsOptional() @IsNumber() @Min(0) value?: number;
  @IsOptional() @IsString() @MaxLength(8) currency?: string;
}

export class UpdateDealDto {
  @IsOptional() @IsString() stageId?: string;
  @IsOptional() @IsIn(["OPEN", "WON", "LOST"]) status?: string;
  @IsOptional() @IsNumber() @Min(0) value?: number;
}

export class CreateTaskDto {
  @IsOptional() @IsString() leadId?: string;
  @IsString() @MinLength(1) @MaxLength(200) title!: string;
  @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @IsOptional() @IsString() dueAt?: string;
  @IsOptional() @IsString() assignedUserId?: string;
}

export class UpdateTaskDto {
  @IsOptional() @IsIn(["OPEN", "IN_PROGRESS", "DONE", "CANCELLED"]) status?: string;
}

export class DealsQueryDto {
  @IsOptional() @IsIn(["OPEN", "WON", "LOST"]) status?: string;
}

export class TasksQueryDto {
  @IsOptional() @IsIn(["OPEN", "IN_PROGRESS", "DONE", "CANCELLED"]) status?: string;
  @IsOptional() @IsString() assignedUserId?: string;
}

export class TestConnectionDto {
  @IsOptional() @IsObject() _?: Record<string, unknown>;
}
