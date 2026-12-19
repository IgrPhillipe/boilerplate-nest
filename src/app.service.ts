import { Injectable } from "@nestjs/common";

import type { HealthDto } from "./health.schema";

@Injectable()
export class AppService {
	getHealth(): HealthDto {
		return { status: "ok" };
	}
}
