import type { Job, Jobs, JobWork, Log } from "../../app/ports";
import { describeError } from "../../http/error";

export interface LocalJobs extends Jobs {
  /** Resolves once no job is running or waiting (a test, or the local server's ordered-request seam, waits on it). */
  readonly idle: () => Promise<void>;
}

/**
 * The job runner on this machine, standing in for the table's stream, the pipe and the state
 * machine: a job asked for runs in this process once the request has answered (`setImmediate`),
 * is tried up to `attempts` times (the state machine retries too), and after the last failure is
 * given up on through the same `fail` the state machine's Catch calls. It never throws.
 *
 * As on AWS, where only a new item (a stream INSERT) starts a run and the item lasts until its job
 * is done, a job asked for while the same job is still running here is not started again.
 */
export function localJobs(log: Log, attempts = 3): LocalJobs {
  const running = new Set<Promise<void>>();
  /** The jobs at work, by item key: their items would still be in the table. */
  const active = new Map<string, object>();
  const keyOf = (job: Job): string => `${job.gameId}#${job.kind === "resolve" ? String(job.turnNumber) : "setup"}`;

  async function perform(job: Job, work: JobWork, release: () => void): Promise<void> {
    let error = "";
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      try {
        await work.run(job);
        return;
      } catch (thrown) {
        error = describeError(thrown);
        log({ action: "Job", attempt, error, gameId: job.gameId, job: job.kind, outcome: "retry" }, "error");
      }
    }
    // The run is over; its fail may ask for the job again.
    release();
    await work.fail(job, error).catch((thrown: unknown) => {
      log({ action: "Job", error: describeError(thrown), gameId: job.gameId, outcome: "fail-failed" }, "error");
    });
  }

  return {
    idle: async () => {
      while (running.size > 0) await Promise.all([...running]);
    },
    started: (job, work) => {
      const key = keyOf(job);
      if (active.has(key)) return;
      const run = {};
      active.set(key, run);
      const release = (): void => {
        if (active.get(key) === run) active.delete(key);
      };
      const done: Promise<void> = new Promise<void>((resolve) => {
        setImmediate(resolve);
      })
        .then(() => perform(job, work, release))
        .finally(() => {
          release();
          running.delete(done);
        });
      running.add(done);
    }
  };
}
