import { useCallback, useEffect, useRef, useState } from "react";
import { QRCanvas, frontalCamera } from "qr/dom.js";

export const QRCodeScanner = ({
	onScanned,
}: {
	onScanned: (uri: string) => void;
}) => {
	const [status, setStatus] = useState("Loading camera...");
	const decodeTimeout = useRef<number | null>(null);
	const camera = useRef<Awaited<ReturnType<typeof frontalCamera>> | null>(null);
	const cancelled = useRef(false);
	const onScannedRef = useRef(onScanned);
	useEffect(() => {
		onScannedRef.current = onScanned;
	}, [onScanned]);

	const stop = useCallback(() => {
		cancelled.current = true;
		if (decodeTimeout.current) {
			clearTimeout(decodeTimeout.current);
			decodeTimeout.current = null;
		}
		if (camera.current) {
			camera.current.stop();
			camera.current = null;
		}
	}, []);

	const videoRef = useCallback(
		(video: HTMLVideoElement | null) => {
			stop();
			if (video) {
				cancelled.current = false;
				setStatus("Loading camera...");
				const canvas = new QRCanvas({}, { cropToSquare: false });
				frontalCamera(video).then((cam) => {
					if (cancelled.current) {
						cam.stop();
						return;
					}
					camera.current = cam;
					const checkForQR = () => {
						const data = cam.readFrame(canvas);
						if (data) {
							onScannedRef.current(data);
						} else {
							setStatus("No QR Code found");
							decodeTimeout.current = setTimeout(() => {
								checkForQR();
							}, 100);
						}
					};
					checkForQR();
				});
			}
		},
		[stop],
	);

	return (
		<>
			<video
				ref={videoRef}
				style={{
					display: "block",
					width: "100%",
					height: "auto",
					maxHeight: "70vh",
					objectFit: "contain",
				}}
			></video>
			<p style={{ textAlign: "center", marginTop: "1em" }}>{status}</p>
		</>
	);
};
