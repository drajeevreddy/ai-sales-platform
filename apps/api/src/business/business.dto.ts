import { Type } from "class-transformer";
import {
  ArrayMaxSize, IsArray, IsBoolean, IsInt, IsNumber, IsObject, IsOptional,
  IsString, Max, MaxLength, Min, MinLength, ValidateNested,
} from "class-validator";

export class ScoringWeightsDto {
  @IsInt() @Min(0) @Max(100)
  industry!: number;

  @IsInt() @Min(0) @Max(100)
  location!: number;

  @IsInt() @Min(0) @Max(100)
  size!: number;

  @IsInt() @Min(0) @Max(100)
  businessFit!: number;

  @IsInt() @Min(0) @Max(100)
  engagement!: number;

  @IsInt() @Min(0) @Max(100)
  dataQuality!: number;
}

export class BusinessProfileDto {
  @IsOptional() @IsString() @MaxLength(100) industry?: string;
  @IsOptional() @IsString() @MaxLength(300) website?: string;
  @IsOptional() @IsString() @MaxLength(5000) description?: string;
  @IsOptional() @IsString() @MaxLength(5000) products?: string;
  @IsOptional() @IsString() @MaxLength(3000) pricing?: string;
  @IsOptional() @IsString() @MaxLength(2000) valueProposition?: string;
  @IsOptional() @IsString() @MaxLength(2000) targetCustomers?: string;
  @IsOptional() @IsString() @MaxLength(300) territory?: string;
  @IsOptional() @IsInt() @Min(1) companySizeMin?: number;
  @IsOptional() @IsInt() @Min(1) companySizeMax?: number;
  @IsOptional() @IsObject() workingHours?: Record<string, unknown>;
  @IsOptional() @IsObject() communicationPreferences?: Record<string, unknown>;
}

export class IcpDto {
  @IsArray() @IsString({ each: true }) @ArrayMaxSize(50)
  industries!: string[];

  @IsArray() @IsString({ each: true }) @ArrayMaxSize(50)
  locations!: string[];

  @IsOptional() @IsInt() @Min(1) companySizeMin?: number;
  @IsOptional() @IsInt() @Min(1) companySizeMax?: number;

  @IsArray() @IsString({ each: true }) @ArrayMaxSize(30)
  keywords!: string[];

  @IsArray() @IsString({ each: true }) @ArrayMaxSize(30)
  exclusions!: string[];

  @IsObject() @ValidateNested() @Type(() => ScoringWeightsDto)
  scoringWeights!: ScoringWeightsDto;

  @IsInt() @Min(0) @Max(100)
  minScore!: number;
}

export class GoalsDto {
  @IsOptional() @IsInt() @Min(0) monthlyMeetings?: number;
  @IsOptional() @IsNumber() @Min(0) monthlyRevenue?: number;
  @IsOptional() @IsInt() @Min(0) monthlyQualifiedLeads?: number;
}

export class ServiceDto {
  @IsString() @MinLength(1) @MaxLength(200) name!: string;
  @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @IsOptional() @IsNumber() @Min(0) priceFrom?: number;
  @IsOptional() @IsNumber() @Min(0) priceTo?: number;
}

export class ApprovalPolicyEntryDto {
  @IsString() @MinLength(3) @MaxLength(100) actionType!: string;
  @IsBoolean() enabled!: boolean;
  @IsOptional() @IsObject() conditions?: Record<string, unknown>;
}

export class ApprovalPoliciesDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => ApprovalPolicyEntryDto)
  policies!: ApprovalPolicyEntryDto[];
}

export class KnowledgeDto {
  @IsString() @MinLength(1) @MaxLength(200) name!: string;
  @IsString() @MinLength(1) content!: string;
}
