import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Command } from 'commander';
import { afterEach, expect, it, vi } from 'vitest';
import { StackCommandService } from '@cli/commands/stack-command-service';
import { StackService } from '@cli/services/stack/stack-service';

afterEach(() => { vi.restoreAllMocks(); process.exitCode = undefined; });

it('leaves a running stack alone when a second one asks for its name', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'stack-name-'));
  fs.mkdirSync(path.join(home, '.fromcode-stacks', 'busy'), { recursive: true });
  vi.spyOn(os, 'homedir').mockReturnValue(home);
  vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
  const said = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const abandon = vi.spyOn(StackService.prototype, 'abandon').mockResolvedValue(undefined as never);

  const program = new Command();
  StackCommandService.register(program);
  await program.parseAsync(['stack', 'up', 'busy'], { from: 'user' });

  expect(said.mock.calls.flat().join(' ')).toContain('already exists');
  expect(abandon).not.toHaveBeenCalled();
  expect(fs.existsSync(path.join(home, '.fromcode-stacks', 'busy'))).toBe(true);
  fs.rmSync(home, { recursive: true });
});
