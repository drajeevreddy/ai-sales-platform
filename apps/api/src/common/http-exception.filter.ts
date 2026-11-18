import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import type { ApiError } from "@platform/shared-types";

/** Standard error envelope: { statusCode, message, code?, details? }. */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse();
    const request = ctx.getRequest();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const res = exception.getResponse();
      let message = exception.message;
      let code: string | undefined;
      let details: unknown;

      if (typeof res === "string") {
        message = res;
      } else if (typeof res === "object" && res !== null) {
        const obj = res as Record<string, unknown>;
        if (Array.isArray(obj.message)) {
          message = "Validation failed";
          details = obj.message;
        } else if (typeof obj.message === "string") {
          message = obj.message;
        }
        if (typeof obj.code === "string") code = obj.code;
        if (obj.details !== undefined) details = obj.details;
      }

      const body: ApiError = {
        statusCode: status,
        message,
        ...(code ? { code } : {}),
        ...(details !== undefined ? { details } : {}),
        ...(request.requestId ? { requestId: request.requestId as string } : {}),
      };
      response.status(status).json(body);
      return;
    }

    this.logger.error(
      `Unhandled exception on ${request.method} ${request.url} (requestId=${request.requestId ?? "n/a"})`,
      exception instanceof Error ? exception.stack : String(exception),
    );
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: "Internal server error",
      ...(request.requestId ? { requestId: request.requestId as string } : {}),
    } satisfies ApiError);
  }
}
