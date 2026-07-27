export type UserRecord = {
	id: string;
	email: string;
	name: string | null;
	password: string;
	refreshToken: string | null;
	createdAt: Date;
	updatedAt: Date;
	deletedAt: Date | null;
};
