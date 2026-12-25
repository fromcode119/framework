/**
 * Where one value is read from. The keys file never holds a secret itself, only the place it is kept:
 * `file` alone is the whole file (a PEM, a `.p8`), with `env` one line of an env file, with `json` one
 * dot-separated place in a JSON file (`web.client_id`).
 */
export interface IIntegrationKeysSource {
  file: string;
  env?: string;
  json?: string;
}
