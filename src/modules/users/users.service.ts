import {
	ForbiddenException,
	Inject,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import { hash } from "@node-rs/argon2";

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
	CreateUserDto,
	ListUsersQueryDto,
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
		const data = UserMapper.toUpdateData(dto);
		if (dto.password) {
			data.password = await hash(dto.password);
			// Sign out every session that still holds a refresh token.
			data.refreshToken = null;
		}
		const record = await this.usersRepository.update({ id, data });
		return UserMapper.toDomain(record);
	}

	/** Admins delete anyone; users delete only themselves. */
	async delete({ actor, id }: ManageUser): Promise<void> {
		this.assertCanManage({ actor, id });
		await this.getActive(id);
		await this.usersRepository.delete(id);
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
