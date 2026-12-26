import * as os from 'os';
import { describe, expect, it } from 'vitest';
import { AsyncProcess } from '@extension-builder/deps/async-process';

describe('a build tool', () => {
  it('runs at the lowest priority, and so does what it starts', async () => {
    const nested = "setTimeout(() => process.stdout.write(String(require('os').getPriority()) + ' ' + require('child_process').execFileSync(process.execPath, ['-p', \"require('os').getPriority()\"])), 200)";
    const { status, stdout } = await AsyncProcess.run(process.execPath, ['-e', nested]);
    const low = os.constants.priority.PRIORITY_LOW;
    expect([status, stdout.trim()]).toEqual([0, `${low} ${low}`]);
  });
});
