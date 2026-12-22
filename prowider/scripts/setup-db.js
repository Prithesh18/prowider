// Creates tables and seed data. Safe to run many times.
import { readFileSync } from 'node:fs';
import nextEnv from '@next/env';
import pg from 'pg';

nextEnv.loadEnvConfig(process.cwd());

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set. See .env.example');
  process.exit(1);
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
await client.query(readFileSync(new URL('../lib/schema.sql', import.meta.url), 'utf8'));
await client.end();
console.log('Database is ready.');
