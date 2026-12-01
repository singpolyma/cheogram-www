import Database from "@tauri-apps/plugin-sql";
import { appDataDir, join } from "@tauri-apps/api/path";
import { borogove_persistence_Sqlite as Sqlite } from "borogove/sqlite-wasm";

type Query = { sql: string; params?: unknown[] };
type Row = Record<string, unknown>;

const isWindowsSharingViolation = (error: unknown) => {
	const message = error instanceof Error ? error.message : String(error);
	return (
		message.includes("os error 32") &&
		message.includes("being used by another process")
	);
};

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function retrySharingViolation<T>(
	operation: () => Promise<T>,
): Promise<T> {
	for (let attempt = 0; ; attempt++) {
		try {
			return await operation();
		} catch (error) {
			if (attempt >= 10 || !isWindowsSharingViolation(error)) throw error;
			await delay(100);
		}
	}
}

export class SqliteDriverTauri {
	private readonly db: Promise<Database>;

	constructor(
		dbfile: string,
		migrate: (exec: (sql: string[]) => Promise<Row[]>) => Promise<unknown>,
	) {
		this.db = appDataDir().then(async (directory) => {
			const path = await join(directory, dbfile);
			const db = await retrySharingViolation(() =>
				Database.load(`sqlite:${path}`),
			);
			await migrate((sql) =>
				this.execute(
					db,
					sql.map((sql) => ({ sql })),
				),
			);
			return db;
		});
	}

	private async execute(db: Database, qs: Query[]): Promise<Row[]> {
		const sql = qs.map((q) => Sqlite.prepare(q)).join(";");
		const rows = await retrySharingViolation(() => db.select<Row[]>(sql));
		for (const row of rows) {
			for (const key of Object.keys(row)) {
				if (Array.isArray(row[key])) row[key] = new Uint8Array(row[key]).buffer;
			}
		}
		return rows;
	}

	async execMany(qs: Query[]) {
		return this.execute(await this.db, qs);
	}

	exec(sql: Query["sql"], params?: Query["params"]) {
		return this.execMany([{ sql, params }]);
	}
}
