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
	ChangePasswordDto,
	CreateUserDto,
	ListUsersQueryDto,
	SetPasswordDto,
	UpdateUserDto,
} from "./schemas";

/** Who asks to manage which account. */
type ManageUser = { actor: AuthenticatedUser; id: string };

@Injectable()
export class UsersService {
	constructor(
		@Inject(USERS_REPOSITORY)
		private readonly usersRepository: UsersRepository,
	) {}

	async create(dto: CreateUserDto): Promise<User> {
		const record = await this.usersRepository.create({
			...dto,
			password: await hash(dto.password),
		});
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
		return UserMapper.toDomain(await this.getById(id));
	}

	findByIdForAuth(id: string): Promise<UserRecord | null> {
		return this.usersRepository.detail(id);
	}

	/** Finds a user by email, in any case and with spaces around it. */
	findByEmail(email: string): Promise<UserRecord | null> {
		return this.usersRepository.byEmail({ email: normalizeEmail(email) });
	}

	updateRefreshToken(data: UpdateRefreshTokenData): Promise<UserRecord> {
		return this.usersRepository.updateRefreshToken(data);
	}

	/**
	 * Admins update anyone; users update only themselves. Only admins send a role
	 * or an email: a stolen session could take the account over with a new email.
	 */
	async update({
		actor,
		id,
		dto,
	}: ManageUser & { dto: UpdateUserDto }): Promise<User> {
		this.assertCanManage({ actor, id });
		const adminOnly = dto.role !== undefined || dto.email !== undefined;
		if (adminOnly && actor.role !== Role.ADMIN) {
			throw new ForbiddenException("Only admins can change roles and emails");
		}

		await this.getById(id);
		const record = await this.usersRepository.update({ id, data: dto });
		return UserMapper.toDomain(record);
	}

	/** The refresh token goes in the same write, so the session ends too. */
	async changeOwnPassword({
		actor,
		dto,
	}: {
		actor: AuthenticatedUser;
		dto: ChangePasswordDto;
	}): Promise<void> {
		const user = await this.getById(actor.userId);
		if (!(await verify(user.password, dto.currentPassword))) {
			throw new DomainException({
				// Not a 401: a client reads that as a session to refresh, and the token is fine.
				status: HttpStatus.BAD_REQUEST,
				code: ErrorCode.INVALID_CREDENTIALS,
				message: "The current password is wrong",
			});
		}

		await this.usersRepository.update({
			id: user.id,
			data: { password: await hash(dto.newPassword), refreshToken: null },
		});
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

		await this.getById(id);
		await this.usersRepository.update({
			id,
			data: { password: await hash(dto.password), refreshToken: null },
		});
	}

	/** Admins delete anyone; users delete only themselves. */
	async delete({ actor, id }: ManageUser): Promise<void> {
		this.assertCanManage({ actor, id });
		await this.getById(id);
		await this.usersRepository.delete(id);
	}

	private async getById(id: string): Promise<UserRecord> {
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
