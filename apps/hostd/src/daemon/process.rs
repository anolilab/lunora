//! One supervised child process (W4, "Supervisor", after Noite's runner):
//! restarted when it exits on its own, with a backoff that doubles from one
//! second to thirty and resets once the child has stayed up a minute; stopped
//! with SIGTERM, then SIGKILL once a stop budget runs out.

use std::collections::{BTreeMap, VecDeque};
use std::process::Stdio;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use tokio::io::{AsyncRead, BufReader};
use tokio::sync::watch;
use tokio::task::AbortHandle;
use tokio::time::Instant;

use super::capabilities::ChildLaunch;
use super::child::{MAX_LINE_BYTES, Stream, line_text, read_bounded_line};
use super::log::Logger;

/// Lines of output kept per child, for `diagnose`.
const OUTPUT_LINES_KEPT: usize = 50;

/// How often `stop` checks whether the processes a stopped child left behind have exited.
const GROUP_POLL: Duration = Duration::from_millis(20);

/// Restart backoff: `min` doubling to `max`; a child up for `stable` counts as healthy again.
#[derive(Clone, Copy, Debug)]
pub struct Backoff {
    pub max: Duration,
    pub min: Duration,
    pub stable: Duration,
}

pub const RESTART_BACKOFF: Backoff = Backoff { max: Duration::from_secs(30), min: Duration::from_secs(1), stable: Duration::from_secs(60) };

impl Backoff {
    /// The delay before restart number `failures` (0-based): doubling from the minimum, capped.
    pub fn delay(&self, failures: u32) -> Duration {
        self.min.saturating_mul(2_u32.saturating_pow(failures.min(16))).min(self.max)
    }
}

pub type OnLine = Arc<dyn Fn(&str, Stream) + Send + Sync>;

pub struct SupervisedOptions {
    pub args: Vec<String>,
    pub backoff: Backoff,
    pub cwd: Option<String>,
    pub env: BTreeMap<String, String>,
    /// Who it runs as, and through which prefix (W8 runs fleets as `lunora-fleet`).
    pub launch: ChildLaunch,
    pub logger: Logger,
    /// A label for log lines: `celld my-app`, `caddy`.
    pub name: String,
    /// Each line the child prints, as it prints it, with the stream it came on.
    pub on_line: Option<OnLine>,
    /// Called with each child's pid as soon as it is spawned (W8 moves a fleet's node into its cgroup).
    pub on_spawn: Option<Arc<dyn Fn(u32) + Send + Sync>>,
    pub program: String,
}

struct Running {
    pid: u32,
    /// Becomes `true` once the child has exited.
    exited: watch::Receiver<bool>,
}

#[derive(Default)]
struct Inner {
    child: Option<Running>,
    failures: u32,
    restart: Option<AbortHandle>,
    restarts: u32,
    started_at: Option<Instant>,
    wanted: bool,
}

pub struct SupervisedProcess {
    inner: Mutex<Inner>,
    options: SupervisedOptions,
    output: Mutex<VecDeque<String>>,
}

fn lock<T>(mutex: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
}

impl SupervisedProcess {
    pub fn new(options: SupervisedOptions) -> Arc<Self> {
        Arc::new(Self { inner: Mutex::new(Inner::default()), options, output: Mutex::new(VecDeque::new()) })
    }

    /// Whether a child is running right now.
    pub fn running(&self) -> bool {
        lock(&self.inner).child.is_some()
    }

    /// Restarts after an exit nobody asked for, since the last `start`.
    pub fn restarts(&self) -> u32 {
        lock(&self.inner).restarts
    }

    /// The last lines the child printed.
    pub fn recent_output(&self) -> Vec<String> {
        lock(&self.output).iter().cloned().collect()
    }

    /// Start the child and keep it running until [`stop`](Self::stop). A no-op while it already runs.
    pub fn start(self: &Arc<Self>) {
        let mut inner = lock(&self.inner);

        inner.wanted = true;
        inner.failures = 0;
        inner.restarts = 0;

        if inner.child.is_none() && inner.restart.is_none() {
            self.spawn_child(inner);
        }
    }

