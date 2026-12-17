export function example({
  queue = 180, up = 200, down = 400, request = 2,
  cold = false, trusted = true, capacity = 16, required = 10,
} = {}) {
  const job = { requestMB: request, responseMB: 0.5, requiredGiB: required };
  const workers = [
    { id: "near", trusted: true, capacityGiB: 12, rttMs: 2, upMbps: 1000, downMbps: 1000,
      queueMs: queue, coldMs: 0, computeMs: 60 },
    { id: "far", trusted, capacityGiB: capacity, rttMs: 24, upMbps: up, downMbps: down,
      queueMs: 0, coldMs: cold ? 300 : 0, computeMs: 24 },
  ];
  return { job, workers };
}

export const presets = {
  busy: {},
  slow: { up: 40 },
  cold: { cold: true },
  stale: { surprise: 250 },
  blocked: { required: 14, trusted: false },
};
