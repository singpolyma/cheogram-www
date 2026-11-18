// @vitest-environment jsdom

import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { QRCodeScanner } from "./QRCodeScanner";

const { frontalCamera, stop, readFrame } = vi.hoisted(() => ({
	frontalCamera: vi.fn(),
	stop: vi.fn(),
	readFrame: vi.fn(() => undefined),
}));

vi.mock("qr/dom.js", () => ({
	QRCanvas: vi.fn(),
	frontalCamera,
}));

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

describe("QRCodeScanner", () => {
	it("stops the camera when unmounted", async () => {
		frontalCamera.mockResolvedValue({ readFrame, stop });

		const { unmount } = render(<QRCodeScanner onScanned={vi.fn()} />);

		await waitFor(() =>
			expect(frontalCamera).toHaveBeenCalledWith(expect.anything()),
		);
		unmount();

		await waitFor(() => expect(stop).toHaveBeenCalled());
	});
});