    /// Stop the child and everything it started: SIGTERM to its process group, then SIGKILL to the group once
    /// `budget` has passed with any member left. Resolves when the child has exited (at once when none runs). It is
    /// not restarted.
    pub async fn stop(&self, budget: Duration) {
        let running = {
            let mut inner = lock(&self.inner);

            inner.wanted = false;

            if let Some(restart) = inner.restart.take() {
                restart.abort();
            }

            inner.child.as_ref().map(|child| (child.pid, child.exited.clone()))
        };
        let Some((pid, mut exited)) = running else {
            return;
        };

        let deadline = tokio::time::Instant::now() + budget;

        signal_group(pid, libc::SIGTERM);

        if tokio::time::timeout_at(deadline, exited.wait_for(|done| *done)).await.is_err() {
            self.options.logger.warn(&format!("{} did not stop within {} ms; killing it", self.options.name, budget.as_millis()));
            signal_group(pid, libc::SIGKILL);
            let _ = exited.wait_for(|done| *done).await;

            return;
        }

        // The child going does not take its group with it: a descendant that ignores SIGTERM outlives it, so the
        // rest of the budget is theirs and the group is killed after it. Nothing signals an empty group's exit, so
        // it is polled.
        while group_alive(pid) {
            if tokio::time::Instant::now() >= deadline {
                self.options.logger.warn(&format!("{}'s processes did not stop within {} ms; killing them", self.options.name, budget.as_millis()));
                signal_group(pid, libc::SIGKILL);

                return;
            }

            tokio::time::sleep(GROUP_POLL).await;
        }
    }

    fn remember(&self, line: &str, stream: Stream) {
        {
            let mut output = lock(&self.output);

            output.push_back(line.to_owned());

            while output.len() > OUTPUT_LINES_KEPT {
                output.pop_front();
            }
        }

        if let Some(on_line) = &self.options.on_line {
            on_line(line, stream);
        }
    }

    /// Spawn the child while `inner` is held, so a `stop` can never slip between the decision and the spawn and leave
    /// a child running that nobody stops. Spawning is a synchronous fork and exec.
    fn spawn_child(self: &Arc<Self>, mut inner: std::sync::MutexGuard<'_, Inner>) {
        if !inner.wanted {
            return;
        }

        let options = &self.options;
        let mut command = options.launch.command(&options.program, &options.args);

        // Its own process group, led by the child, so `stop` reaches whatever the child forked: signalling the
        // pid alone left grandchildren running after their fleet was deleted.
        command.envs(&options.env).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).process_group(0);

        if let Some(cwd) = &options.cwd {
            command.current_dir(cwd);
        }

        let mut child = match command.spawn() {
            Ok(child) => child,
            Err(error) => {
                // A child that never started has no exit to wait for: count it as one, or it is never retried.
                inner.started_at = Some(Instant::now());
                drop(inner);
                self.remember(&format!("spawn failed: {error}"), Stream::Stderr);
                self.on_exit(&format!("could not start: {error}"));

                return;
            }
        };
        let pid = child.id().unwrap_or_default();
        let (done, exited) = watch::channel(false);

        inner.child = Some(Running { pid, exited });
        inner.started_at = Some(Instant::now());
        drop(inner);

        if let Some(on_spawn) = &options.on_spawn {
            on_spawn(pid);
        }

        let readers = [
            child.stdout.take().map(|stdout| tokio::spawn(read_lines(Arc::clone(self), stdout, Stream::Stdout))),
            child.stderr.take().map(|stderr| tokio::spawn(read_lines(Arc::clone(self), stderr, Stream::Stderr))),
        ];
        let process = Arc::clone(self);

