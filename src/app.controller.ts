import { Public } from "@common/decorators";
import { Controller, Get } from "@nestjs/common";
import { ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";

import { AppService, type HealthResponse } from "./app.service";

@ApiTags("health")
@Controller()
export class AppController {
	constructor(private readonly appService: AppService) {}

	@Public()
	@Get("health")
	@ApiOperation({ summary: "Health check" })
	@ApiOkResponse({ description: "Service is healthy" })
	getHealth(): HealthResponse {
		return this.appService.getHealth();
	}
}
