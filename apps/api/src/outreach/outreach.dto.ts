
import { Type } from "class-transformer";
import {
  IsArray, IsEmail, IsIn, IsInt, IsObject, IsOptional, IsString, Max, MaxLength, Min, MinLength,
} from "class-validator";

export class CreateTemplateDto {
  @IsString() @MinLength(1) @MaxLength(120) name!: string;
  @IsIn(["EMAIL", "WHATSAPP", "SMS"]) channel!: string;
  @IsOptional() @IsString() @MaxLength(300) subject?: string;
  @IsString() @MinLength(1) @MaxLength(10_000) body!: string;
  @IsOptional() @IsArray() @IsString({ each: true }) variables?: string[];
}

export class CampaignDto {
  @IsString() @MinLength(1) @MaxLength(120) name!: string;
  @IsIn(["EMAIL", "WHATSAPP", "SMS"]) channel!: string;
  @IsOptional() @IsString() listId?: string;
  @IsOptional() @IsString() templateId?: string;
  @IsOptional() @IsObject() followUps?: Record<string, unknown>;
  @IsOptional() @IsInt() @Min(1) @Max(10_000) dailyLimit?: number;
}

export class ListCampaignsQueryDto {
  @IsOptional() @IsIn(["DRAFT", "PENDING_APPROVAL", "APPROVED", "RUNNING", "PAUSED", "COMPLETED", "CANCELLED"]) status?: string;
}

export class ListConversationsQueryDto {
  @IsOptional() @IsIn(["EMAIL", "WHATSAPP", "SMS", "VOICE"]) channel?: string;
  @IsOptional() @IsIn(["OPEN", "CLOSED", "HANDOFF"]) status?: string;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) pageSize?: number;
}

export class ManualMessageDto {
  @IsString() @MinLength(1) @MaxLength(10_000) body!: string;
}

export class ConsentDto {
  @IsIn(["EMAIL", "WHATSAPP", "SMS", "VOICE"]) channel!: string;
  @IsIn(["GRANTED", "WITHDRAWN"]) status!: string;
  @IsIn(["imported", "explicit", "inferred", "sandbox"]) source!: string;
}

export class SuppressionDto {
  @IsOptional() @IsString() leadId?: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsIn(["UNSUBSCRIBE", "OPT_OUT", "DNC", "BOUNCE_HARD", "COMPLAINT", "MANUAL", "IMPORTED_DO_NOT_CONTACT"]) reason!: string;
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}

export class WebhookEmailDto {
  @IsString() @MinLength(4) externalId!: string;
  @IsEmail() from!: string;
  @IsOptional() @IsString() @MaxLength(300) subject?: string;
  @IsString() @MinLength(1) @MaxLength(20_000) body!: string;
  /** Only accepted on the sandbox webhook route. */
  @IsOptional() @IsString() organisationId?: string;
}