        tokio::spawn(async move {
            let how = match child.wait().await {
                Ok(status) => {
                    use std::os::unix::process::ExitStatusExt;

                    status.signal().map_or_else(
                        || format!("exited (code {})", status.code().unwrap_or_default()),
                        |signal| format!("exited ({})", super::child::signal_name(signal)),
                    )
                }
                Err(error) => format!("exited ({error})"),
            };

            // Reaped: forget the pid at once, so a `stop` can never signal it once the kernel has handed it to
            // another process (what remains is the instant between the reap and this line, as with Node).
            lock(&process.inner).child = None;
            let _ = done.send(true);

            // Let the last lines land before the exit is reported, but never wait on a grandchild holding a pipe.
            for reader in readers.into_iter().flatten() {
                let abort = reader.abort_handle();

                if tokio::time::timeout(Duration::from_secs(1), reader).await.is_err() {
                    abort.abort();
                }
            }

            process.on_exit(&how);
        });
    }

    /// The child is gone (`how`: what happened to it); restart it with backoff unless it was stopped.
    fn on_exit(self: &Arc<Self>, how: &str) {
        let mut inner = lock(&self.inner);

        // A `stop` and a `start` while the exited child's last lines were read already replaced it: a restart would
        // run a second child beside the one `stop` knows.
        if !inner.wanted || inner.child.is_some() || inner.restart.is_some() {
            return;
        }

        if inner.started_at.is_some_and(|started| started.elapsed() >= self.options.backoff.stable) {
            inner.failures = 0;
        }

        let delay = self.options.backoff.delay(inner.failures);

        inner.failures += 1;
        inner.restarts += 1;

        let process = Arc::clone(self);
        let restart = tokio::spawn(async move {
            tokio::time::sleep(delay).await;

            let mut inner = lock(&process.inner);

            inner.restart = None;
            // `spawn_child` re-checks `wanted` under this same lock: a `stop` since the exit wins.
            process.spawn_child(inner);
        });

        // Recorded before the timer can fire (it needs this lock), so a `stop` always finds it to abort.
        inner.restart = Some(restart.abort_handle());
        drop(inner);

        self.options.logger.warn(&format!("{} {how}; restarting in {} ms", self.options.name, delay.as_millis()));
    }
}

async fn read_lines(process: Arc<SupervisedProcess>, stream: impl AsyncRead + Unpin, kind: Stream) {
    let mut reader = BufReader::new(stream);
    let mut line = Vec::new();

    while let Ok(read) = read_bounded_line(&mut reader, &mut line, MAX_LINE_BYTES).await {
        if read == 0 {
            return;
        }

        process.remember(&line_text(&line), kind);
    }
}

/// Signal the process group `pid` leads (`spawn_child` makes every child a group leader). Safe after the leader is
/// reaped: the kernel hands out no pid that still names a live group, so `-pid` reaches this group or nothing.
fn signal_group(pid: u32, signal: i32) -> bool {
    let Ok(pid) = libc::pid_t::try_from(pid) else { return false };

    // SAFETY: kill(2) on the group of a pid this process spawned.
    pid > 0 && unsafe { libc::kill(-pid, signal) } == 0
}

