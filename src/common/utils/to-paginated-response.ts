export type PaginationMeta = {
	total: number;
	totalPages: number;
	page: number;
	limit: number;
};

export type PaginatedResponse<T> = {
	data: T[];
	meta: PaginationMeta;
};

type ToPaginatedResponseParams<T> = {
	data: T[];
	total: number;
	page: number;
	limit: number;
};

export const toPaginatedResponse = <T>({
	data,
	total,
	page,
	limit,
}: ToPaginatedResponseParams<T>): PaginatedResponse<T> => ({
	data,
	meta: {
		total,
		totalPages: total === 0 ? 0 : Math.ceil(total / limit),
		page,
		limit,
	},
});
