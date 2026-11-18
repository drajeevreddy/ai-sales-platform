import { IsEmail, IsIn, IsOptional, IsString, MaxLength, MinLength } from "class-validator";
import { MEMBER_ROLES } from "@platform/config";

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

export class ListAuditQueryDto {
  @IsOptional()
  page?: number = 1;

  @IsOptional()
  pageSize?: number = 25;
}

export class DeleteOrganisationDto {
  /** Must equal the organisation slug: prevents accidental deletion. */
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  confirmation!: string;
}
