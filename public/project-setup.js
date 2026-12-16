import { outputOptions } from './file-ui.js?v=sajko.1';

export function connectProjectSetup() {
  const $ = (id) => document.getElementById(id);
  const dialog = $('project-setup');
  const form = $('project-setup-form');
  const ids = ['name', 'bpm', 'swing', 'meter', 'grid', 'count-in', 'click-volume', 'format', 'rate', 'bits', 'kbps'];
  const fields = Object.fromEntries(ids.map((id) => [id, $('setup-' + id)]));
  let apply;
  let submitting = false;

  function sync() {
    const format = fields.format.value;
    $('setup-rate-96').disabled = format === 'mp3';
    $('setup-float').disabled = format !== 'wav';
    if (format === 'mp3' && fields.rate.value === '96000') fields.rate.value = '44100';
    if (format !== 'wav' && fields.bits.value === '32') fields.bits.value = '16';
    $('setup-rate-field').hidden = format === 'midi';
    $('setup-bits-field').hidden = !['wav', 'aiff'].includes(format);
    $('setup-kbps-field').hidden = format !== 'mp3';
  }
  fields.format.addEventListener('change', sync);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submitting || !form.reportValidity()) return;
    const values = {
      name: fields.name.value.trim() || 'Untitled beat',
      bpm: Number(fields.bpm.value), swing: Number(fields.swing.value),
      meter: fields.meter.value, grid: fields.grid.value,
      countIn: Number(fields['count-in'].value), clickVolume: Number(fields['click-volume'].value),
      output: outputOptions({ format: fields.format.value, rate: Number(fields.rate.value), bits: Number(fields.bits.value), kbps: Number(fields.kbps.value) }),
    };
    submitting = true;
    $('setup-submit').disabled = true;
    $('setup-status').textContent = '';
    try { await apply(values); dialog.close(); }
    catch (error) { $('setup-status').textContent = error.message || 'Could not save project settings.'; }
    finally { submitting = false; $('setup-submit').disabled = false; }
  });
  return {
    open(project, creating, callback) {
      if (dialog.open) return;
      apply = callback;
      const output = outputOptions(project.output);
      fields.name.value = project.name || 'Untitled beat';
      fields.bpm.value = project.bpm ?? 92;
      fields.swing.value = project.swing ?? 0;
      fields.meter.value = project.meter ?? '4/4';
      fields.grid.value = project.grid ?? 'straight';
      fields['count-in'].value = project.countIn ?? 0;
      fields['click-volume'].value = project.clickVolume ?? 80;
      for (const key of ['format', 'rate', 'bits', 'kbps']) fields[key].value = output[key];
      $('project-setup-title').textContent = creating ? 'New project' : 'Project setup';
      $('setup-submit').textContent = creating ? 'Create project' : 'Save changes';
      $('setup-status').textContent = '';
      sync();
      dialog.showModal();
      fields.name.focus();
      fields.name.select();
    },
  };
}
