import { randomUUID } from 'node:crypto';

export const legacyBaseline = '20261016093038_workable_annihilus';
export const canonicalBaseline = '20261017064137_bright_toad_men';
const legacyHash = '900fea0aa8c88ffd7fdeb7e6280468f9c0515df3a145d01bd20e5f17302e5e5c';
const quote = value => '"' + value.replaceAll('"', '""') + '"';

// Compare semantics, not generated constraint/index names. No user rows are read.
export async function schemaSignature(client, schema = 'public') {
  await client.query(`SET LOCAL search_path TO ${quote(schema)}, pg_catalog`);
  const queries = {
    tables: `SELECT c.relname AS name, c.relrowsecurity, c.relforcerowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=$1 AND c.relkind='r' ORDER BY c.relname`,
    columns: `SELECT c.relname AS table_name,a.attname AS name,format_type(a.atttypid,a.atttypmod) AS type,a.attnotnull AS required,pg_get_expr(d.adbin,d.adrelid) AS default_value,a.attidentity,a.attgenerated,CASE WHEN a.attcollation=0 THEN NULL ELSE a.attcollation::regcollation::text END AS collation FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace LEFT JOIN pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum WHERE n.nspname=$1 AND c.relkind='r' AND a.attnum>0 AND NOT a.attisdropped ORDER BY c.relname,a.attnum`,
    constraints: `SELECT c.relname AS table_name,k.contype,k.convalidated,pg_get_constraintdef(k.oid) AS definition FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=$1 ORDER BY c.relname,k.contype,definition`,
    indexes: `SELECT c.relname AS table_name,i.indisvalid,i.indisready,substring(pg_get_indexdef(i.indexrelid) FROM ' USING .*$') AS definition,i.indisunique FROM pg_index i JOIN pg_class c ON c.oid=i.indrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=$1 ORDER BY c.relname,definition,i.indisunique`,
    enums: `SELECT t.typname AS name,e.enumlabel FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace JOIN pg_enum e ON e.enumtypid=t.oid WHERE n.nspname=$1 ORDER BY t.typname,e.enumsortorder`,
    triggers: `SELECT c.relname AS table_name,t.tgname,t.tgenabled,pg_get_triggerdef(t.oid) AS definition FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=$1 AND NOT t.tgisinternal ORDER BY c.relname,t.tgname`,
    policies: `SELECT tablename,policyname,permissive,roles,cmd,qual,with_check FROM pg_policies WHERE schemaname=$1 ORDER BY tablename,policyname`,
  };
  const result = {};
  for (const [key, query] of Object.entries(queries)) result[key] = (await client.query(query, [schema])).rows;
  return result;
}

export async function reconcileBaseline(client, baseline) {
  if (!(await client.query("SELECT to_regclass('drizzle.__drizzle_migrations') AS name")).rows[0].name) return false;
  const hasName = await client.query("SELECT 1 FROM information_schema.columns WHERE table_schema='drizzle' AND table_name='__drizzle_migrations' AND column_name='name'");
  if (!hasName.rowCount) return false; // Leave older Drizzle ledger formats to Drizzle's own upgrader.
  const ledger = (await client.query('SELECT * FROM drizzle.__drizzle_migrations ORDER BY id')).rows;
  if (ledger.some(row => row.name === canonicalBaseline)) return false;
  if (ledger.length !== 1 || ledger[0].name !== legacyBaseline || ledger[0].hash !== legacyHash) {
    if (ledger.length) throw new Error('Unrecognized migration history. No baseline was marked applied. Inspect schema/history before migrating.');
    return false;
  }
  const reference = 'portal_baseline_check_' + randomUUID().replaceAll('-', '');
  await client.query('BEGIN');
  try {
    await client.query('LOCK TABLE drizzle.__drizzle_migrations IN EXCLUSIVE MODE');
    const tables = (await client.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")).rows;
    if (tables.length) await client.query(`LOCK TABLE ${tables.map(row => 'public.' + quote(row.tablename)).join(',')} IN ACCESS SHARE MODE`);
    const actual = await schemaSignature(client);
    await client.query(`CREATE SCHEMA ${quote(reference)}`);
    await client.query(`SET LOCAL search_path TO ${quote(reference)}, pg_catalog`);
    for (const statement of baseline.sql) await client.query(statement);
    const expected = await schemaSignature(client, reference);
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      const differences = Object.keys(expected).filter(key => JSON.stringify(expected[key]) !== JSON.stringify(actual[key]));
      throw new Error(`Legacy baseline schema differs in: ${differences.join(', ')}. Migration stopped; no history or data was changed.`);
    }
    // Keep the historical row intact. Record the verified equivalent baseline as an alias.
    await client.query(`DROP SCHEMA ${quote(reference)} CASCADE`);
    await client.query('INSERT INTO drizzle.__drizzle_migrations (hash,created_at,name) VALUES ($1,$2,$3)', [baseline.hash, baseline.folderMillis, baseline.name]);
    await client.query('COMMIT');
    return true;
  } catch (error) { await client.query('ROLLBACK'); throw error; }
}
