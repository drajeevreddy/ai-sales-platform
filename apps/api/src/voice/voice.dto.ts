import { Type } from "class-transformer";
import { IsIn, IsInt, IsObject, IsOptional, IsString, MaxLength, Min, MinLength } from "class-validator";

export class UpdateVoiceAgentDto {
  @IsOptional() @IsString() @MaxLength(120) displayName?: string;
  @IsOptional() @IsObject() qualificationScript?: Record<string, unknown>;
  @IsOptional() @IsObject() callingHours?: Record<string, unknown>;
  @IsOptional() @IsIn([true, false]) discloseAi?: boolean;
  @IsOptional() @IsIn(["sandbox", "omnidim"]) provider?: string;
  @IsOptional() @IsInt() @Min(1) agentId?: number;
  @IsOptional() @IsInt() @Min(1) fromNumberId?: number;
}

export class CallDto {
  @IsString() leadId!: string;
}

export class ListCallsQueryDto {
  @IsOptional() @IsIn(["INITIATED", "RINGING", "IN_PROGRESS", "COMPLETED", "NO_ANSWER", "BUSY", "FAILED", "CANCELLED"]) status?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) pageSize?: number;
}

export class AvailabilityQueryDto {
  @IsString() from!: string;
  @IsString() to!: string;
}

export class BookMeetingDto {
  @IsOptional() @IsString() leadId?: string;
  @IsOptional() @IsString() callId?: string;
  @IsString() @MinLength(1) @MaxLength(200) title!: string;
  @IsString() startAt!: string;
  @IsString() endAt!: string;
}

export class MeetingsQueryDto {
  @IsOptional() @IsString() from?: string;
  @IsOptional() @IsString() to?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) pageSize?: number;
}
