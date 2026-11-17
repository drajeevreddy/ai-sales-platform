import { IsObject, IsOptional } from "class-validator";

export class ConfigureIntegrationDto {
  @IsOptional() @IsObject() config?: Record<string, unknown>;
  /** Secret fields are validated against the provider catalog server-side. */
  @IsOptional() @IsObject() secrets?: Record<string, string>;
}
