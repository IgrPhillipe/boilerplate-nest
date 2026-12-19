import { Controller, Get, SerializeOptions } from "@nestjs/common";
import { ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";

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
	@ApiOperation({ summary: "Health check" })
	@ApiOkResponse({
		description: "Service is healthy",
		standardSchema: healthSchema,
	})
	getHealth(): HealthDto {
		return this.appService.getHealth();
	}
}
