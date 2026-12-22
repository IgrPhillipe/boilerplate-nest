import { Controller, Get, SerializeOptions } from "@nestjs/common";
import {
	ApiOkResponse,
	ApiOperation,
	ApiServiceUnavailableResponse,
	ApiTags,
} from "@nestjs/swagger";

import { Public } from "@/common/decorators";

import { AppService } from "./app.service";
import { type HealthDto, healthSchema } from "./health.schema";

@ApiTags("health")
@Controller()
export class AppController {
	constructor(private readonly appService: AppService) {}

	@Public()
	@Get("health")
	@SerializeOptions({ schema: healthSchema })
	@ApiOperation({ summary: "Health check, without the database" })
	@ApiOkResponse({
		description: "Service is healthy",
		standardSchema: healthSchema,
	})
	getHealth(): HealthDto {
		return this.appService.getHealth();
	}

	@Public()
	@Get("health/ready")
	@SerializeOptions({ schema: healthSchema })
	@ApiOperation({ summary: "Readiness check, with a database query" })
	@ApiOkResponse({
		description: "Service and database are ready",
		standardSchema: healthSchema,
	})
	@ApiServiceUnavailableResponse({
		description: "The database is down or too slow to answer",
	})
	getReadiness(): Promise<HealthDto> {
		return this.appService.getReadiness();
	}
}
