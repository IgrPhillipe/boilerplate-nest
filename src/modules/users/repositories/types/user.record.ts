export const Role = {
	USER: "USER",
	ADMIN: "ADMIN",
} as const;

export type Role = (typeof Role)[keyof typeof Role];

export type UserRecord = {
	id: string;
	email: string;
	name: string | null;
	password: string;
	role: Role;
	refreshToken: string | null;
	createdAt: Date;
	updatedAt: Date;
	deletedAt: Date | null;
};
