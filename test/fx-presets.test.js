import test from 'node:test';
import assert from 'node:assert/strict';
import { makeProject } from '../public/project-menu.js';
import { upgradeProject } from '../public/song.js';
import { FX_PRESETS, presetFor } from '../public/fx-presets.js';
import { DEFAULT_FX, editFx, fxReader } from '../public/mix.js';
import { readProjectFile, writeProjectFile } from '../public/project-file.js';

test('every preset persists on its chosen scope without changing other channels', async () => {
  for (const [effect, presets] of Object.entries(FX_PRESETS)) {
    assert.ok(presets.length >= 4, effect);
    for (const [id, , values] of presets) {
      const project = upgradeProject(makeProject());
      for (const [field, value] of Object.entries(values)) editFx(project, 32, field, value);
      const read = { ...DEFAULT_FX, ...fxReader(project, 32) };
      assert.equal(presetFor(effect, read), id);
      const result = readProjectFile(await writeProjectFile(project).arrayBuffer());
      assert.deepEqual(result.mix.pads[32], values, effect + '/' + id);
      assert.deepEqual(result.mix.master, {});
      assert.equal(result.mix.pads[31], undefined);
    }
  }
});