/// Whether any process is left in the group `pid` leads.
fn group_alive(pid: u32) -> bool {
    signal_group(pid, 0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::daemon::fleet_env::path_only;
    use crate::daemon::log::recording;

    const FAST: Backoff = Backoff { max: Duration::from_millis(80), min: Duration::from_millis(10), stable: Duration::from_secs(60) };

    fn process(script: &str, logger: Logger) -> Arc<SupervisedProcess> {
        SupervisedProcess::new(SupervisedOptions {
            args: vec!["-c".into(), script.into()],
            backoff: FAST,
            cwd: None,
            env: path_only(),
            launch: ChildLaunch::DIRECT,
            logger,
            name: "test".into(),
            on_line: None,
            on_spawn: None,
            program: "/bin/sh".into(),
        })
    }

    #[test]
    fn backs_off_doubling_to_a_ceiling() {
        assert_eq!(RESTART_BACKOFF.delay(0), Duration::from_secs(1));
        assert_eq!(RESTART_BACKOFF.delay(3), Duration::from_secs(8));
        assert_eq!(RESTART_BACKOFF.delay(10), Duration::from_secs(30));
        assert_eq!(RESTART_BACKOFF.delay(u32::MAX), Duration::from_secs(30));
    }

    #[tokio::test]
    async fn restarts_a_child_that_exits_on_its_own() {
        let (logger, lines) = recording();
        let child = process("echo started; exit 3", logger);

        child.start();

        for _ in 0..200 {
            if child.restarts() >= 3 {
                break;
            }

            tokio::time::sleep(Duration::from_millis(10)).await;
        }

        child.stop(Duration::from_secs(1)).await;

        assert!(child.restarts() >= 3);
        assert!(child.recent_output().contains(&"started".to_owned()));
        assert!(lines.lock().unwrap().iter().any(|line| line.starts_with("warn: test exited (code 3); restarting in")), "{lines:?}");
    }

    #[tokio::test]
    async fn stops_with_sigterm_and_kills_after_the_budget() {
        let (logger, lines) = recording();
        let polite = process("sleep 30", logger.clone());

        polite.start();
        tokio::time::sleep(Duration::from_millis(100)).await;
        assert!(polite.running());
        polite.stop(Duration::from_secs(5)).await;
        assert!(!polite.running());

        let stubborn = process("trap '' TERM; while :; do sleep 0.05; done", logger);

        stubborn.start();
        tokio::time::sleep(Duration::from_millis(200)).await;
        stubborn.stop(Duration::from_millis(200)).await;

        assert!(!stubborn.running());
        assert!(lines.lock().unwrap().iter().any(|line| line == "warn: test did not stop within 200 ms; killing it"), "{lines:?}");
        assert_eq!(stubborn.restarts(), 0);
    }

    /// Gone, or a zombie waiting for init to reap it: either way no longer running.
    fn is_gone(pid: libc::pid_t) -> bool {
        // SAFETY: signal 0 only checks that the pid exists.
        let exists = || unsafe { libc::kill(pid, 0) } == 0;

        if !exists() {
            return true;
        }

        // Without procfs a zombie answers signal 0 like a live process; the caller's wait loop covers the moment
        // before it is reaped.
        if !cfg!(target_os = "linux") {
            return false;
        }

        match std::fs::read_to_string(format!("/proc/{pid}/stat")) {
            Ok(stat) => stat.rsplit(')').next().is_some_and(|rest| rest.trim_start().starts_with('Z')),
            // Reaped between the signal-0 check and this read: gone only if signal 0 now agrees. Any other read error
            // says nothing about the process, so it is not taken as a stop.
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => !exists(),
            Err(_) => false,
        }
    }

    #[tokio::test]
    async fn stop_reaches_the_processes_the_child_started() {
        let (logger, _lines) = recording();
        let parent = process("sleep 30 & echo $!; wait", logger);

        parent.start();

        let mut grandchild = None;

        for _ in 0..200 {
            grandchild = parent.recent_output().first().and_then(|line| line.parse::<libc::pid_t>().ok());

            if grandchild.is_some() {
                break;
            }

            tokio::time::sleep(Duration::from_millis(10)).await;
        }

        let grandchild = grandchild.expect("the child printed its background pid");

        parent.stop(Duration::from_secs(5)).await;

        // The signal is sent before `stop` returns; the grandchild's exit is the kernel's to finish. The loop's own
        // answer is kept: asking again after it could race the zombie's reaping.
        let mut gone = false;

        for _ in 0..200 {
            if is_gone(grandchild) {
                gone = true;
                break;
            }

            tokio::time::sleep(Duration::from_millis(10)).await;
        }

        if !gone {
            // SAFETY: clean up the stray sleep this test started.
            unsafe {
                libc::kill(grandchild, libc::SIGKILL);
            }
        }

        assert!(gone, "the child's background process survived stop");
    }

    #[tokio::test]
    async fn stop_kills_a_process_the_child_started_that_ignores_sigterm_when_the_child_exits() {
        let (logger, _lines) = recording();
        // The child exits on SIGTERM at once; its background process ignores it.
        let parent = process("(trap '' TERM; exec sleep 30) & echo $!; wait", logger);

        parent.start();

        let mut grandchild = None;

        for _ in 0..200 {
            grandchild = parent.recent_output().first().and_then(|line| line.parse::<libc::pid_t>().ok());

            if grandchild.is_some() {
                break;
            }

            tokio::time::sleep(Duration::from_millis(10)).await;
        }

        let grandchild = grandchild.expect("the child printed its background pid");

        parent.stop(Duration::from_millis(500)).await;

        let mut gone = false;

        for _ in 0..200 {
            if is_gone(grandchild) {
                gone = true;
                break;
            }

            tokio::time::sleep(Duration::from_millis(10)).await;
        }

        if !gone {
            // SAFETY: clean up the stray sleep this test started.
            unsafe {
                libc::kill(grandchild, libc::SIGKILL);
            }
        }

        assert!(gone, "the background process that ignores SIGTERM survived stop");
    }

    #[tokio::test]
    async fn a_stop_always_wins_over_a_pending_restart() {
        for round in 0..20 {
            let (logger, _) = recording();
            let child = process("exit 1", logger);

            child.start();
            tokio::time::sleep(Duration::from_millis(round % 7)).await;
            child.stop(Duration::from_secs(1)).await;
            // Past every backoff the restart timer could have been sleeping on.
            tokio::time::sleep(Duration::from_millis(120)).await;

            assert!(!child.running(), "round {round}: a child runs after stop");
        }
    }

    #[tokio::test(start_paused = true)]
    async fn a_start_while_an_exited_childs_output_drains_leaves_one_child() {
        let directory = tempfile::tempdir().unwrap();
        let spawned = Arc::new(Mutex::new(Vec::new()));
        let record = Arc::clone(&spawned);
        let child = SupervisedProcess::new(SupervisedOptions {
            // The first run exits and leaves a process holding its output; the next one stays up.
            args: vec!["-c".into(), "if mkdir ran 2>/dev/null; then sleep 30 & exit 0; fi; exec sleep 30".into()],
            backoff: FAST,
            cwd: Some(directory.path().to_string_lossy().into_owned()),
            env: path_only(),
            launch: ChildLaunch::DIRECT,
            logger: Logger::silent(),
            name: "test".into(),
            on_line: None,
            on_spawn: Some(Arc::new(move |pid| record.lock().unwrap().push(pid))),
            program: "/bin/sh".into(),
        });

        child.start();

        let mut exited = lock(&child.inner).child.as_ref().unwrap().exited.clone();

        exited.wait_for(|done| *done).await.unwrap();
        child.stop(Duration::ZERO).await;
        child.start();
        // The clock is paused: it only moves once every task waits, through the first child's drain (a second per
        // stream) and any restart that drain scheduled.
        tokio::time::sleep(Duration::from_secs(5)).await;

        let (running, restarts) = (spawned.lock().unwrap().clone(), child.restarts());

        child.stop(Duration::ZERO).await;

        for pid in &running {
            signal_group(*pid, libc::SIGKILL);
        }

        assert_eq!((running.len(), restarts), (2, 0));
    }

    #[tokio::test]
    async fn retries_a_child_that_cannot_start() {
        let (logger, _) = recording();
        let missing = SupervisedProcess::new(SupervisedOptions {
            args: Vec::new(),
            backoff: FAST,
            cwd: None,
            env: path_only(),
            launch: ChildLaunch::DIRECT,
            logger,
            name: "missing".into(),
            on_line: None,
            on_spawn: None,
            program: "/nonexistent/celld".into(),
        });

        missing.start();
        tokio::time::sleep(Duration::from_millis(150)).await;
        missing.stop(Duration::from_secs(1)).await;

        assert!(missing.restarts() >= 2);
        assert!(missing.recent_output().iter().any(|line| line.starts_with("spawn failed:")));
    }
}
