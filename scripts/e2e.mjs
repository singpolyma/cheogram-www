import { spawn } from "node:child_process";
import { build } from "vite";

const project = "cheogram-e2e";
process.env.VITE_PUSH_SERVICE = "";
const env = {
	...process.env,
	E2E_COMPOSE_PROJECT: project,
};
const compose = ["-f", "compose.e2e.yaml", "-p", project];
const controller = new AbortController();

for (const signal of ["SIGINT", "SIGTERM"]) {
	process.on(signal, () => controller.abort(new Error("Test run interrupted")));
}

async function run(command, args, { signal } = {}) {
	signal?.throwIfAborted();
	await new Promise((resolve, reject) => {
		const child = spawn(command, args, {
			env,
			stdio: "inherit",
			detached: true,
		});
		let failure;
		const killGroup = () => {
			failure = signal.reason;
			if (!child.pid) return;
			try {
				process.kill(-child.pid, "SIGINT");
			} catch (error) {
				if (error.code !== "ESRCH") failure = error;
			}
		};

		signal?.addEventListener("abort", killGroup, { once: true });
		child.on("error", (error) => {
			failure = error;
		});

		child.on("close", (code, exitSignal) => {
			signal?.removeEventListener("abort", killGroup);
			if (failure) reject(failure);
			else if (code === 0) resolve();
			else reject(new Error(`${command} exited with ${exitSignal ?? code}`));
		});
	});
}

const task = (command, args) =>
	run(command, args, { signal: controller.signal });

try {
	await build();
	await task("docker-compose", [
		...compose,
		"up",
		"--build",
		"--wait",
		"--wait-timeout",
		"10",
	]);
	await task("npx", ["playwright", "test", ...process.argv.slice(2)]);
} catch (error) {
	console.error(
		controller.signal.aborted
			? controller.signal.reason.message
			: error.message,
	);
	process.exitCode = controller.signal.aborted ? 130 : 1;
} finally {
	await run("docker-compose", [...compose, "down", "--volumes"]);
}
