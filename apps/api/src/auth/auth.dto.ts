import { IsEmail, IsIn, IsOptional, IsString, MaxLength, MinLength } from "class-validator";
import { MEMBER_ROLES } from "@platform/config";

export class RegisterDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name!: string;

  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @MinLength(10, { message: "Password must be at least 10 characters" })
  @MaxLength(128)
  password!: string;

  /** Optional: also creates the caller's first organisation with them as OWNER. */
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  organisationName?: string;
}

export class LoginDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(1)
  password!: string;
}

export class RefreshDto {
  /** Non-cookie clients may pass the refresh token here. */
  @IsOptional()
  @IsString()
  refreshToken?: string;
}

export class CreateOrganisationDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;
}

export class InviteMemberDto {
  @IsEmail()
  email!: string;

  @IsIn(MEMBER_ROLES.filter((r) => r !== "OWNER"))
  role!: (typeof MEMBER_ROLES)[number];
}

export class UpdateMemberDto {
  @IsIn(["ADMIN", "MEMBER", "VIEWER"])
  role!: "ADMIN" | "MEMBER" | "VIEWER";
}

export class AcceptInvitationDto {
  @IsString()
  @MinLength(20)
  token!: string;
}

export class PaginationDto {
  @IsOptional()
  page?: number = 1;

  @IsOptional()
  pageSize?: number = 25;
}
