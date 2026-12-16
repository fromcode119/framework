import fs from 'fs';
import Module from 'module';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PluginStartupCode } from '@core/plugin/host/startup/plugin-startup-code';
import { PluginStartupCodeBuilder } from '@core/plugin/host/startup/plugin-startup-code-builder';

describe('PluginStartupCode', () => {
  const extensions = (Module as any)._extensions;
  const ordinary = extensions['.js'];
  let root: string;
  let target: string;
  let from: NodeJS.Require;

  const put = (name: string, text: string) => fs.writeFileSync(path.join(root, name), text);
  const forget = () => { for (const file of Object.keys(from.cache)) if (file.startsWith(root)) delete from.cache[file]; };
  const build = async () => { const count = await new PluginStartupCodeBuilder(root).write(target, ['./entry.js']); forget(); return count; };

  beforeEach(() => {
    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'startup-code-')));
    target = path.join(root, 'startup.js');
    from = Module.createRequire(path.join(root, 'package.json'));
    put('package.json', '{}');
    put('entry.js', `// a comment — that goes
      const a = require('./a'); exports.a = a; exports.where = [__filename, __dirname]; exports.data = require('./data.json');
      exports.late = () => require('./late'); exports.missing = () => require('./missing'); exports.resolved = () => require.resolve('./a');
      exports.Named = class Named {};`);
    put('a.js', `exports.early = true; exports.b = require('./b'); exports.count = (globalThis.startupCodeRuns = (globalThis.startupCodeRuns || 0) + 1);`);
    put('b.js', `exports.sawEarly = require('./a').early;`);
    put('data.json', '{"value":1}');
    put('late.js', `exports.a = require('./a');`);
  });
  afterEach(() => {
    extensions['.js'] = ordinary;
    delete (globalThis as any).startupCodeRuns;
    fs.rmSync(root, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  it('gives every loader the one instance, as their own files would', async () => {
    expect(await build()).toBe(3);
    expect(fs.readFileSync(target, 'utf8')).not.toContain('comment');
    // Only the one file is read: the sources are no longer what they were.
    const { mtime } = fs.statSync(target);
    for (const name of ['entry.js', 'a.js', 'b.js']) { put(name, 'throw new Error("read from its own file")'); fs.utimesSync(path.join(root, name), mtime, mtime); }
    delete (globalThis as any).startupCodeRuns;

    expect(PluginStartupCode.install(target, root)).toBe(true);
    const entry = from('./entry.js');
    expect(entry.a).toMatchObject({ early: true, b: { sawEarly: true }, count: 1 });
    expect(entry.where).toEqual([path.join(root, 'entry.js'), root]);
    expect(entry.data).toEqual({ value: 1 });
    expect(entry.Named.name).toBe('Named');
    expect(entry.resolved()).toBe(path.join(root, 'a.js'));
    // `late.js` was not loaded at start, so it is not in the file; what it asks for is.
    expect(entry.late().a).toBe(entry.a);
    expect(from('./a')).toBe(entry.a);
    expect(() => entry.missing()).toThrow(expect.objectContaining({ code: 'MODULE_NOT_FOUND' }));
  });

  it('uses the instance of a module that was loaded before it', async () => {
    await build();
    const before = from('./a');
    PluginStartupCode.install(target, root);
    expect(from('./entry.js').a).toBe(before);
  });

  it('is not used when it is missing or a module changed after it was written', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(PluginStartupCode.install(target, root)).toBe(false);
    expect(warn).not.toHaveBeenCalled();
    await build();
    const later = new Date(Date.now() + 5_000);
    fs.utimesSync(path.join(root, 'b.js'), later, later);
    expect(PluginStartupCode.install(target, root)).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(extensions['.js']).toBe(ordinary);
  });
});
