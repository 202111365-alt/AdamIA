type QueryResult = PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;

export async function readResult<T>(request: QueryResult): Promise<T> {
  const { data, error } = await request;
  if (error) throw error;
  return data as T;
}

export async function readPages<T>(request: (from: number, to: number) => QueryResult) {
  const pageSize = 500;
  const rows: T[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const page = await readResult<T[]>(request(offset, offset + pageSize - 1));
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}
