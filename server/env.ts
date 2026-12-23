// Reads settings from a .env file beside package.json, if there is one. This must be the first import in index.ts,
// because the other files read their settings as they load. Settings already given to the process
// (as systemd does on the server) are left as they are.
try {
  (process as any).loadEnvFile?.('.env');
} catch {
  /* no .env file: fine */
}
