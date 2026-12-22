import { Module } from "@nestjs/common";

import { LoginAttempts } from "./login-attempts.service";

/** Apart from AuthModule, which imports UsersModule, so that users can import it too. */
@Module({
	providers: [LoginAttempts],
	exports: [LoginAttempts],
})
export class LoginAttemptsModule {}
