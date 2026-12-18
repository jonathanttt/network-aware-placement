# Network-aware Placement

**Compute Lab 05 / 09** · [Open demo](https://jonathanttt.github.io/network-aware-placement/) · [All labs](https://github.com/jonathanttt/compute-lab-integration#lab-directory) · [← 04 NIC selection](https://github.com/jonathanttt/multi-nic-path-selector) · [06 Migration →](https://github.com/jonathanttt/adaptive-workload-migration)

Can a distant idle worker beat a nearby busy one?

### Guided replay

Watch a request move through capacity screening, upload, queues and compute. Compare the prediction with a replay where the remote queue grows after dispatch. These timelines come from the placement model.

Choose a scenario above the animation. Pause, jump to a numbered step, or replay the sequence. Detailed controls remain below. With reduced motion enabled, the lesson opens on its result and plays only on request.

**[Open the interactive demo ↗](https://jonathanttt.github.io/network-aware-placement/)** · Replay a queue spike after choosing a worker and see whether the original decision holds.

Which GPU should run a whole request when the nearby machine has a queue and the remote one is idle? This zero-dependency lab makes a decision from a synthetic snapshot and then scores that decision against an optional queue shock. Each request stays on a single machine. The lab does no layer splitting, network probing or model execution.

## Try a remote capacity sample

Run `node preflight.mjs --out remote.json` on the remote PC using the [integrated lab](https://jonathanttt.github.io/compute-lab-integration/)'s [preflight script](https://github.com/jonathanttt/compute-lab-integration/blob/main/preflight.mjs). Choose that JSON file in **代入遠端 GPU 的顯存快照**. Parsing happens in your browser. The imported capacity overrides the remote VRAM control until cleared, including when presets change. We subtract 2 GiB headroom and round down to whole GiB. An unknown or failed report gives zero budget. This replays a point-in-time value. Consent, queueing and bandwidth remain scenario inputs. Local link speed does not measure end-to-end throughput.

## Run

Use Node.js 22 or later from this directory.

```sh
node demo.mjs
node --test
```

The demo prints the predicted cost components, each policy's choice and simulated completion time for five scenarios. The browser interface uses the same modules. To try it locally, serve this directory with a static HTTP server and open its index page.

## Decision model

All policies first exclude workers without explicit authorization or with less usable GPU memory than the job requires. Equality is allowed. Capacity is the total VRAM budget this worker can devote to the job, including any reusable resident model. If no worker qualifies, all policies decline the request. Completion time and regret are then undefined and shown as dashes.

| Policy | Minimize among feasible workers |
| --- | --- |
| Nearest | Round-trip time |
| Fastest GPU | Compute duration for this job |
| Network-aware | Estimated end-to-end completion time |

Ties keep the first worker in input order, which is the near worker in this demo. Estimates use unrounded values. The browser rounds only for display.

```text
upload_ms   = 8000 × request_MB  / upload_Mbps
download_ms = 8000 × response_MB / download_Mbps
total_ms    = RTT_ms + upload_ms + queue_ms + cold_ms + compute_ms + download_ms
```

MB and Mbps use decimal units. One MB at 8 Mbps takes 1,000 ms. VRAM uses binary GiB. Upload points from client to worker and download points back. Throughput is assumed to be sustained payload throughput. One round trip covers propagation in both directions on a ready connection.

Queue time is the predicted remaining wait **at job arrival**. Cold start is an extra setup delay after admission. All components are serial. There is no overlapping execution, handshake, streaming output, cache eviction, bandwidth contention or feedback from other simulated decisions.

## Reproduce the reversal

The default job needs 10 GiB, sends 2 MB and receives 0.5 MB. Both workers are trusted and warm.

| Worker | VRAM GiB | Up / down Mbps | RTT ms | Upload ms | Queue ms | Compute ms | Return ms | Total ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Near | 12 | 1000 / 1000 | 2 | 16 | 180 | 60 | 4 | 262 |
| Far | 16 | 200 / 400 | 24 | 80 | 0 | 24 | 10 | 138 |

The near worker breaks even at 56 ms of queue time. Try 56 and 57 ms in the browser. Alternatively, leaving the near queue at 180 ms and reducing the remote upload to 40 Mbps raises remote completion to 458 ms. A 300 ms cold start alone raises the default remote estimate to 438 ms. Both changes make the fastest GPU lose.

Select **反例 · 遠端排隊突增** to replay a stale snapshot. The original decision still picks the far worker at 138 ms. Only after selection, the simulator adds 250 ms of remote queue time. That worker finishes in 388 ms, losing to the near worker by 126 ms. The nearest policy wins this case.

Regret is the chosen worker's simulated completion time minus the best simulated completion time among all feasible workers under the same shock. Only the evaluator sees this counterfactual. With no shock, the network-aware policy necessarily has zero regret because ranking and scoring share a formula. This is an arithmetic check, not evidence of real-world speedup.

## Files

- [placement.mjs](./placement.mjs) implements feasibility, ranking and counterfactual scoring.
- [scenarios.mjs](./scenarios.mjs) defines the shared fixtures.
- [placement.test.mjs](./placement.test.mjs) checks units, asymmetric links, ties, hard exclusions and the stale-queue counterexample.
- [view.mjs](./view.mjs) renders the interactive Traditional Chinese interface.
