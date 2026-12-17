// A preflight file is an offline capacity sample. Never treat it as authorization.
export function hostCapacity(report, reserveMiB = 2048) {
  const invalid = { ok: false, issue: 'INVALID_REPORT', freeMiB: null, usableGiB: 0 };
  if (!Number.isSafeInteger(reserveMiB) || reserveMiB < 0) return invalid;
  if (report?.schema !== 'compute-lab.host.v1') return invalid;
  if (report.ready !== true || report.issue !== null) {
    const known = /^(?:WINDOWS_CODE_[0-9]+|NVIDIA_SMI_(?:MISSING|TIMEOUT|PERMISSION|FAILED)|VRAM_UNKNOWN|UNSUPPORTED_PLATFORM)$/;
    return {...invalid, issue: typeof report.issue === 'string' && known.test(report.issue)
      ? report.issue : 'NOT_READY'};
  }
  const {freeMiB, totalMiB, capturedAt} = report;
  if (!Number.isSafeInteger(freeMiB) || !Number.isSafeInteger(totalMiB) ||
      freeMiB < 0 || totalMiB < 1 || freeMiB > totalMiB ||
      typeof capturedAt !== 'string' || !Number.isFinite(Date.parse(capturedAt))) return invalid;
  return {ok: true, issue: null, freeMiB, capturedAt: new Date(capturedAt).toISOString(),
    usableGiB: Math.floor(Math.max(0, freeMiB - reserveMiB) / 1024)};
}

export function connectHostInput(input, clear, update) {
  let generation = 0;
  input.onchange = async () => {
    const id = ++generation;
    const file = input.files[0];
    if (!file) return;
    update({ok: false, issue: 'READING', freeMiB: null, usableGiB: 0});
    let report;
    try {
      if (file.size <= 65536) report = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
    } catch { /* Fail closed for unreadable inputs. */ }
    if (id === generation) update(hostCapacity(report));
  };
  clear.onclick = () => {
    generation++;
    input.value = '';
    update(null);
  };
}
