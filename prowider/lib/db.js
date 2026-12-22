import pg from 'pg';

// Reuse one pool across hot reloads and warm serverless invocations.
const pool = globalThis.pgPool ?? (globalThis.pgPool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5,
}));

export const query = (text, params) => pool.query(text, params);

export async function transaction(work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

// Quota month is calculated in Indian time.
export const CURRENT_PERIOD = "to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM')";
