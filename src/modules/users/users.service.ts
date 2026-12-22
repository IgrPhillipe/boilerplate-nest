import {
	ForbiddenException,
	HttpStatus,
	Inject,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import { hash, verify } from "@node-rs/argon2";

import { DomainException, ErrorCode } from "@/common/errors";
import { normalizeEmail } from "@/common/utils";
import { LoginAttempts } from "@/modules/auth/login-attempts.service";
import type { AuthenticatedUser } from "@/modules/auth/types";
import {
	Role,
	type UpdateRefreshTokenData,
	USERS_REPOSITORY,
	type User,
	type UserRecord,
	type UsersRepository,
} from "@/modules/users/repositories";

import { UserMapper } from "./mappers";
import type {
	ChangeEmailDto,
	ChangePasswordDto,
	CreateUserDto,
	ListUsersQueryDto,
	SetEmailDto,
	SetPasswordDto,
	UpdateUserDto,
} from "./schemas";

/** Who asks to manage which account. */
type ManageUser = { actor: AuthenticatedUser; id: string };

/** Who asks to change their own account, and from which client address. */
type ChangeOwn = { actor: AuthenticatedUser; address: string | undefined };

const wrongCurrentPassword = () =>
	new DomainException({
		// Not a 401: a client reads that as a session to refresh, and the token is fine.
		status: HttpStatus.BAD_REQUEST,
		code: ErrorCode.INVALID_CREDENTIALS,
		message: "The current password is wrong",
	});

@Injectable()
export class UsersService {
	constructor(
		@Inject(USERS_REPOSITORY)
		private readonly usersRepository: UsersRepository,
		private readonly loginAttempts: LoginAttempts,
	) {}

	async create(dto: CreateUserDto): Promise<User> {
		const passwordHash = await hash(dto.password);
		const record = await this.usersRepository.create(
			UserMapper.toCreateData({ dto, passwordHash }),
		);
		return UserMapper.toDomain(record);
	}

	findAll({
		page,
		limit,
		search,
	}: ListUsersQueryDto): Promise<{ data: User[]; total: number }> {
		return this.usersRepository.list({
			page,
			limit,
			search: search || undefined,
		});
	}

	/**
	 * Admins read anyone; users read only themselves. The refusal comes before
	 * the lookup, so it doesn't tell whether the id exists.
	 */
	async findOne({ actor, id }: ManageUser): Promise<User> {
		this.assertCanManage({ actor, id });
		return UserMapper.toDomain(await this.getActive(id));
	}

	findByIdForAuth(id: string): Promise<UserRecord | null> {
		return this.usersRepository.detail(id);
	}

	/** Finds an active user by email, in any case and with spaces around it. */
	findByEmail(email: string): Promise<UserRecord | null> {
		return this.usersRepository.byEmail({ email: normalizeEmail(email) });
	}

	updateRefreshToken(data: UpdateRefreshTokenData): Promise<UserRecord> {
		return this.usersRepository.updateRefreshToken(data);
	}

	/** Saves nothing and returns null once the stored hash isn't `password` anymore. */
	updateRefreshTokenIfPassword({
		id,
		password,
		refreshToken,
	}: UpdateRefreshTokenData &
		Pick<UserRecord, "password">): Promise<UserRecord | null> {
		return this.usersRepository.updateIfPassword({
			id,
			password,
			data: { refreshToken },
		});
	}

	/** Admins update anyone; users update only themselves and cannot change roles. */
	async update({
		actor,
		id,
		dto,
	}: ManageUser & { dto: UpdateUserDto }): Promise<User> {
		this.assertCanManage({ actor, id });
		if (dto.role !== undefined && actor.role !== Role.ADMIN) {
			throw new ForbiddenException("Only admins can change roles");
		}

		await this.getActive(id);
		const record = await this.usersRepository.update({
			id,
			data: UserMapper.toUpdateData(dto),
		});
		return UserMapper.toDomain(record);
	}

	/** The refresh token goes in the same write, so no session outlives the password. */
	async changeOwnPassword({
		actor,
		address,
		dto,
	}: ChangeOwn & { dto: ChangePasswordDto }): Promise<void> {
		const { password } = await this.checkCurrentPassword({
			actor,
			address,
			currentPassword: dto.currentPassword,
		});
		const updated = await this.usersRepository.updateIfPassword({
			id: actor.userId,
			password,
			data: { password: await hash(dto.newPassword), refreshToken: null },
		});
		if (!updated) throw wrongCurrentPassword();
	}

	async changeOwnEmail({
		actor,
		address,
		dto,
	}: ChangeOwn & { dto: ChangeEmailDto }): Promise<User> {
		const { password } = await this.checkCurrentPassword({
			actor,
			address,
			currentPassword: dto.currentPassword,
		});
		const updated = await this.usersRepository.updateIfPassword({
			id: actor.userId,
			password,
			data: { email: dto.email },
		});
		if (!updated) throw wrongCurrentPassword();
		return UserMapper.toDomain(updated);
	}

	/**
	 * For admins, on another person's account. Their own is refused here: it
	 * changes in `changeOwnPassword`, which asks for the current password.
	 */
	async setPassword({
		actor,
		id,
		dto,
	}: ManageUser & { dto: SetPasswordDto }): Promise<void> {
		if (actor.userId === id) {
			throw new ForbiddenException(
				"Change your own password with PATCH /users/me/password",
			);
		}

		await this.getActive(id);
		await this.usersRepository.update({
			id,
			data: { password: await hash(dto.password), refreshToken: null },
		});
	}

	/** For admins, on another person's account. Their own changes in `changeOwnEmail`. */
	async setEmail({
		actor,
		id,
		dto,
	}: ManageUser & { dto: SetEmailDto }): Promise<User> {
		if (actor.userId === id) {
			throw new ForbiddenException(
				"Change your own email with PATCH /users/me/email",
			);
		}

		await this.getActive(id);
		const record = await this.usersRepository.update({
			id,
			data: { email: dto.email },
		});
		return UserMapper.toDomain(record);
	}

	/** Admins delete anyone; users delete only themselves. */
	async delete({ actor, id }: ManageUser): Promise<void> {
		this.assertCanManage({ actor, id });
		await this.getActive(id);
		await this.usersRepository.delete(id);
	}

	/**
	 * Counts a wrong password with the ones of the login. The caller saves only
	 * while the returned hash is still the stored one, so a change that lands in
	 * between isn't overwritten by one checked against the password it replaced.
	 */
	private async checkCurrentPassword({
		actor,
		address,
		currentPassword,
	}: ChangeOwn & { currentPassword: string }): Promise<UserRecord> {
		const record = await this.loginAttempts.run(
			{ email: actor.email, address },
			async () => {
				const user = await this.usersRepository.detail(actor.userId);
				return user && (await verify(user.password, currentPassword))
					? user
					: null;
			},
		);
		if (!record) throw wrongCurrentPassword();
		return record;
	}

	private async getActive(id: string): Promise<UserRecord> {
		const record = await this.usersRepository.detail(id);
		if (!record) throw new NotFoundException("User not found");
		return record;
	}

	private assertCanManage({ actor, id }: ManageUser) {
		if (actor.role !== Role.ADMIN && actor.userId !== id) {
			throw new ForbiddenException("You can only manage your own account");
		}
	}
}
