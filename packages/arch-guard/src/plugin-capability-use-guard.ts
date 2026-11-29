/* eslint-disable */
import fs from 'node:fs';
import path from 'node:path';
import { ExtensionTrees } from './cli/extension-trees';

/**
 * A plugin uses only the context members its manifest's capabilities cover.
 *
 * The runtime refuses an undeclared member with a Security Violation, and when that happens in
 * `onInit` the plugin does not register — and every plugin that depends on it goes down with it. A
 * plugin's unit tests mock `context`, so they cannot see it: one release that called a guarded member
 * from `onInit` passed the gate and CI and took a live shop down. This guard reads the same rule the
 * runtime enforces, from the source, before anything ships.
 *
 * Each entry is a member the plugin context guards with `handleViolation(<capability>)`. The guard's
 * own test reads the context sources and fails when a capability is guarded there and named nowhere
 * here, so the table cannot quietly fall behind the runtime.
 */
export class PluginCapabilityUseGuard {
  /** `context.` / `ctx.` / `this.context.` — the names plugins give the context they are handed. */
  private static readonly RECEIVER = String.raw`\b(?:context|ctx|pluginContext)\??\.`;

  static readonly MEMBERS: ReadonlyArray<{ member: RegExp; label: string; anyOf: string[] }> = [
    { member: /email\??\.send\b/, label: 'email.send', anyOf: ['email'] },
    { member: /storage\b/, label: 'storage', anyOf: ['storage'] },
    { member: /cache\b/, label: 'cache', anyOf: ['cache'] },
    { member: /fetch\s*\(/, label: 'fetch()', anyOf: ['network'] },
    { member: /scheduler\??\.(?:register|runNow)\b/, label: 'scheduler.register/runNow', anyOf: ['scheduler'] },
    { member: /scheduler\??\.schedule\b/, label: 'scheduler.schedule', anyOf: ['scheduler', 'jobs'] },
    { member: /jobs\??\.(?:add|worker)\b/, label: 'jobs.add/worker', anyOf: ['jobs'] },
    { member: /plugins\??\.(?:emit|on)\b/, label: 'plugins.emit/on', anyOf: ['hooks'] },
    { member: /plugins\??\.(?:namespace|has|get|require|optional|isEnabled)\b/, label: 'plugins.<lookup>', anyOf: ['plugins:interact'] },
    { member: /dependencies\??\.(?:require|optional)\b/, label: 'dependencies.<lookup>', anyOf: ['plugins:interact'] },
    { member: /extensions\??\.installArchive\b/, label: 'extensions.installArchive', anyOf: ['extensions:manage'] },
    { member: /api\??\.(?:get|post|put|patch|delete|use|registerMiddleware)\s*\(/, label: 'api.<route>', anyOf: ['api'] },
    { member: /db\??\.(?:find|findOne|count)\s*\(/, label: 'db.find/count', anyOf: ['database:read', 'database:write'] },
    { member: /db\??\.(?:insert|update|delete|upsert)\s*\(/, label: 'db.insert/update/delete', anyOf: ['database:write'] },
    { member: /db\??\.execute\s*\(/, label: 'db.execute', anyOf: ['database:raw'] },
    { member: /collections\??\.register\s*\(/, label: 'collections.register', anyOf: ['content', 'database'] },
    { member: /media\??\.ingest\s*\(/, label: 'media.ingest', anyOf: ['content'] },
    { member: /redirects\??\.\w+\s*\(/, label: 'redirects.<write>', anyOf: ['content'] },
    { member: /redis\??\.global\b/, label: 'redis.global', anyOf: ['redis:global'] },
  ];

  /**
   * Guarded in the runtime, but on a key only known at run time (`integration:<type>`), or on members
   * a plugin reaches through a helper the guard cannot follow by name; their own guards cover them.
   */
  static readonly NOT_CHECKED = new Set(['i18n', 'database:schema']);

  /** Every capability the table above checks — compared with the runtime's own list by the guard's test. */
  static checkedCapabilities(): Set<string> {
    return new Set(PluginCapabilityUseGuard.MEMBERS.flatMap((entry) => entry.anyOf));
  }

  /** Same rule as the runtime's `PluginPermissionsService.hasPermission` for these capabilities. */
  static covers(declared: string[], capability: string): boolean {
    const all = declared.map((entry) => String(entry).toLowerCase());
    if (all.includes('*') || all.includes(capability)) return true;
    if (['database:schema', 'database:raw'].includes(capability)) return all.includes('database:*');
    if (capability.startsWith('database:') && all.includes('database')) return true;
    return all.some((entry) => entry.endsWith(':*') && capability.startsWith(entry.slice(0, -1)));
  }

  /** The uses in one source text that `declared` does not cover. */
  static findUncovered(source: string, declared: string[]): Array<{ line: number; label: string; needs: string[]; text: string }> {
    const found: Array<{ line: number; label: string; needs: string[]; text: string }> = [];
    source.split('\n').forEach((text, index) => {
      const trimmed = text.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) return;
      for (const entry of PluginCapabilityUseGuard.MEMBERS) {
        const pattern = new RegExp(PluginCapabilityUseGuard.RECEIVER + entry.member.source);
        if (!pattern.test(text)) continue;
        if (entry.anyOf.some((capability) => PluginCapabilityUseGuard.covers(declared, capability))) continue;
        found.push({ line: index + 1, label: entry.label, needs: entry.anyOf, text: trimmed });
      }
    });
    return found;
  }

  static run(): number {
    const pluginsRoot = ExtensionTrees.dir('plugins');
    if (!pluginsRoot) return 0;
    const offenders: Array<{ plugin: string; file: string; line: number; label: string; needs: string[]; text: string }> = [];

    for (const pluginDir of PluginCapabilityUseGuard.pluginDirs(pluginsRoot)) {
      const declared = PluginCapabilityUseGuard.declaredCapabilities(pluginDir);
      for (const file of PluginCapabilityUseGuard.walk(pluginDir)) {
        for (const use of PluginCapabilityUseGuard.findUncovered(fs.readFileSync(file, 'utf8'), declared)) {
          offenders.push({ plugin: path.basename(pluginDir), file: ExtensionTrees.show(file), ...use });
        }
      }
    }

    console.log('Plugin capability use (context members the manifest must declare):');
    console.log(`  undeclared uses: ${offenders.length}`);
    if (offenders.length === 0) {
      console.log('\nPlugin capability use guard passed.');
      return 0;
    }
    console.log('\nThese calls are refused at runtime with "Security Violation: Missing capability" — in onInit that');
    console.log('stops the plugin from starting and takes every plugin depending on it down:\n');
    for (const entry of offenders) {
      console.log(`  ${entry.file}:${entry.line}  ${entry.label} needs ${entry.needs.join(' or ')}`);
      console.log(`    ${entry.text.slice(0, 140)}`);
    }
    console.log('\nDeclare the capability in manifest.json `capabilities` (the operator approves it), or use a member that needs none.');
    return 1;
  }

  /** The scoped plugin itself, or every plugin directory under a declared tree. */
  private static pluginDirs(root: string): string[] {
    if (fs.existsSync(path.join(root, 'manifest.json'))) return [root];
    return fs.readdirSync(root, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && fs.existsSync(path.join(root, entry.name, 'manifest.json')))
      .map((entry) => path.join(root, entry.name));
  }

  private static declaredCapabilities(pluginDir: string): string[] {
    try {
      const manifest = JSON.parse(fs.readFileSync(path.join(pluginDir, 'manifest.json'), 'utf8'));
      return [...(manifest.capabilities || []), ...(manifest.permissions || [])].map(String);
    } catch {
      return [];
    }
  }

  private static *walk(dir: string): Generator<string> {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (['node_modules', 'dist', 'ui', 'tests', 'test', '__tests__', 'migrations'].includes(entry.name) || entry.name.startsWith('.')) continue;
        yield* PluginCapabilityUseGuard.walk(full);
        continue;
      }
      if (/\.tsx?$/.test(entry.name) && !/\.(test|spec)\.tsx?$/.test(entry.name)) yield full;
    }
  }
}
