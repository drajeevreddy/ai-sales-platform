import { Type } from "class-transformer";
import {
  IsArray, IsIn, IsInt, IsOptional, IsString, MaxLength, Min, MinLength, ValidateNested,
} from "class-validator";

export class LeadRowDto {
  @IsOptional() @IsString() @MaxLength(200) companyName?: string;
  @IsOptional() @IsString() @MaxLength(200) contactName?: string;
  @IsOptional() @IsString() @MaxLength(254) email?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsString() @MaxLength(120) jobTitle?: string;
  @IsOptional() @IsString() @MaxLength(120) industry?: string;
  @IsOptional() @IsString() @MaxLength(120) location?: string;
  @IsOptional() @IsInt() @Min(1) companySize?: number;
}

export class ImportLeadsDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => LeadRowDto)
  rows!: LeadRowDto[];

  @IsOptional() @IsString() @MaxLength(100) sourceLabel?: string;
}

export class AssignLeadDto {
  @IsOptional() @IsString() userId?: string;
}

export class CreateLeadListDto {
  @IsString() @MinLength(1) @MaxLength(120) name!: string;
  @IsOptional() @IsString() @MaxLength(500) description?: string;
}

export class AddListMembersDto {
  @IsArray() @IsString({ each: true })
  leadIds!: string[];
}

export class ListLeadsQueryDto {
  @IsOptional() @IsIn(["NEW", "IMPORTED", "ENRICHED", "QUALIFIED", "DISQUALIFIED", "NEEDS_REVIEW", "CONTACTED", "ENGAGED", "MEETING_SCHEDULED", "WON", "LOST", "SUPPRESSED"])
  status?: string;

  @IsOptional() @IsString() @MaxLength(100) q?: string;

  // Query-string values arrive as strings; @Type converts them so the
  // integer validators see numbers (web and load-test clients both paginate).
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) pageSize?: number;

  @IsOptional() @IsIn(["score_desc", "created_desc"]) sort?: string;
}
